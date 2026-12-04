import "server-only";
import { Decimal } from "decimal.js";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "../audit";
import { aiConfigured, aiFeatureEnabled, asData, generateStructured } from "../ai";
import { studentAverages } from "../analytics/aggregate";
import { attendanceByStudent, labels, loadRows, sessionTermsUpTo } from "../analytics/data";
import { db, type Tx } from "../db";
import { AppError, notFound } from "../errors";
import { gradeFor } from "../grading";
import type { UserContext } from "../permissions";
import { fmtScore, studentTotal } from "../results";
import { assertCanComment, saveComment, type CommentTarget } from "../services/comments";
import { computeSheet, loadSheet } from "../services/sheets";

// AI teacher comments (spec §9). The model gets anonymous refs (S1, S2…) and computed
// figures only: no names, gender, dates of birth or contact details (decision G4). It
// writes {first_name}; we substitute the name after the call. Suggestions are stored as
// AiOutput; a comment exists only once a teacher accepts (or edits) one.

export const COMMENT_PROMPT_VERSION = "teacher-comment@1";
export const TONES = ["encouraging", "formal", "concise"] as const;
export type Tone = (typeof TONES)[number];

const TONE_GUIDE: Record<Tone, string> = {
  encouraging: "warm and encouraging, naming one real strength before one specific next step",
  formal: "formal and measured, in the register of a school report",
  concise: "very brief: one short sentence",
};

const SYSTEM = `You write report-card comments for teachers at a Nigerian secondary school. Each student's facts arrive as JSON with an anonymous ref (S1, S2, ...).
Write one comment for every ref you are given.
Rules:
- Refer to the student only as {first_name}, written exactly like that. Do not use he, she, his or her.
- Use only the facts provided. Do not invent scores, events, behaviour or effort. Mention at most one number.
- Be constructive and specific to the subject or subjects in the facts. Never predict the student's future or label them.
- British English. No emojis. At most 2 sentences and 220 characters.
- The teacher will review and may edit every comment.`;

const OutputSchema = z.object({ comments: z.array(z.object({ ref: z.string(), text: z.string() })) });

type StudentFacts = { ref: string; studentId: string; firstName: string; level: Level; facts: Record<string, unknown> };

/** Where a score sits in the school's own bands (never hard-coded thresholds). */
export type Level = "top" | "strong" | "steady" | "below" | "unknown";
type BandLike = { grade: string; minScore: string; maxScore: string; remark: string; isPass: boolean };
export function levelFor(score: Decimal.Value | null | undefined, bands: BandLike[]): Level {
  if (score === null || score === undefined) return "unknown";
  const band = gradeFor(score, bands);
  if (!band) return "unknown";
  if (!band.isPass) return "below";
  const order = [...bands].sort((a, b) => new Decimal(b.minScore).comparedTo(a.minScore));
  const i = order.findIndex((b) => b.grade === band.grade);
  return i === 0 ? "top" : i === 1 ? "strong" : "steady";
}

// ─── Facts ───────────────────────────────────────────────────────────────────

async function subjectFacts(user: UserContext, sheetId: string, studentIds: string[]): Promise<{ label: string; termId: string; students: StudentFacts[] }> {
  const sheet = await loadSheet(db, sheetId, user.schoolId);
  const { students, scores, rows, summary } = await computeSheet(db, sheet);
  const comps = sheet.term.gradingScheme.components;
  const bands = sheet.term.gradingScheme.bands.map((b) => ({ ...b, minScore: b.minScore.toString(), maxScore: b.maxScore.toString() }));
  // Previous terms' totals for this subject.
  const earlier = await db.term.findMany({
    where: { sessionId: sheet.term.sessionId, startsOn: { lt: sheet.term.startsOn } },
    include: { gradingScheme: { include: { components: true } } },
    orderBy: { startsOn: "asc" },
  });
  const past = await db.score.findMany({
    where: { studentId: { in: studentIds }, resultSheet: { subjectId: sheet.subjectId, termId: { in: earlier.map((t) => t.id) } } },
    include: { resultSheet: { select: { termId: true } } },
  });
  const chosen = students.filter((s) => studentIds.includes(s.id));
  return {
    label: `${sheet.classArm.class.name}${sheet.classArm.name} ${sheet.subject.name}`,
    termId: sheet.termId,
    students: chosen.map((st, i) => {
      const row = rows.find((r) => r.studentId === st.id)!;
      const history = earlier
        .map((t) =>
          studentTotal(
            past.filter((p) => p.studentId === st.id && p.resultSheet.termId === t.id).map((p) => ({ componentId: p.componentId, value: p.value?.toString() ?? null, isAbsent: p.isAbsent })),
            t.gradingScheme.components.map((c) => ({ ...c, maxScore: c.maxScore.toString() })),
          ).total,
        )
        .filter((t): t is Decimal => !!t);
      const total = row.total ?? row.partialTotal;
      const band = gradeFor(total, bands);
      return {
        ref: `S${i + 1}`,
        studentId: st.id,
        firstName: st.firstName,
        level: levelFor(row.complete ? total : null, bands),
        facts: {
          subject: sheet.subject.name,
          total: fmtScore(total),
          complete: row.complete,
          grade: band?.grade ?? null,
          remark: band?.remark ?? null,
          components: Object.fromEntries(
            comps.map((c) => {
              const sc = scores.find((x) => x.studentId === st.id && x.componentId === c.id);
              return [`${c.name} (/${fmtScore(c.maxScore.toString())})`, !sc ? null : sc.isAbsent ? "absent" : fmtScore(sc.value!.toString())];
            }),
          ),
          classAverage: summary.average?.toFixed(1) ?? null,
          previousTermTotals: history.map((h) => fmtScore(h)),
        },
      };
    }),
  };
}

async function overallFacts(user: UserContext, classArmId: string, termId: string, studentIds: string[]): Promise<{ label: string; termId: string; students: StudentFacts[] }> {
  const terms = await sessionTermsUpTo(termId, user.schoolId);
  const rows = await loadRows(user, terms.map((t) => t.id), { classArmIds: [classArmId] });
  const lab = await labels(user.schoolId);
  const att = await attendanceByStudent(termId, studentIds);
  const cur = rows.filter((r) => r.termId === termId);
  const avgNow = studentAverages(cur);
  const prevTerm = terms.length > 1 ? terms[terms.length - 2] : null;
  const avgPrev = prevTerm ? studentAverages(rows.filter((r) => r.termId === prevTerm.id)) : new Map<string, Decimal>();
  const students = await db.student.findMany({ where: { id: { in: studentIds } }, orderBy: { lastName: "asc" } });
  const scheme = await db.term.findUniqueOrThrow({ where: { id: termId }, include: { gradingScheme: { include: { bands: true } } } });
  const bands = scheme.gradingScheme.bands.map((b) => ({ ...b, minScore: b.minScore.toString(), maxScore: b.maxScore.toString() }));
  return {
    label: lab.arm.get(classArmId) ?? "",
    termId,
    students: students.map((st, i) => {
      const mine = cur.filter((r) => r.studentId === st.id && r.complete).sort((a, b) => b.total.comparedTo(a.total));
      const a = att.get(st.id);
      return {
        ref: `S${i + 1}`,
        studentId: st.id,
        firstName: st.firstName,
        level: levelFor(avgNow.get(st.id) ?? null, bands),
        facts: {
          average: avgNow.get(st.id)?.toFixed(1) ?? null,
          previousTermAverage: avgPrev.get(st.id)?.toFixed(1) ?? null,
          strongestSubjects: mine.slice(0, 2).map((r) => `${lab.subject.get(r.subjectId)}: ${fmtScore(r.total)}`),
          weakestSubjects: mine.slice(-2).reverse().map((r) => `${lab.subject.get(r.subjectId)}: ${fmtScore(r.total)}`),
          subjectsBelowPass: mine.filter((r) => r.isPass === false).length,
          attendancePercent: a && a.total ? new Decimal(a.present).div(a.total).times(100).toFixed(0) : null,
        },
      };
    }),
  };
}

// ─── Fallback (no AI) ────────────────────────────────────────────────────────

/** Deterministic, clearly labelled template used when AI is off or unavailable. */
export function templateComment(level: Level, facts: Record<string, unknown>, tone: Tone): string {
  const subject = typeof facts.subject === "string" ? facts.subject : null;
  const weakest = Array.isArray(facts.weakestSubjects) ? String(facts.weakestSubjects[0] ?? "").split(":")[0] : null;
  const area = subject ?? (weakest || "the weaker subjects");
  if (tone === "concise") {
    if (level === "top") return `Excellent work this term, {first_name}.`;
    if (level === "below") return `{first_name} needs more support in ${area} next term.`;
    return `A good term, {first_name}; keep building on it.`;
  }
  const formal = tone === "formal";
  switch (level) {
    case "top":
      return formal ? `{first_name} has performed to a very high standard this term. This level of work should be maintained.` : `{first_name} has had an excellent term. Well done, and keep up this standard!`;
    case "strong":
      return formal ? `{first_name} has performed very well this term. Continued revision in ${area} will consolidate this progress.` : `A very good term for {first_name}. A little more practice in ${area} will make it even better.`;
    case "below":
      return formal ? `{first_name} needs additional support in ${area}. A plan will be agreed with the family.` : `{first_name} will benefit from extra support in ${area} next term, and we are here to help.`;
    default:
      return formal ? `{first_name} has achieved a sound result. More consistent revision in ${area} is advised.` : `A good effort from {first_name}. Steady revision in ${area} will lift the result further.`;
  }
}

const fill = (text: string, firstName: string) =>
  text.replace(/\{\s*first_name\s*\}/gi, firstName).replace(/\s+/g, " ").trim().slice(0, 300);

// ─── Suggest ─────────────────────────────────────────────────────────────────

export type Suggestion = { aiOutputId: string; studentId: string; text: string; source: "ai" | "template"; note?: string };

const targetType = (t: CommentTarget) => `comment:${t.kind}`;

export async function suggestComments(user: UserContext, input: { target: CommentTarget; studentIds: string[]; tone: Tone }): Promise<Suggestion[]> {
  if (!input.studentIds.length) return [];
  // Permission and lock checks for every student before anything is sent anywhere.
  const ctxs = await Promise.all(input.studentIds.map((id) => assertCanComment(db, user, input.target, id)));
  const classArmId = ctxs[0].classArmId;
  const { termId, students } =
    input.target.kind === "SUBJECT_TEACHER"
      ? await subjectFacts(user, input.target.sheetId, input.studentIds)
      : await overallFacts(user, classArmId, input.target.termId, input.studentIds);
  const targetId = input.target.kind === "SUBJECT_TEACHER" ? input.target.sheetId : classArmId;

  const enabled = await aiFeatureEnabled(user.schoolId, "comments");
  let byRef = new Map<string, string>();
  let meta: { model: string; latencyMs: number | null; usage: { inputTokens: number; outputTokens: number } | null; note?: string } = {
    model: "template",
    latencyMs: null,
    usage: null,
    note: !enabled ? "AI comments are switched off in settings." : !aiConfigured() ? "AI isn't set up, so this is a template." : undefined,
  };
  if (enabled && aiConfigured()) {
    const kindText = input.target.kind === "SUBJECT_TEACHER" ? "a subject teacher's comment for this subject" : input.target.kind === "CLASS_TEACHER" ? "the class teacher's overall comment" : "the principal's short overall comment";
    const res = await generateStructured({
      system: SYSTEM,
      prompt: `Write ${kindText} for each student. Tone: ${TONE_GUIDE[input.tone]}.\n\n${asData(
        "students",
        students.map((s) => ({ ref: s.ref, ...s.facts })),
      )}`,
      schema: OutputSchema,
      maxTokens: 6000,
    });
    if (res.ok) {
      byRef = new Map(res.value.comments.map((c) => [c.ref, c.text]));
      meta = { model: res.model, latencyMs: res.latencyMs, usage: res.usage };
    } else {
      meta.note = `${res.message} Showing a template instead.`;
    }
  }

  const prepared = students.map((s) => {
    const raw = byRef.get(s.ref);
    const source: "ai" | "template" = raw ? "ai" : "template";
    return { s, raw: raw ?? null, source, text: fill(raw ?? templateComment(s.level, s.facts, input.tone), s.firstName) };
  });
  const perStudent = (n: number) => (meta.usage ? Math.round(n / students.length) : null);

  // One update and one insert, so a whole class stays fast.
  const rows = await db.$transaction(
    async (tx) => {
      // A new suggestion replaces any unreviewed one for the same comment.
      await tx.aiOutput.updateMany({
        where: { kind: "TEACHER_COMMENT", status: "SUGGESTED", studentId: { in: students.map((x) => x.studentId) }, termId, targetType: targetType(input.target), targetId },
        data: { status: "SUPERSEDED" },
      });
      return tx.aiOutput.createManyAndReturn({
        data: prepared.map(({ s, raw, source, text }) => ({
          kind: "TEACHER_COMMENT" as const,
          status: "SUGGESTED" as const,
          promptVersion: source === "ai" ? COMMENT_PROMPT_VERSION : "template@1",
          model: source === "ai" ? meta.model : "template",
          input: { ref: s.ref, tone: input.tone, facts: s.facts } as Prisma.InputJsonValue,
          output: { text, raw },
          requestedById: user.id,
          studentId: s.studentId,
          termId,
          targetType: targetType(input.target),
          targetId,
          latencyMs: meta.latencyMs,
          inputTokens: source === "ai" && meta.usage ? perStudent(meta.usage.inputTokens) : null,
          outputTokens: source === "ai" && meta.usage ? perStudent(meta.usage.outputTokens) : null,
        })),
        select: { id: true, studentId: true },
      });
    },
    { timeout: 30_000 },
  );
  const idOf = new Map(rows.map((r) => [r.studentId, r.id]));
  return prepared.map(({ s, source, text }) => ({
    aiOutputId: idOf.get(s.studentId)!,
    studentId: s.studentId,
    text,
    source,
    note: source === "template" ? meta.note : undefined,
  }));
}

// ─── Accept / reject ─────────────────────────────────────────────────────────

function targetFrom(row: { targetType: string | null; targetId: string | null; termId: string | null }): CommentTarget {
  const kind = row.targetType?.replace("comment:", "");
  if (kind === "SUBJECT_TEACHER" && row.targetId) return { kind, sheetId: row.targetId };
  if ((kind === "CLASS_TEACHER" || kind === "PRINCIPAL") && row.termId) return { kind, termId: row.termId };
  throw new AppError("This suggestion can't be used.");
}

export async function decideSuggestion(tx: Tx, user: UserContext, input: { aiOutputId: string; decision: "accept" | "reject"; body?: string }) {
  const row = await tx.aiOutput.findFirst({
    where: { id: input.aiOutputId, kind: "TEACHER_COMMENT", term: { session: { schoolId: user.schoolId } } },
  });
  if (!row || !row.studentId) throw notFound("Suggestion");
  if (row.status !== "SUGGESTED") throw new AppError("This suggestion has already been handled. Ask for a new one.");
  const target = targetFrom(row);
  await assertCanComment(tx, user, target, row.studentId);
  const suggested = (row.output as { text?: string }).text ?? "";

  if (input.decision === "reject") {
    await tx.aiOutput.update({ where: { id: row.id }, data: { status: "REJECTED", reviewedById: user.id, reviewedAt: new Date() } });
    await writeAudit(tx, {
      schoolId: user.schoolId,
      actorId: user.id,
      action: "ai.reject",
      entityType: "AiOutput",
      entityId: row.id,
      studentId: row.studentId,
      summary: `${user.name} rejected an AI comment suggestion`,
    });
    return null;
  }
  const body = (input.body ?? suggested).trim();
  if (!body) throw new AppError("The comment is empty.");
  const edited = body !== suggested.trim();
  await tx.aiOutput.update({ where: { id: row.id }, data: { status: edited ? "EDITED" : "ACCEPTED", reviewedById: user.id, reviewedAt: new Date() } });
  const saved = await saveComment(tx, user, { target, studentId: row.studentId, body, source: edited ? "AI_EDITED" : "AI_ACCEPTED", aiOutputId: row.id });
  await writeAudit(tx, {
    schoolId: user.schoolId,
    actorId: user.id,
    action: "ai.accept",
    entityType: "AiOutput",
    entityId: row.id,
    studentId: row.studentId,
    summary: `${user.name} ${edited ? "edited and accepted" : "accepted"} an AI comment suggestion`,
    before: { suggestion: suggested },
    after: { saved: body },
  });
  return saved;
}

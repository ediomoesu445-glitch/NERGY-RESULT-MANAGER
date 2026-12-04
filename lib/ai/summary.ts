import "server-only";
import { Decimal } from "decimal.js";
import { z } from "zod";
import { aiConfigured, aiFeatureEnabled, asData, generateStructured, logAi } from "../ai";
import { studentInsights } from "../analytics";
import { db } from "../db";
import type { UserContext } from "../permissions";

// AI performance summary for the student page (spec §8). The facts (and the
// strong / weak / improving / declining / inconsistent classification) are computed
// here; the model only puts them into 3–4 readable sentences.

export const SUMMARY_PROMPT_VERSION = "performance-summary@1";

const SYSTEM = `You write short performance summaries of one secondary-school student for their teachers. You get a JSON object of computed facts.
Write 3 or 4 sentences that name the strongest and weakest subjects and any improving, declining or inconsistent subjects, quoting the numbers given.
Rules:
- Refer to the student only as {first_name}. Do not use he, she, his or her.
- Use only the subjects and numbers in the facts. Never invent or recalculate figures.
- Neutral, factual and constructive. Never predict the student's future or label them.
- British English, plain prose, no lists or headings.`;

const OutputSchema = z.object({ summary: z.string() });

const MOVE = 5; // points of change treated as improving / declining
const SPREAD = 15; // range across terms treated as inconsistent

export function summaryFacts(ins: Awaited<ReturnType<typeof studentInsights>>) {
  const subjects = ins.subjects;
  const withHistory = subjects.filter((s) => s.history.some((h) => h !== null));
  const range = (s: (typeof subjects)[number]) => {
    const vals = [...s.history.filter((h): h is number => h !== null), s.total].map((v) => new Decimal(v));
    return Decimal.max(...vals).minus(Decimal.min(...vals));
  };
  const latest = ins.trend.filter((t) => t.average !== null);
  return {
    term: ins.termLabel,
    average: latest.at(-1)?.average ?? null,
    previousAverage: latest.at(-2)?.average ?? null,
    attendancePercent: ins.attendance,
    strongest: ins.strongest.map((s) => ({ subject: s.subject, total: s.total })),
    weakest: ins.weakest.map((s) => ({ subject: s.subject, total: s.total })),
    improving: withHistory.filter((s) => (s.change ?? 0) >= MOVE).map((s) => ({ subject: s.subject, change: s.change })),
    declining: withHistory.filter((s) => (s.change ?? 0) <= -MOVE).map((s) => ({ subject: s.subject, change: s.change })),
    inconsistent: withHistory.filter((s) => range(s).gte(SPREAD)).map((s) => ({ subject: s.subject, totals: [...s.history.filter((h) => h !== null), s.total] })),
  };
}

export type SummaryFacts = ReturnType<typeof summaryFacts>;

/** "A", "A and B", "A, B and C". */
const listJoin = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** Plain-language fallback built from the same facts (used when AI is off or fails). */
export function templateSummary(f: SummaryFacts): string {
  const parts: string[] = [];
  if (f.average !== null) {
    parts.push(
      `{first_name} averaged ${f.average}${f.previousAverage !== null ? ` this term, against ${f.previousAverage} last term` : " this term"}.`,
    );
  }
  if (f.strongest.length) parts.push(`The strongest subjects were ${listJoin(f.strongest.map((s) => `${s.subject} (${s.total})`))}.`);
  if (f.weakest.length) parts.push(`${listJoin(f.weakest.map((s) => `${s.subject} (${s.total})`))} ${f.weakest.length === 1 ? "needs" : "need"} the most attention.`);
  const moves = [
    ...f.improving.map((s) => `${s.subject} rose ${s.change} points`),
    ...f.declining.map((s) => `${s.subject} fell ${Math.abs(s.change ?? 0)} points`),
  ];
  if (moves.length) parts.push(`Since last term, ${moves.slice(0, 3).join("; ")}.`);
  return parts.join(" ");
}

export type Summary = { text: string; source: "ai" | "template" | "cached"; note?: string; facts: SummaryFacts; createdAt: Date };

export async function studentSummary(user: UserContext, studentId: string, termId: string, opts: { refresh?: boolean } = {}): Promise<Summary | null> {
  const student = await db.student.findUnique({ where: { id: studentId }, select: { firstName: true } });
  if (!student) return null;
  const facts = summaryFacts(await studentInsights(user, studentId, termId));
  if (facts.average === null) return null;
  const fill = (t: string) => t.replace(/\{\s*first_name\s*\}/gi, student.firstName).trim();

  // Reuse the last summary if the facts haven't changed (no repeat API spend).
  if (!opts.refresh) {
    const last = await db.aiOutput.findFirst({ where: { kind: "PERFORMANCE_SUMMARY", studentId, termId }, orderBy: { createdAt: "desc" } });
    if (last && JSON.stringify(last.input) === JSON.stringify(facts)) {
      return { text: fill((last.output as { text: string }).text), source: last.model === "template" ? "template" : "cached", facts, createdAt: last.createdAt };
    }
  }

  const enabled = await aiFeatureEnabled(user.schoolId, "summary");
  let text: string | null = null;
  let note: string | undefined = !enabled ? "AI summaries are switched off in settings." : !aiConfigured() ? "AI isn't set up, so this summary is rule-based." : undefined;
  let meta: { model: string; latencyMs: number | null; usage: { inputTokens: number; outputTokens: number } | null } = { model: "template", latencyMs: null, usage: null };
  if (enabled && aiConfigured()) {
    const res = await generateStructured({ system: SYSTEM, prompt: `Summarise this student's results.\n\n${asData("facts", facts)}`, schema: OutputSchema, maxTokens: 1500 });
    if (res.ok) {
      text = res.value.summary;
      meta = { model: res.model, latencyMs: res.latencyMs, usage: res.usage };
    } else note = `${res.message} Showing a rule-based summary instead.`;
  }
  const source = text ? "ai" : "template";
  const raw = text ?? templateSummary(facts);
  const row = await logAi(db, {
    kind: "PERFORMANCE_SUMMARY",
    promptVersion: source === "ai" ? SUMMARY_PROMPT_VERSION : "template@1",
    model: meta.model,
    input: facts,
    output: { text: raw },
    requestedById: user.id,
    studentId,
    termId,
    latencyMs: meta.latencyMs,
    usage: meta.usage,
  });
  return { text: fill(raw), source, note, facts, createdAt: row.createdAt };
}

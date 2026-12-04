import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { Decimal } from "decimal.js";
import { aiConfigured, aiFeatureEnabled, asData, logAi, runToolLoop, type ToolCall } from "../ai";
import { riskList } from "../analytics";
import { byArm, bySubject, pct, rankStudents, stats, subjectChanges } from "../analytics/aggregate";
import { attendanceByStudent, labels, loadRows } from "../analytics/data";
import { db } from "../db";
import { AppError } from "../errors";
import { fullName } from "../format";
import type { UserContext } from "../permissions";
import { RISK_RULES } from "../risk";
import { getActiveTerm, TERM_LABELS } from "../terms";

// "Ask NERGY" (spec §16). The model never touches the database: it can only call the
// typed tools below, which run here with the caller's permissions and return figures
// computed by lib/analytics. The UI draws tables/charts from the tool results, not
// from the model's text. Students reach the model as admission numbers only.

export const ASK_PROMPT_VERSION = "ask-nergy@1";

// ─── Display shape (rendered by the UI) ──────────────────────────────────────

export type Display = {
  title: string;
  columns: string[];
  rows: (string | number | null)[][];
  chart?: { type: "bar"; label: string; valueColumn: number; max?: number };
  note?: string;
};

// ─── Argument resolution ─────────────────────────────────────────────────────

const TERM_ARG = ["current", "previous", "first", "second", "third"] as const;
type TermArg = (typeof TERM_ARG)[number];

const n = (d: Decimal | null | undefined) => (d ? d.toNumber() : null);

async function context(user: UserContext) {
  const active = await getActiveTerm(user.schoolId);
  if (!active) throw new AppError("No term is set up yet.");
  const all = await db.term.findMany({ where: { sessionId: active.sessionId }, orderBy: { startsOn: "asc" } });
  const lab = await labels(user.schoolId);
  return { active, all, lab };
}
type Ctx = Awaited<ReturnType<typeof context>>;

function resolveTerm(ctx: Ctx, arg: TermArg | null | undefined) {
  const i = ctx.all.findIndex((t) => t.id === ctx.active.id);
  const pick =
    !arg || arg === "current"
      ? ctx.all[i]
      : arg === "previous"
        ? ctx.all[i - 1]
        : ctx.all.find((t) => t.name === arg.toUpperCase());
  if (!pick) throw new AppError(`There is no ${arg} term in ${ctx.active.sessionName}.`);
  return { id: pick.id, label: `${TERM_LABELS[pick.name]} ${ctx.active.sessionName}`, startsOn: pick.startsOn };
}

/** "SS3" → both SS3 arms; "SS3A" → that arm; null → everything. */
function resolveClass(ctx: Ctx, arg: string | null | undefined) {
  if (!arg) return { ids: undefined as string[] | undefined, label: "the whole school" };
  const m = arg.trim().toUpperCase().replace(/\s+/g, "").match(/^(JSS|SSS|SS)([1-3])([A-Z])?$/);
  if (!m) throw new AppError(`I don't recognise the class "${arg}". Use a class like SS3 or an arm like SS3A.`);
  const cls = `${m[1] === "SSS" ? "SS" : m[1]}${m[2]}`;
  const arms = ctx.lab.arms.filter((a) => a.class.name === cls && (!m[3] || a.name === m[3]));
  if (!arms.length) throw new AppError(`There is no class ${arg}.`);
  return { ids: arms.map((a) => a.id), label: m[3] ? `${cls}${m[3]}` : cls };
}

const ALIASES: Record<string, string> = { maths: "MTH", math: "MTH", "further maths": "FMT", english: "ENG", civic: "CIV", agric: "AGR", "basic tech": "BTE", computer: "CMP", lit: "LIT", literature: "LIT" };

function resolveSubject(ctx: Ctx, arg: string | null | undefined) {
  if (!arg) return { ids: undefined as string[] | undefined, label: "all subjects" };
  const q = arg.trim().toLowerCase();
  const code = ALIASES[q]?.toLowerCase();
  const s =
    ctx.lab.subjects.find((x) => x.code.toLowerCase() === (code ?? q)) ??
    ctx.lab.subjects.find((x) => x.name.toLowerCase() === q) ??
    ctx.lab.subjects.find((x) => x.name.toLowerCase().startsWith(q));
  if (!s) throw new AppError(`I don't recognise the subject "${arg}".`);
  return { ids: [s.id], label: s.name };
}

async function provisional(termId: string, classArmIds?: string[]) {
  const open = await db.resultSheet.count({
    where: { termId, status: { notIn: ["PUBLISHED", "LOCKED"] }, ...(classArmIds ? { classArmId: { in: classArmIds } } : {}) },
  });
  return open > 0;
}

// ─── Tools ───────────────────────────────────────────────────────────────────

const str = (description: string) => ({ type: ["string", "null"], description });
const termProp = { type: "string", enum: [...TERM_ARG], description: "Which term of the current session. Default \"current\"." };

export const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "pass_rate",
    description: "Pass rate and average for a class or the whole school, optionally for one subject, in one term. Use for 'what percentage passed/failed ...'.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { class: str("A class like SS3 or an arm like SS3A; null for the whole school."), subject: str("Subject name or code; null for all subjects."), term: termProp },
      required: ["class", "subject", "term"],
      additionalProperties: false,
    },
  },
  {
    name: "subject_changes",
    description: "Change in each subject's average between two terms, biggest fall first. Use for 'which subjects declined/improved most'.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { class: str("Class or arm; null for the whole school."), from_term: termProp, to_term: termProp },
      required: ["class", "from_term", "to_term"],
      additionalProperties: false,
    },
  },
  {
    name: "subject_summary",
    description: "Average and pass rate for every subject in one term. Use for 'weakest/strongest subject'.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { class: str("Class or arm; null for the whole school."), term: termProp },
      required: ["class", "term"],
      additionalProperties: false,
    },
  },
  {
    name: "class_comparison",
    description: "Average and pass rate for each class arm in one term, optionally for one subject.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { subject: str("Subject name or code; null for all subjects."), term: termProp },
      required: ["subject", "term"],
      additionalProperties: false,
    },
  },
  {
    name: "student_ranking",
    description: "Top or bottom students by average (or by one subject's total). Students are identified by admission number.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        class: str("Class or arm; null for the whole school."),
        subject: str("Subject name or code; null for overall average."),
        term: termProp,
        order: { type: "string", enum: ["top", "bottom"] },
        limit: { type: "integer", description: "How many students, 1 to 10." },
      },
      required: ["class", "subject", "term", "order", "limit"],
      additionalProperties: false,
    },
  },
  {
    name: "attendance_summary",
    description: "Attendance rate per class arm for one term, and how many students are below 75%.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { class: str("Class or arm; null for the whole school."), term: termProp },
      required: ["class", "term"],
      additionalProperties: false,
    },
  },
  {
    name: "at_risk_students",
    description: "Students with at-risk indicators (declining results, low attendance, failed subjects, missed assessments) in the current term.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { class: str("Class or arm; null for the whole school."), level: { type: "string", enum: ["HIGH", "WATCH", "ANY"] } },
      required: ["class", "level"],
      additionalProperties: false,
    },
  },
];

type Args = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

export async function executeTool(user: UserContext, name: string, input: Args): Promise<{ forModel: unknown; full: Display }> {
  const ctx = await context(user);
  const cls = resolveClass(ctx, s(input.class));
  const term = resolveTerm(ctx, s(input.term) as TermArg | null);
  const scopeNote = async (termId: string) => ((await provisional(termId, cls.ids)) ? "Provisional: some results for this term aren't published yet." : undefined);

  switch (name) {
    case "pass_rate": {
      const subj = resolveSubject(ctx, s(input.subject));
      const rows = await loadRows(user, [term.id], { classArmIds: cls.ids, subjectIds: subj.ids });
      const st = stats(rows);
      const note = await scopeNote(term.id);
      const result = { scope: `${cls.label}, ${subj.label}, ${term.label}`, passRate: n(st.passRate), passed: st.passed, failed: st.failed, results: st.entries, average: n(st.average), note };
      return {
        forModel: result,
        full: { title: `Pass rate: ${result.scope}`, columns: ["Pass rate %", "Passed", "Failed", "Results", "Average"], rows: [[result.passRate, st.passed, st.failed, st.entries, result.average]], note },
      };
    }
    case "subject_changes": {
      const from = resolveTerm(ctx, s(input.from_term) as TermArg);
      const to = resolveTerm(ctx, s(input.to_term) as TermArg);
      const rows = await loadRows(user, [from.id, to.id], { classArmIds: cls.ids });
      const changes = subjectChanges(rows, from.id, to.id).map((c) => ({ subject: ctx.lab.subject.get(c.subjectId) ?? c.subjectId, before: n(c.before), after: n(c.after), change: n(c.change) }));
      const note = await scopeNote(to.id);
      return {
        forModel: { scope: cls.label, from: from.label, to: to.label, changes, note },
        full: {
          title: `Subject averages, ${from.label.split(" ").slice(0, 2).join(" ")} → ${to.label.split(" ").slice(0, 2).join(" ")} (${cls.label})`,
          columns: ["Subject", "Before", "After", "Change"],
          rows: changes.map((c) => [c.subject, c.before, c.after, c.change]),
          note,
        },
      };
    }
    case "subject_summary": {
      const rows = await loadRows(user, [term.id], { classArmIds: cls.ids });
      const subjects = bySubject(rows)
        .map((x) => ({ subject: ctx.lab.subject.get(x.subjectId) ?? x.subjectId, average: n(x.average), passRate: n(x.passRate), results: x.entries }))
        .filter((x) => x.results)
        .sort((a, b) => (b.average ?? 0) - (a.average ?? 0));
      const note = await scopeNote(term.id);
      return {
        forModel: { scope: `${cls.label}, ${term.label}`, subjects, note },
        full: { title: `Subjects, ${cls.label}, ${term.label}`, columns: ["Subject", "Average", "Pass rate %", "Results"], rows: subjects.map((x) => [x.subject, x.average, x.passRate, x.results]), chart: { type: "bar", label: "Average", valueColumn: 1, max: 100 }, note },
      };
    }
    case "class_comparison": {
      const subj = resolveSubject(ctx, s(input.subject));
      const rows = await loadRows(user, [term.id], { subjectIds: subj.ids });
      const arms = byArm(rows)
        .sort((a, b) => ctx.lab.armOrder.indexOf(a.classArmId) - ctx.lab.armOrder.indexOf(b.classArmId))
        .map((a) => ({ class: ctx.lab.arm.get(a.classArmId) ?? "", average: n(a.average), passRate: n(a.passRate) }));
      const note = await scopeNote(term.id);
      return {
        forModel: { scope: `${subj.label}, ${term.label}`, classes: arms, note },
        full: { title: `Classes compared: ${subj.label}, ${term.label}`, columns: ["Class", "Average", "Pass rate %"], rows: arms.map((a) => [a.class, a.average, a.passRate]), chart: { type: "bar", label: "Average", valueColumn: 1, max: 100 }, note },
      };
    }
    case "student_ranking": {
      const subj = resolveSubject(ctx, s(input.subject));
      const limit = Math.min(10, Math.max(1, Number(input.limit) || 5));
      const order = input.order === "bottom" ? "bottom" : "top";
      const rows = await loadRows(user, [term.id], { classArmIds: cls.ids, subjectIds: subj.ids });
      const ranked = rankStudents(rows, order, limit);
      const students = await db.student.findMany({ where: { id: { in: ranked.map((r) => r.studentId) } } });
      const byId = new Map(students.map((x) => [x.id, x]));
      const enr = await db.enrollment.findMany({ where: { studentId: { in: ranked.map((r) => r.studentId) }, session: { terms: { some: { id: term.id } } } }, include: { classArm: { include: { class: true } } } });
      const armOf = new Map(enr.map((e) => [e.studentId, `${e.classArm.class.name}${e.classArm.name}`]));
      const note = await scopeNote(term.id);
      return {
        forModel: { scope: `${cls.label}, ${subj.label}, ${term.label}`, order, students: ranked.map((r, i) => ({ rank: i + 1, admissionNo: byId.get(r.studentId)?.admissionNo, class: armOf.get(r.studentId), average: n(r.average) })), note },
        full: {
          title: `${order === "top" ? "Top" : "Bottom"} ${limit}: ${cls.label}, ${subj.label}, ${term.label}`,
          columns: ["#", "Student", "Admission no.", "Class", subj.ids ? "Total" : "Average"],
          rows: ranked.map((r, i) => [i + 1, byId.get(r.studentId) ? fullName(byId.get(r.studentId)!) : "", byId.get(r.studentId)?.admissionNo ?? "", armOf.get(r.studentId) ?? "", n(r.average)]),
          note,
        },
      };
    }
    case "attendance_summary": {
      const enr = await db.enrollment.findMany({ where: { session: { terms: { some: { id: term.id } } }, ...(cls.ids ? { classArmId: { in: cls.ids } } : {}), student: { schoolId: user.schoolId, isActive: true } } });
      const att = await attendanceByStudent(term.id, enr.map((e) => e.studentId));
      const perArm = new Map<string, { present: number; total: number; below: number }>();
      for (const e of enr) {
        const a = att.get(e.studentId) ?? { present: 0, total: 0 };
        const cur = perArm.get(e.classArmId) ?? { present: 0, total: 0, below: 0 };
        cur.present += a.present;
        cur.total += a.total;
        if (a.total && pct(a.present, a.total)!.lt(RISK_RULES.attendanceBelow * 100)) cur.below++;
        perArm.set(e.classArmId, cur);
      }
      const arms = [...perArm].sort((a, b) => ctx.lab.armOrder.indexOf(a[0]) - ctx.lab.armOrder.indexOf(b[0])).map(([id, v]) => ({ class: ctx.lab.arm.get(id) ?? "", rate: n(pct(v.present, v.total)), studentsBelow75: v.below }));
      const totals = [...perArm.values()].reduce((a, v) => ({ present: a.present + v.present, total: a.total + v.total, below: a.below + v.below }), { present: 0, total: 0, below: 0 });
      return {
        forModel: { scope: `${cls.label}, ${term.label}`, overallRate: n(pct(totals.present, totals.total)), studentsBelow75: totals.below, classes: arms },
        full: { title: `Attendance, ${cls.label}, ${term.label}`, columns: ["Class", "Attendance %", "Students below 75%"], rows: arms.map((a) => [a.class, a.rate, a.studentsBelow75]), chart: { type: "bar", label: "Attendance %", valueColumn: 1, max: 100 } },
      };
    }
    case "at_risk_students": {
      const level = input.level === "HIGH" || input.level === "WATCH" ? input.level : "ANY";
      const list = (await riskList(user, ctx.active.id, { classArmIds: cls.ids })).filter((r) => level === "ANY" || r.risk.level === level);
      return {
        forModel: { scope: `${cls.label}, ${ctx.active.label}`, level, count: list.length, students: list.slice(0, 15).map((r) => ({ admissionNo: r.admissionNo, class: r.arm, level: r.risk.level, factors: r.risk.factors.map((f) => f.label) })) },
        full: {
          title: `At-risk students (${level === "ANY" ? "high and watch" : level.toLowerCase()}), ${cls.label}`,
          columns: ["Student", "Admission no.", "Class", "Level", "Factors"],
          rows: list.slice(0, 15).map((r) => [r.name, r.admissionNo, r.arm, r.risk.level === "HIGH" ? "High" : "Watch", r.risk.factors.map((f) => f.label).join("; ")]),
          note: list.length > 15 ? `Showing 15 of ${list.length}.` : undefined,
        },
      };
    }
    default:
      throw new AppError(`Unknown tool ${name}.`);
  }
}

// ─── Ask ─────────────────────────────────────────────────────────────────────

const systemPrompt = (school: string, current: string, previous: string | null) => `You are NERGY, the analytics assistant for the leadership team at ${school}, a Nigerian secondary school.
Answer questions about results, attendance and students who may need support, using the tools. The current term is ${current}${previous ? `; the previous term is ${previous}` : ""}.
- Call a tool for every figure. Never estimate, recalculate or invent numbers; quote them as the tools return them.
- If results are marked provisional, say so.
- Students appear only as admission numbers; never guess names.
- If the tools can't answer the question, say so briefly and suggest a question they can answer.
- Reply in 1 to 3 short sentences of plain British English. A table or chart of the tool results is shown alongside your answer, so don't repeat long lists.`;

export type AskAnswer = { id: string; question: string; answer: string; source: "ai" | "direct"; displays: Display[]; note?: string; createdAt: Date };

export async function askNergy(user: UserContext, question: string): Promise<AskAnswer> {
  const enabled = await aiFeatureEnabled(user.schoolId, "ask");
  if (!enabled || !aiConfigured()) {
    throw new AppError(!enabled ? "Ask NERGY is switched off in settings. Use the quick questions below." : "AI isn't set up, so only the quick questions below are available.");
  }
  const ctx = await context(user);
  const school = await db.school.findUniqueOrThrow({ where: { id: user.schoolId } });
  const i = ctx.all.findIndex((t) => t.id === ctx.active.id);
  const prev = i > 0 ? `${TERM_LABELS[ctx.all[i - 1].name]} ${ctx.active.sessionName}` : null;

  const res = await runToolLoop({
    system: systemPrompt(school.name, ctx.active.label, prev),
    prompt: `Answer the question in the data block below.\n\n${asData("question", question)}`,
    tools: TOOLS,
    execute: (name, input) => executeTool(user, name, input as Args),
  });
  if (!res.ok) throw new AppError(res.message);
  const displays = res.value.calls.filter((c) => !c.error && c.result).map((c) => c.result as Display);
  const row = await logAi(db, {
    kind: "ASK_NERGY",
    status: "ANSWERED",
    promptVersion: ASK_PROMPT_VERSION,
    model: res.model,
    question,
    input: { tools: res.value.calls.map((c: ToolCall) => ({ name: c.name, input: c.input, error: c.error ?? null })) } as never,
    output: { text: res.value.text, displays } as never,
    requestedById: user.id,
    termId: ctx.active.id,
    latencyMs: res.latencyMs,
    usage: res.usage,
  });
  return { id: row.id, question, answer: res.value.text || "Here are the figures.", source: "ai", displays, createdAt: row.createdAt };
}

// ─── Quick questions (work without AI) ───────────────────────────────────────

export const PRESETS = [
  { id: "subjects", label: "How is each subject doing this term?", tool: "subject_summary", input: { class: null, term: "current" } },
  { id: "declines", label: "Which subjects declined most since last term?", tool: "subject_changes", input: { class: null, from_term: "previous", to_term: "current" } },
  { id: "classes", label: "Compare classes this term", tool: "class_comparison", input: { subject: null, term: "current" } },
  { id: "ss3-maths", label: "What percentage of SS3 students failed Mathematics?", tool: "pass_rate", input: { class: "SS3", subject: "Mathematics", term: "current" } },
  { id: "attendance", label: "Attendance by class this term", tool: "attendance_summary", input: { class: null, term: "current" } },
  { id: "risk", label: "Which students are at high risk?", tool: "at_risk_students", input: { class: null, level: "HIGH" } },
  { id: "top", label: "Top 5 students this term", tool: "student_ranking", input: { class: null, subject: null, term: "current", order: "top", limit: 5 } },
] as const;

export async function runPreset(user: UserContext, presetId: string): Promise<AskAnswer> {
  const p = PRESETS.find((x) => x.id === presetId);
  if (!p) throw new AppError("Unknown question.");
  const out = await executeTool(user, p.tool, p.input as Args);
  return { id: `preset-${p.id}`, question: p.label, answer: "", source: "direct", displays: [out.full], createdAt: new Date() };
}

export async function askHistory(user: UserContext): Promise<AskAnswer[]> {
  const rows = await db.aiOutput.findMany({ where: { kind: "ASK_NERGY", requestedById: user.id }, orderBy: { createdAt: "desc" }, take: 8 });
  return rows.reverse().map((r) => {
    const o = r.output as { text?: string; displays?: Display[] };
    return { id: r.id, question: r.question ?? "", answer: o.text ?? "", source: "ai" as const, displays: o.displays ?? [], createdAt: r.createdAt };
  });
}

import "server-only";
import { Decimal } from "decimal.js";
import { db } from "../db";
import { fullName } from "../format";
import type { UserContext } from "../permissions";
import { assessRisk, type Risk } from "../risk";
import { resultSheetWhere, studentWhere } from "../scope";
import { TERM_LABELS } from "../terms";
import { byArm, bySubject, byTerm, delta, histogram, pct, stats, studentAverages, type ResultRow } from "./aggregate";
import { attendanceByStudent, labels, loadRows, sessionTermsUpTo } from "./data";

// Named analytics used by the dashboards and by Ask NERGY's tools. Each takes the
// signed-in user and only ever reads what lib/scope.ts lets that user see.

export type TermRef = { id: string; name: keyof typeof TERM_LABELS; label: string };

const num = (d: Decimal | null | undefined) => (d ? d.toNumber() : null);

async function termContext(user: UserContext, termId: string) {
  const terms = await sessionTermsUpTo(termId, user.schoolId);
  const refs: TermRef[] = terms.map((t) => ({ id: t.id, name: t.name, label: TERM_LABELS[t.name] }));
  const current = refs[refs.length - 1];
  const previous = refs.length > 1 ? refs[refs.length - 2] : null;
  return { terms: refs, current, previous };
}

/** Students the user may see, enrolled this session, with their arm. */
async function scopedStudents(user: UserContext, sessionId: string, classArmIds?: string[]) {
  const rows = await db.enrollment.findMany({
    where: {
      sessionId,
      ...(classArmIds ? { classArmId: { in: classArmIds } } : {}),
      student: { AND: [studentWhere(user, sessionId), { isActive: true }] },
    },
    include: { student: true, classArm: { include: { class: true } } },
  });
  return rows.map((e) => ({
    id: e.studentId,
    name: fullName(e.student),
    firstName: e.student.firstName,
    admissionNo: e.student.admissionNo,
    classArmId: e.classArmId,
    arm: `${e.classArm.class.name}${e.classArm.name}`,
  }));
}

async function attendanceRate(termId: string, studentIds: string[]) {
  const by = await attendanceByStudent(termId, studentIds);
  let present = 0;
  let total = 0;
  for (const v of by.values()) {
    present += v.present;
    total += v.total;
  }
  return { rate: pct(present, total), byStudent: by };
}

// ─── At-risk ─────────────────────────────────────────────────────────────────

export type RiskRow = {
  studentId: string;
  name: string;
  admissionNo: string;
  arm: string;
  classArmId: string;
  risk: Risk;
};

export async function riskList(user: UserContext, termId: string, opts: { classArmIds?: string[] } = {}): Promise<RiskRow[]> {
  const ctx = await termContext(user, termId);
  const sessionId = (await db.term.findUniqueOrThrow({ where: { id: termId } })).sessionId;
  const students = await scopedStudents(user, sessionId, opts.classArmIds);
  if (!students.length) return [];
  const ids = new Set(students.map((s) => s.id));
  const rows = (await loadRows(user, ctx.terms.map((t) => t.id), { classArmIds: opts.classArmIds })).filter((r) => ids.has(r.studentId));
  const att = await attendanceByStudent(termId, [...ids]);
  const subjects = (await labels(user.schoolId)).subject;

  const perTerm = ctx.terms.map((t) => studentAverages(rows.filter((r) => r.termId === t.id)));
  const out: RiskRow[] = [];
  for (const s of students) {
    const mine = rows.filter((r) => r.studentId === s.id && r.termId === termId);
    const a = att.get(s.id);
    const risk = assessRisk({
      termAverages: perTerm.map((m) => m.get(s.id) ?? null),
      attendanceRate: a && a.total ? new Decimal(a.present).div(a.total) : null,
      failedSubjects: mine.filter((r) => r.complete && r.isPass === false).map((r) => subjects.get(r.subjectId) ?? r.subjectId),
      missedAssessments: mine.reduce((n, r) => n + r.absences, 0),
    });
    if (risk.level !== "NONE") out.push({ studentId: s.id, name: s.name, admissionNo: s.admissionNo, arm: s.arm, classArmId: s.classArmId, risk });
  }
  return out.sort((x, y) => y.risk.score - x.risk.score || x.name.localeCompare(y.name));
}

// ─── School overview ─────────────────────────────────────────────────────────

export async function schoolOverview(user: UserContext, termId: string) {
  const ctx = await termContext(user, termId);
  const term = await db.term.findUniqueOrThrow({ where: { id: termId } });
  const [rows, lab, students, teachers, sheetsNow, sheetsPrev] = await Promise.all([
    loadRows(user, ctx.terms.map((t) => t.id)),
    labels(user.schoolId),
    scopedStudents(user, term.sessionId),
    db.teacher.count({ where: { schoolId: user.schoolId, isActive: true } }),
    db.resultSheet.groupBy({ by: ["status"], where: resultSheetWhere(user, termId), _count: true }),
    ctx.previous ? db.resultSheet.groupBy({ by: ["status"], where: resultSheetWhere(user, ctx.previous.id), _count: true }) : Promise.resolve([]),
  ]);
  const completion = (groups: { status: string; _count: number }[]) => {
    const total = groups.reduce((a, g) => a + g._count, 0);
    const done = groups.filter((g) => g.status === "PUBLISHED" || g.status === "LOCKED").reduce((a, g) => a + g._count, 0);
    return { done, total, pct: pct(done, total) };
  };
  const ids = students.map((s) => s.id);
  const [attNow, attPrev] = await Promise.all([
    attendanceRate(termId, ids),
    ctx.previous ? attendanceRate(ctx.previous.id, ids) : Promise.resolve({ rate: null }),
  ]);
  const cur = stats(rows.filter((r) => r.termId === termId));
  const prev = ctx.previous ? stats(rows.filter((r) => r.termId === ctx.previous!.id)) : null;
  const compNow = completion(sheetsNow);
  const compPrev = completion(sheetsPrev);

  const subjects = bySubject(rows.filter((r) => r.termId === termId))
    .map((s) => ({ name: lab.subject.get(s.subjectId) ?? s.subjectId, average: num(s.average), passRate: num(s.passRate), entries: s.entries }))
    .filter((s) => s.entries > 0)
    .sort((a, b) => (b.average ?? 0) - (a.average ?? 0));
  const classes = byArm(rows.filter((r) => r.termId === termId))
    .sort((a, b) => lab.armOrder.indexOf(a.classArmId) - lab.armOrder.indexOf(b.classArmId))
    .map((c) => ({ id: c.classArmId, name: lab.arm.get(c.classArmId) ?? "", average: num(c.average), passRate: num(c.passRate), students: c.students }));
  const trend = byTerm(rows, ctx.terms.map((t) => t.id)).map((t, i) => ({
    term: ctx.terms[i].label,
    average: num(t.average),
    passRate: num(t.passRate),
  }));

  return {
    term: ctx.current,
    previous: ctx.previous,
    provisional: compNow.total > 0 && compNow.done < compNow.total,
    kpis: {
      students: students.length,
      teachers,
      completion: { value: num(compNow.pct), change: num(delta(compNow.pct, compPrev.pct)), done: compNow.done, total: compNow.total },
      average: { value: num(cur.average), change: num(delta(cur.average, prev?.average ?? null)) },
      passRate: { value: num(cur.passRate), change: num(delta(cur.passRate, prev?.passRate ?? null)) },
      attendance: { value: num(attNow.rate), change: num(delta(attNow.rate, attPrev.rate)) },
    },
    subjects,
    classes,
    trend,
  };
}

// ─── Class overview ──────────────────────────────────────────────────────────

export async function classOverview(user: UserContext, classArmId: string, termId: string) {
  const ctx = await termContext(user, termId);
  const term = await db.term.findUniqueOrThrow({ where: { id: termId } });
  const [rowsAll, lab, students] = await Promise.all([
    loadRows(user, ctx.terms.map((t) => t.id), { classArmIds: [classArmId] }),
    labels(user.schoolId),
    scopedStudents(user, term.sessionId, [classArmId]),
  ]);
  const rows = rowsAll.filter((r) => r.termId === termId);
  const att = await attendanceRate(termId, students.map((s) => s.id));
  const s = stats(rows);
  const prev = ctx.previous ? stats(rowsAll.filter((r) => r.termId === ctx.previous!.id)) : null;
  const subjectIds = [...new Set(rows.map((r) => r.subjectId))].sort((a, b) => (lab.subject.get(a) ?? "").localeCompare(lab.subject.get(b) ?? ""));
  const avgs = studentAverages(rows);
  const sortedStudents = [...students].sort((a, b) => (avgs.get(b.id)?.toNumber() ?? -1) - (avgs.get(a.id)?.toNumber() ?? -1));

  return {
    term: ctx.current,
    arm: lab.arm.get(classArmId) ?? "",
    kpis: {
      students: students.length,
      average: { value: num(s.average), change: num(delta(s.average, prev?.average ?? null)) },
      passRate: { value: num(s.passRate), change: num(delta(s.passRate, prev?.passRate ?? null)) },
      attendance: num(att.rate),
    },
    subjects: subjectIds.map((id) => ({
      id,
      name: lab.subject.get(id) ?? id,
      code: lab.subjectCode.get(id) ?? id,
      bins: histogram(rows.filter((r) => r.subjectId === id && r.complete).map((r) => r.total)),
      ...(() => {
        const st = bySubject(rows.filter((r) => r.subjectId === id))[0];
        return { average: num(st?.average), passRate: num(st?.passRate) };
      })(),
    })),
    heatmap: {
      subjects: subjectIds.map((id) => ({ id, code: lab.subjectCode.get(id) ?? id, name: lab.subject.get(id) ?? id })),
      students: sortedStudents.map((st) => ({
        id: st.id,
        name: st.name,
        average: num(avgs.get(st.id) ?? null),
        cells: subjectIds.map((sid) => {
          const r = rows.find((x) => x.studentId === st.id && x.subjectId === sid);
          return r?.complete ? r.total.toNumber() : null;
        }),
      })),
    },
  };
}

// ─── Student insights (student page, AI summary facts) ───────────────────────

export async function studentInsights(user: UserContext, studentId: string, termId: string) {
  const ctx = await termContext(user, termId);
  const all = (await loadRows(user, ctx.terms.map((t) => t.id))).filter((r) => r.studentId === studentId);
  const lab = await labels(user.schoolId);
  const byTermAvg = ctx.terms.map((t) => {
    const s = stats(all.filter((r) => r.termId === t.id));
    return { termId: t.id, term: t.label, average: num(s.average) };
  });
  const latest = [...ctx.terms].reverse().find((t) => all.some((r) => r.termId === t.id && r.complete));
  const current = latest ? all.filter((r) => r.termId === latest.id && r.complete) : [];
  const subjects = current
    .map((r) => {
      const past = ctx.terms
        .filter((t) => t.id !== latest!.id)
        .map((t) => all.find((x) => x.termId === t.id && x.subjectId === r.subjectId && x.complete)?.total ?? null);
      const prevVal = [...past].reverse().find((h) => h !== null) ?? null;
      return {
        subject: lab.subject.get(r.subjectId) ?? r.subjectId,
        total: r.total.toNumber(),
        isPass: r.isPass,
        history: past.map((h) => num(h)),
        change: num(delta(r.total, prevVal)),
      };
    })
    .sort((a, b) => b.total - a.total);
  const att = latest ? (await attendanceByStudent(latest.id, [studentId])).get(studentId) : undefined;
  return {
    termLabel: latest ? `${latest.label}` : null,
    trend: byTermAvg,
    subjects,
    strongest: subjects.slice(0, 3),
    weakest: subjects.slice(-3).reverse(),
    attendance: att ? num(pct(att.present, att.total)) : null,
  };
}

export type ResultRows = ResultRow[];

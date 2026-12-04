// Integration tests against the seeded demo database (run `npm run seed` first).
// Every test runs inside a transaction that is always rolled back, so the demo data
// is never changed. Skipped automatically when no database is reachable.

import { beforeAll, describe, expect, it } from "vitest";
import { db, type Tx } from "@/lib/db";
import { can, type UserContext } from "@/lib/permissions";
import { buildReportCard } from "@/lib/report-card";
import { buildBroadsheet } from "@/lib/broadsheet";
import { decideCorrection, requestCorrection, saveScores, transitionSheet } from "@/lib/services/sheets";
import { reportCardResource } from "@/lib/services/report-cards";
import { saveRatings } from "@/lib/services/ratings";
import { loadUserContext } from "@/lib/user-context";
import { executeTool } from "@/lib/ai/ask";
import { decideSuggestion } from "@/lib/ai/comments";
import { stats } from "@/lib/analytics/aggregate";
import { loadRows } from "@/lib/analytics/data";
import { scanAndStoreFlags } from "@/lib/flag-scan";
import { studentTotal } from "@/lib/results";

const ROLLBACK = new Error("rollback");
async function inRollback(fn: (tx: Tx) => Promise<void>) {
  await db
    .$transaction(
      async (tx) => {
        await fn(tx);
        throw ROLLBACK;
      },
      { timeout: 60_000 },
    )
    .catch((e) => {
      if (e !== ROLLBACK) throw e;
    });
}

const SESSION = "session_2025";
let reachable = false;
const users: Record<string, UserContext> = {};

// Decided at collection time (top-level await), so live() can choose it or it.skip.
try {
  reachable = (await db.user.count({ where: { email: "principal@greenfield.demo" } })) === 1;
} catch (err) {
  console.warn("[integration] database not reachable, skipping:", (err as Error).message);
}

beforeAll(async () => {
  if (!reachable) return;
  const ids = {
    teacher: "user_t_okafor", // SS Maths, class teacher SS2A
    hod: "user_t_musa", // HOD Sciences, teaches SS-A Physics
    chemistry: "user_t_iorliam",
    hodSoc: "user_t_omoregie", // HOD Social Sciences
    principal: "user_principal",
    admin: "user_admin",
    parent: (await db.user.findUniqueOrThrow({ where: { email: "emeka.eze@parent.greenfield.demo" } })).id,
  };
  for (const [k, id] of Object.entries(ids)) users[k] = (await loadUserContext(id, SESSION))!;
}, 60_000);

const live = () => (reachable ? it : it.skip);

const setStatus = (tx: Tx, id: string, status: "DRAFT" | "SUBMITTED" | "REVIEWED" | "APPROVED" | "PUBLISHED" | "LOCKED") =>
  tx.resultSheet.update({ where: { id }, data: { status } });

async function firstCell(tx: Tx, sheetId: string) {
  const s = await tx.score.findFirstOrThrow({ where: { resultSheetId: sheetId, isAbsent: false }, orderBy: { studentId: "asc" } });
  return { studentId: s.studentId, componentId: s.componentId, value: s.value!.toString() };
}

describe("lock: scores change only in DRAFT", () => {
  live()("rejects score edits on SUBMITTED, REVIEWED, APPROVED, PUBLISHED and LOCKED sheets", async () => {
    await inRollback(async (tx) => {
      const sheetId = "sheet_third_ss1b_mth"; // Mrs Okafor's DRAFT sheet
      const cell = await firstCell(tx, sheetId);
      for (const status of ["SUBMITTED", "REVIEWED", "APPROVED", "PUBLISHED", "LOCKED"] as const) {
        await setStatus(tx, sheetId, status);
        await expect(saveScores(tx, users.teacher, sheetId, [{ ...cell, raw: "1" }]), status).rejects.toThrow(
          /locked|published|waiting on someone else/,
        );
      }
      // Nothing changed and nothing was logged as a score change.
      const after = await tx.score.findFirstOrThrow({ where: { resultSheetId: sheetId, studentId: cell.studentId, componentId: cell.componentId } });
      expect(after.value!.toString()).toBe(cell.value);
    });
  });

  live()("rejects score entry by a teacher not assigned to the sheet", async () => {
    await inRollback(async (tx) => {
      const cell = await firstCell(tx, "sheet_third_ss1b_mth");
      await expect(saveScores(tx, users.chemistry, "sheet_third_ss1b_mth", [{ ...cell, raw: "5" }])).rejects.toThrow(/permission/);
    });
  });

  live()("refuses corrections on LOCKED sheets: locked results are final", async () => {
    await inRollback(async (tx) => {
      const sheetId = "sheet_first_ss2a_mth";
      const cell = await firstCell(tx, sheetId);
      await setStatus(tx, sheetId, "LOCKED");
      await expect(
        requestCorrection(tx, users.teacher, { sheetId, ...cell, raw: "1", reason: "Re-marked script, page missed" }),
      ).rejects.toThrow(/final/);
    });
  });

  live()("allows no workflow move out of PUBLISHED or LOCKED (no unpublish)", async () => {
    await inRollback(async (tx) => {
      await expect(transitionSheet(tx, users.admin, { sheetId: "sheet_first_jss1a_eng", action: "return", note: "please reopen this" })).rejects.toThrow(
        /correction request/,
      );
    });
  });
});

describe("audit: every score write leaves a record", () => {
  live()("writes one audit row per changed cell and a score.rejected row for 105", async () => {
    await inRollback(async (tx) => {
      const sheetId = "sheet_third_ss1b_mth";
      const scores = await tx.score.findMany({ where: { resultSheetId: sheetId, isAbsent: false }, take: 3, orderBy: { id: "asc" } });
      const before = await tx.auditLog.count({ where: { OR: [{ entityId: sheetId }, { entityType: "Score" }] } });
      const exam = await tx.assessmentComponent.findFirstOrThrow({ where: { code: "EXAM", gradingScheme: { terms: { some: { id: "term_2025_third" } } } } });
      const res = await saveScores(tx, users.teacher, sheetId, [
        { studentId: scores[0].studentId, componentId: scores[0].componentId, raw: scores[0].value!.toString() }, // unchanged
        { studentId: scores[1].studentId, componentId: scores[1].componentId, raw: "0" }, // changed
        { studentId: scores[2].studentId, componentId: scores[2].componentId, raw: "ABS" }, // changed
        { studentId: scores[0].studentId, componentId: exam.id, raw: "105" }, // rejected
      ]);
      expect(res.filter((r) => r.ok)).toHaveLength(3);
      expect(res.find((r) => !r.ok)?.message).toMatch(/maximum is 60/);
      const rows = await tx.auditLog.findMany({ where: { OR: [{ entityId: sheetId }, { entityType: "Score" }] }, orderBy: { createdAt: "desc" }, take: 10 });
      const added = (await tx.auditLog.count({ where: { OR: [{ entityId: sheetId }, { entityType: "Score" }] } })) - before;
      expect(added).toBe(3);
      expect(rows.filter((r) => r.action === "score.update")).toHaveLength(2);
      expect(rows.some((r) => r.action === "score.rejected" && r.summary.includes("105"))).toBe(true);
    });
  });

  live()("writes no score audit when the save is refused", async () => {
    await inRollback(async (tx) => {
      const sheetId = "sheet_first_ss2a_mth"; // PUBLISHED
      const cell = await firstCell(tx, sheetId);
      const before = await tx.auditLog.count({ where: { action: { startsWith: "score." } } });
      await expect(saveScores(tx, users.teacher, sheetId, [{ ...cell, raw: "1" }])).rejects.toThrow();
      expect(await tx.auditLog.count({ where: { action: { startsWith: "score." } } })).toBe(before);
    });
  });

  live()("records old value, new value, user and reason on an approved correction", async () => {
    await inRollback(async (tx) => {
      const sheetId = "sheet_second_ss2a_mth";
      const cell = await firstCell(tx, sheetId);
      const req = await requestCorrection(tx, users.teacher, { sheetId, ...cell, raw: "0", reason: "Script re-marked; page 3 was not counted." });
      await decideCorrection(tx, users.principal, { requestId: req.id, approve: true });
      const score = await tx.score.findFirstOrThrow({ where: { resultSheetId: sheetId, studentId: cell.studentId, componentId: cell.componentId } });
      expect(score.value!.toString()).toBe("0");
      const audit = await tx.auditLog.findFirstOrThrow({ where: { action: "score.correct", studentId: cell.studentId }, orderBy: { createdAt: "desc" } });
      expect(audit.actorId).toBe(users.principal.id);
      expect(audit.reason).toMatch(/re-marked/);
      expect(audit.before).toMatchObject({ value: cell.value });
      expect(audit.after).toMatchObject({ value: "0" });
      expect(audit.summary).toMatch(/Mrs Ngozi Okafor modified Mathematics score/);
    });
  });

  live()("rejects any UPDATE or DELETE on the audit log at the database level", async () => {
    await expect(db.auditLog.updateMany({ where: { id: "audit_planted_105" }, data: { summary: "edited" } })).rejects.toThrow(/append-only/);
    await expect(db.auditLog.deleteMany({ where: { id: "audit_planted_105" } })).rejects.toThrow(/append-only/);
  });
});

describe("workflow: illegal transitions are rejected", () => {
  live()("refuses to approve a sheet that hasn't been reviewed", async () => {
    await inRollback(async (tx) => {
      await setStatus(tx, "sheet_third_ss2a_mth", "SUBMITTED");
      await expect(transitionSheet(tx, users.principal, { sheetId: "sheet_third_ss2a_mth", action: "approve" })).rejects.toThrow(/submitted sheet can't be approved/);
    });
  });

  live()("refuses a subject teacher reviewing or a teacher approving", async () => {
    await inRollback(async (tx) => {
      await setStatus(tx, "sheet_third_ss2a_mth", "SUBMITTED");
      await setStatus(tx, "sheet_third_ss2b_mth", "REVIEWED");
      await expect(transitionSheet(tx, users.teacher, { sheetId: "sheet_third_ss2a_mth", action: "review" })).rejects.toThrow(/can't review/);
      await expect(transitionSheet(tx, users.hod, { sheetId: "sheet_third_ss2b_mth", action: "approve" })).rejects.toThrow(/can't approve/);
    });
  });

  live()("refuses an HOD reviewing their own sheet; the Principal reviews it instead", async () => {
    await inRollback(async (tx) => {
      const sheetId = "sheet_third_ss1a_phy"; // taught by the HOD himself
      await setStatus(tx, sheetId, "SUBMITTED");
      await expect(transitionSheet(tx, users.hod, { sheetId, action: "review" })).rejects.toThrow();
      const res = await transitionSheet(tx, users.principal, { sheetId, action: "review" });
      expect(res.to).toBe("REVIEWED");
    });
  });

  live()("requires a note to return a sheet, then logs the transition", async () => {
    await inRollback(async (tx) => {
      await setStatus(tx, "sheet_third_ss2a_mth", "SUBMITTED");
      await expect(transitionSheet(tx, users.hod, { sheetId: "sheet_third_ss2a_mth", action: "return" })).rejects.toThrow(/note/);
      const res = await transitionSheet(tx, users.hod, { sheetId: "sheet_third_ss2a_mth", action: "return", note: "Check row 8: Mathematics jumped 41 points." });
      expect(res.to).toBe("DRAFT");
      const h = await tx.statusHistory.findFirstOrThrow({ where: { resultSheetId: "sheet_third_ss2a_mth" }, orderBy: { createdAt: "desc" } });
      expect(h).toMatchObject({ toStatus: "DRAFT", actorId: users.hod.id, note: "Check row 8: Mathematics jumped 41 points." });
    });
  });

  live()("refuses to submit a sheet with missing scores", async () => {
    await inRollback(async (tx) => {
      await setStatus(tx, "sheet_third_ss1a_mth", "DRAFT");
      await expect(transitionSheet(tx, users.teacher, { sheetId: "sheet_third_ss1a_mth", action: "submit" })).rejects.toThrow(/missing scores/);
    });
  });
});

describe("privacy: parents and report cards", () => {
  live()("lets a parent download their own child's report card but not another child's", async () => {
    const [own] = users.parent.childStudentIds;
    const other = await db.student.findFirstOrThrow({ where: { id: { notIn: users.parent.childStudentIds } } });
    expect(can(users.parent, "reportCards.download", await reportCardResource(own, "term_2025_first", users.parent.schoolId))).toBe(true);
    expect(can(users.parent, "reportCards.download", await reportCardResource(other.id, "term_2025_first", users.parent.schoolId))).toBe(false);
    expect(can(users.parent, "students.read", { studentId: other.id })).toBe(false);
  });

  live()("builds report cards from published results only", async () => {
    const [own] = users.parent.childStudentIds;
    const card = await buildReportCard(db, own, "term_2025_first", users.parent.schoolId);
    expect(card.subjects).toHaveLength(9);
    expect(card.summary.average).toMatch(/^\d+\.\d{2}$/);
    // The terminal-sheet fields: totals, class average, grade analysis, ratings, names.
    expect(card.summary.totalObtainable).toBe("900");
    expect(card.summary.classAverage).toMatch(/^\d+\.\d{2}$/);
    expect(card.gradeAnalysis.map((g) => g.grade)).toEqual(["A", "AB", "B", "C", "D", "E", "F"]);
    expect(card.gradeAnalysis.reduce((n, g) => n + g.count, 0)).toBe(9);
    expect(card.traits.affective).toHaveLength(14);
    expect(card.traits.psychomotor).toHaveLength(7);
    expect(card.traits.affective.every((t) => t.rating)).toBe(true);
    expect(card.signatories.classTeacher).toBeTruthy();
    expect(card.signatories.principal).toBe("Dr Aminu Bello");
    // Third Term isn't fully published for this arm yet.
    await expect(buildReportCard(db, own, "term_2025_third", users.parent.schoolId)).rejects.toThrow(/once every subject/);
  });
});

// ─── Step 3: anomaly flags, analytics, AI comment review ─────────────────────

describe("seeded anomalies are caught", () => {
  live()("flags the identical-scores sheet, the 41-point jump and the refused 105", async () => {
    const flags = await db.flag.findMany({ where: { kind: "ANOMALY", status: "OPEN" }, include: { student: true } });
    const on = (sheetId: string, rule: string) => flags.filter((f) => f.resultSheetId === sheetId && f.ruleCode === rule);
    expect(on("sheet_third_jss3b_sst", "IDENTICAL_SCORES")).toHaveLength(1);
    expect(on("sheet_third_ss1a_che", "REJECTED_ENTRY")[0]?.title).toBe("Needs review: an entry of 105 was refused");
  });

  live()("raises the 41-point jump when SS2A Mathematics is checked (it starts in draft)", async () => {
    await inRollback(async (tx) => {
      const flags = await scanAndStoreFlags(tx, "sheet_third_ss2a_mth");
      const jump = flags.find((f) => f.ruleCode === "JUMP" && f.studentId === "stu_ss2a_08");
      expect(jump?.evidence).toMatchObject({ current: "79", previous: ["41", "38"] });
    });
  });

  live()("sets up SS2A for the presentation: everything approved but Mathematics", async () => {
    const sheets = await db.resultSheet.findMany({ where: { classArmId: "arm_ss2a", termId: "term_2025_third" }, select: { subjectId: true, status: true } });
    expect(sheets).toHaveLength(9);
    expect(sheets.filter((x) => x.subjectId !== "subj_mth").every((x) => x.status === "APPROVED")).toBe(true);
    expect(sheets.find((x) => x.subjectId === "subj_mth")?.status).toBe("DRAFT");
  });

  live()("raises no range or identical-score flags on an ordinary published sheet", async () => {
    await inRollback(async (tx) => {
      const open = await scanAndStoreFlags(tx, "sheet_second_jss1a_eng");
      expect(open.filter((f) => f.ruleCode === "IDENTICAL_SCORES" || f.ruleCode === "OUT_OF_RANGE")).toEqual([]);
    });
  });

  live()("blocks review until open flags are settled, then allows it", async () => {
    await inRollback(async (tx) => {
      const sheetId = "sheet_third_jss3b_sst";
      await setStatus(tx, sheetId, "SUBMITTED");
      const hodSoc = users.hodSoc;
      await expect(transitionSheet(tx, hodSoc, { sheetId, action: "review" })).rejects.toThrow(/review first/);
      await tx.flag.updateMany({ where: { resultSheetId: sheetId, status: "OPEN" }, data: { status: "DISMISSED" } });
      expect((await transitionSheet(tx, hodSoc, { sheetId, action: "review" })).to).toBe("REVIEWED");
    });
  });
});

describe("analytics figures", () => {
  live()("pass rate for SS3 Mathematics matches an independent count", async () => {
    const tool = await executeTool(users.principal, "pass_rate", { class: "SS3", subject: "Mathematics", term: "previous" });
    // Independent count: Second Term, SS3A + SS3B Mathematics, complete totals of 50+ pass (E and above).
    const sheets = await db.resultSheet.findMany({
      where: { termId: "term_2025_second", subjectId: "subj_mth", classArmId: { in: ["arm_ss3a", "arm_ss3b"] } },
      include: { scores: true, term: { include: { gradingScheme: { include: { components: true } } } } },
    });
    let passed = 0;
    let total = 0;
    for (const sh of sheets) {
      const comps = sh.term.gradingScheme.components.map((c) => ({ ...c, maxScore: c.maxScore.toString() }));
      for (const studentId of new Set(sh.scores.map((x) => x.studentId))) {
        const cells = sh.scores.filter((x) => x.studentId === studentId).map((x) => ({ componentId: x.componentId, value: x.value?.toString() ?? null, isAbsent: x.isAbsent }));
        const t = studentTotal(cells, comps);
        if (!t.total) continue;
        total++;
        if (t.total.gte(50)) passed++;
      }
    }
    const f = tool.forModel as { passed: number; failed: number; passRate: number };
    expect([f.passed, f.failed]).toEqual([passed, total - passed]);
    expect(f.passRate).toBeCloseTo((passed / total) * 100, 2);
  });

  live()("limits a subject teacher's analytics to their own sheets", async () => {
    const mine = await loadRows(users.teacher, ["term_2025_second"]);
    // Outside SS2A (her form class) she only ever sees Mathematics.
    expect(mine.filter((r) => r.classArmId !== "arm_ss2a").every((r) => r.subjectId === "subj_mth")).toBe(true);
    const school = stats(await loadRows(users.principal, ["term_2025_second"]));
    expect(stats(mine).entries).toBeLessThan(school.entries);
  });

  live()("never gives the model student names, only admission numbers", async () => {
    const tool = await executeTool(users.principal, "student_ranking", { class: null, subject: null, term: "previous", order: "top", limit: 3 });
    const forModel = JSON.stringify(tool.forModel);
    const names = await db.student.findMany({ select: { firstName: true, lastName: true } });
    expect(names.some((n) => forModel.includes(`${n.firstName} ${n.lastName}`))).toBe(false);
    expect(forModel).toMatch(/GMC\/\d{4}\/\d{4}/);
    expect(tool.full.columns).toContain("Student"); // the Principal's table does show names
  });
});

describe("AI comment suggestions need a human", () => {
  const suggestion = (tx: Tx, studentId: string, sheetId: string, text: string) =>
    tx.aiOutput.create({
      data: {
        kind: "TEACHER_COMMENT",
        promptVersion: "test",
        model: "test",
        input: {},
        output: { text },
        requestedById: users.teacher.id,
        studentId,
        termId: "term_2025_third",
        targetType: "comment:SUBJECT_TEACHER",
        targetId: sheetId,
      },
    });

  live()("saves the teacher's comment on accept, marks edits, and records the review", async () => {
    await inRollback(async (tx) => {
      const sheetId = "sheet_third_ss1b_mth"; // DRAFT, Mrs Okafor's
      await setStatus(tx, sheetId, "DRAFT");
      const [a, b] = await tx.enrollment.findMany({ where: { classArmId: "arm_ss1b" }, take: 2, orderBy: { studentId: "asc" } });
      const s1 = await suggestion(tx, a.studentId, sheetId, "Solid work in algebra this term.");
      const s2 = await suggestion(tx, b.studentId, sheetId, "Keep practising fractions.");
      await decideSuggestion(tx, users.teacher, { aiOutputId: s1.id, decision: "accept" });
      await decideSuggestion(tx, users.teacher, { aiOutputId: s2.id, decision: "accept", body: "Keep practising fractions every week." });
      const c1 = await tx.comment.findFirstOrThrow({ where: { aiOutputId: s1.id } });
      const c2 = await tx.comment.findFirstOrThrow({ where: { aiOutputId: s2.id } });
      expect([c1.source, c1.authorId, c1.kind]).toEqual(["AI_ACCEPTED", users.teacher.id, "SUBJECT_TEACHER"]);
      expect([c2.source, c2.body]).toEqual(["AI_EDITED", "Keep practising fractions every week."]);
      expect((await tx.aiOutput.findUniqueOrThrow({ where: { id: s2.id } })).status).toBe("EDITED");
      expect(await tx.auditLog.count({ where: { action: "ai.accept", entityId: { in: [s1.id, s2.id] } } })).toBe(2);
    });
  });

  live()("refuses to accept a suggestion once the sheet has left draft", async () => {
    await inRollback(async (tx) => {
      const sheetId = "sheet_third_ss1b_mth";
      const e = await tx.enrollment.findFirstOrThrow({ where: { classArmId: "arm_ss1b" } });
      const s = await suggestion(tx, e.studentId, sheetId, "Good term.");
      await setStatus(tx, sheetId, "SUBMITTED");
      await expect(decideSuggestion(tx, users.teacher, { aiOutputId: s.id, decision: "accept" })).rejects.toThrow(/locked/);
    });
  });

  live()("doesn't let another teacher accept a suggestion for a sheet they don't teach", async () => {
    await inRollback(async (tx) => {
      const sheetId = "sheet_third_ss1b_mth";
      await setStatus(tx, sheetId, "DRAFT");
      const e = await tx.enrollment.findFirstOrThrow({ where: { classArmId: "arm_ss1b" } });
      const s = await suggestion(tx, e.studentId, sheetId, "Good term.");
      await expect(decideSuggestion(tx, users.chemistry, { aiOutputId: s.id, decision: "accept" })).rejects.toThrow(/permission/);
    });
  });
});

// ─── Step 4: rate limits ─────────────────────────────────────────────────────

describe("rate limits (database-backed)", () => {
  live()("allows up to the limit in a window, refuses the next, and resets in the next window", async () => {
    const { hit, LIMITS } = await import("@/lib/rate-limit");
    await inRollback(async (tx) => {
      const now = new Date("2026-07-17T10:00:00Z");
      const id = "test@example.com:203.0.113.7";
      for (let i = 1; i <= LIMITS.login.max; i++) {
        expect((await hit("login", id, tx, now)).allowed).toBe(true);
      }
      const over = await hit("login", id, tx, now);
      expect(over).toMatchObject({ allowed: false, count: LIMITS.login.max + 1, remaining: 0 });
      // A different person isn't affected.
      expect((await hit("login", "other@example.com:203.0.113.7", tx, now)).allowed).toBe(true);
      // The next window starts fresh.
      const later = new Date(now.getTime() + LIMITS.login.windowSeconds * 1000);
      expect((await hit("login", id, tx, later)).count).toBe(1);
    });
  });
});

describe("trait ratings follow the class-teacher rules", () => {
  live()("lets the class teacher rate, audits it, and refuses other teachers and locked terms", async () => {
    await inRollback(async (tx) => {
      const student = "stu_ss2a_20"; // SS2A, not yet rated this term
      const traits = await tx.trait.findMany({ orderBy: { id: "asc" }, take: 2 });
      const input = { termId: "term_2025_third", studentId: student, ratings: traits.map((t) => ({ traitId: t.id, rating: "B" as const })) };

      expect(await saveRatings(tx, users.teacher, input)).toEqual({ changed: 2 });
      expect(await tx.traitRating.count({ where: { studentId: student, termId: "term_2025_third" } })).toBe(2);
      const audit = await tx.auditLog.findFirstOrThrow({ where: { action: "ratings.update", entityId: student } });
      expect(audit.after).toMatchObject({ [traits[0].name]: "B" });
      // Saving the same values again changes nothing and writes no audit row.
      expect(await saveRatings(tx, users.teacher, input)).toEqual({ changed: 0 });

      // Not SS2A's class teacher.
      await expect(saveRatings(tx, users.hod, input)).rejects.toThrow();
      // Second Term is published for SS2A, so its ratings are locked.
      await expect(saveRatings(tx, users.teacher, { ...input, termId: "term_2025_second" })).rejects.toThrow(/locked/);
    });
  });
});

describe("broadsheets", () => {
  live()("matches the report card and is final once every subject is published", async () => {
    const b = await buildBroadsheet(users.principal, "arm_ss2a", "term_2025_second");
    expect(b.final).toBe(true);
    expect(b.partial).toBe(false);
    expect(b.subjects).toHaveLength(9);
    expect(b.students).toHaveLength(25);
    const card = await buildReportCard(db, "stu_ss2a_01", "term_2025_second", users.principal.schoolId);
    const row = b.students.find((s) => s.id === "stu_ss2a_01")!;
    expect(row.average).toBe(card.summary.average);
    expect(row.position).toBe(card.summary.position);
    expect(row.total).toBe(card.summary.totalScore);
    expect(b.classAverage).toBe(card.summary.classAverage);
  });

  live()("is provisional mid-term and leaves out overall figures for an HOD outside their department", async () => {
    const full = await buildBroadsheet(users.teacher, "arm_ss2a", "term_2025_third"); // class teacher of SS2A
    expect(full.final).toBe(false);
    expect(full.partial).toBe(false);
    const hod = await buildBroadsheet(users.hod, "arm_ss2a", "term_2025_third"); // Sciences HOD
    expect(hod.partial).toBe(true);
    expect(hod.subjects.length).toBeLessThan(full.subjects.length);
    expect(hod.classAverage).toBeNull();
    expect(hod.students.every((s) => s.average === null && s.position === null)).toBe(true);
  });
});

// Demo seed: Greenfield Model College, Abuja, 2025/2026 session.
// Idempotent: it empties every table and rebuilds the same data each run (seeded RNG,
// deterministic ids). Refuses to run in production unless SEED_ALLOW=true.
//
// Story: First and Second Term are complete and PUBLISHED. Third Term is mid-processing
// as of DEMO_TODAY, with sheets spread across DRAFT → APPROVED so every role has work.
// Planted cases for the AI layer (Step 3): a rejected entry of 105 (SS1A Chemistry), a sheet where every
// student has identical scores, and a 41-point jump in one student's Mathematics.

import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../generated/prisma/client";
import type { AttendanceStatus, Gender, RoleKey, SheetStatus, TermName } from "../generated/prisma/enums";
import { saveSnapshot } from "../lib/demo-data";
import { scanAndStoreFlags } from "../lib/flag-scan";
import { at, date, schoolDays, SESSION, TERMS } from "./seed/calendar";
import { HOUSES, NAME_POOLS } from "./seed/names";
import { clamp, createRng } from "./seed/rng";

const DEMO_TODAY = process.env.DEMO_TODAY ?? "2026-07-17";
const rng = createRng(20252026);
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

// ─── Static data ─────────────────────────────────────────────────────────────

const SCHOOL_ID = "school_gmc";

const DEPARTMENTS = [
  { key: "sci", name: "Sciences" },
  { key: "lang", name: "Languages & Arts" },
  { key: "soc", name: "Social Sciences" },
] as const;
type DeptKey = (typeof DEPARTMENTS)[number]["key"];

/** offset: how much harder (negative) or easier (positive) the subject tends to score. */
const SUBJECTS: { code: string; name: string; dept: DeptKey; required?: boolean; offset: number }[] = [
  { code: "ENG", name: "English Language", dept: "lang", required: true, offset: 1 },
  { code: "MTH", name: "Mathematics", dept: "sci", required: true, offset: -4 },
  { code: "BSC", name: "Basic Science", dept: "sci", offset: 0 },
  { code: "BTE", name: "Basic Technology", dept: "sci", offset: 0 },
  { code: "SST", name: "Social Studies", dept: "soc", offset: 4 },
  { code: "CIV", name: "Civic Education", dept: "soc", offset: 6 },
  { code: "AGR", name: "Agricultural Science", dept: "sci", offset: 3 },
  { code: "CMP", name: "Computer Studies", dept: "sci", offset: 3 },
  { code: "RST", name: "Religious Studies (CRS/IRS)", dept: "lang", offset: 6 },
  { code: "BIO", name: "Biology", dept: "sci", offset: -1 },
  { code: "ECO", name: "Economics", dept: "soc", offset: 0 },
  { code: "PHY", name: "Physics", dept: "sci", offset: -5 },
  { code: "CHE", name: "Chemistry", dept: "sci", offset: -4 },
  { code: "FMT", name: "Further Mathematics", dept: "sci", offset: -7 },
  { code: "GEO", name: "Geography", dept: "soc", offset: 0 },
  { code: "GOV", name: "Government", dept: "soc", offset: 2 },
  { code: "LIT", name: "Literature-in-English", dept: "lang", offset: -1 },
  { code: "CRS", name: "Christian Religious Studies", dept: "lang", offset: 5 },
  { code: "COM", name: "Commerce", dept: "soc", offset: 2 },
];
const subjectOf = (code: string) => SUBJECTS.find((s) => s.code === code)!;

const CLASSES = [
  { name: "JSS1", level: 1, section: "Junior" },
  { name: "JSS2", level: 2, section: "Junior" },
  { name: "JSS3", level: 3, section: "Junior" },
  { name: "SS1", level: 4, section: "Senior" },
  { name: "SS2", level: 5, section: "Senior" },
  { name: "SS3", level: 6, section: "Senior" },
];

const JSS_SUBJECTS = ["ENG", "MTH", "BSC", "BTE", "SST", "CIV", "AGR", "CMP", "RST"];
const SS_CORE = ["ENG", "MTH", "CIV", "BIO", "ECO"];
const SS_SCIENCE = [...SS_CORE, "PHY", "CHE", "FMT", "GEO"];
const SS_ARTS = [...SS_CORE, "GOV", "LIT", "CRS", "COM"];

type ArmDef = { id: string; label: string; className: string; level: number; arm: "A" | "B"; senior: boolean; subjects: string[] };
const ARMS: ArmDef[] = CLASSES.flatMap((c) =>
  (["A", "B"] as const).map((arm) => {
    const senior = c.section === "Senior";
    return {
      id: `arm_${c.name.toLowerCase()}${arm.toLowerCase()}`,
      label: `${c.name}${arm}`,
      className: c.name,
      level: c.level,
      arm,
      senior,
      subjects: senior ? (arm === "A" ? SS_SCIENCE : SS_ARTS) : JSS_SUBJECTS,
    };
  }),
);

type TeachSpec = { code: string; section: "JSS" | "SS"; arm?: "A" | "B" };
type TeacherDef = {
  key: string;
  title: string;
  first: string;
  last: string;
  teaches: TeachSpec[];
  classTeacherOf?: string;
  hodOf?: DeptKey;
};
const jss = (code: string): TeachSpec => ({ code, section: "JSS" });
const ss = (code: string, arm?: "A" | "B"): TeachSpec => ({ code, section: "SS", arm });

const TEACHERS: TeacherDef[] = [
  { key: "okafor", title: "Mrs", first: "Ngozi", last: "Okafor", teaches: [ss("MTH")], classTeacherOf: "SS2A" },
  { key: "musa", title: "Mr", first: "Ibrahim", last: "Musa", teaches: [ss("PHY", "A"), jss("BTE")], classTeacherOf: "SS1A", hodOf: "sci" },
  { key: "bakare", title: "Mr", first: "Tunde", last: "Bakare", teaches: [jss("MTH")], classTeacherOf: "JSS3A" },
  { key: "etim", title: "Mrs", first: "Blessing", last: "Etim", teaches: [jss("ENG")], classTeacherOf: "JSS1A" },
  { key: "abdullahi", title: "Mrs", first: "Hauwa", last: "Abdullahi", teaches: [ss("ENG")], classTeacherOf: "SS3B", hodOf: "lang" },
  { key: "obi", title: "Mr", first: "Chinedu", last: "Obi", teaches: [jss("BSC")], classTeacherOf: "JSS2A" },
  { key: "ogunleye", title: "Dr", first: "Folake", last: "Ogunleye", teaches: [ss("BIO")], classTeacherOf: "SS3A" },
  { key: "iorliam", title: "Mr", first: "Terver", last: "Iorliam", teaches: [ss("CHE", "A"), jss("AGR")], classTeacherOf: "JSS2B" },
  { key: "omoregie", title: "Mrs", first: "Ese", last: "Omoregie", teaches: [jss("CIV"), ss("CIV")], classTeacherOf: "JSS1B", hodOf: "soc" },
  { key: "garba", title: "Mr", first: "Yusuf", last: "Garba", teaches: [jss("SST")], classTeacherOf: "JSS3B" },
  { key: "nwachukwu", title: "Mrs", first: "Ifeoma", last: "Nwachukwu", teaches: [ss("ECO")], classTeacherOf: "SS1B" },
  { key: "tonye", title: "Mr", first: "Ebiye", last: "Tonye", teaches: [ss("FMT", "A"), ss("GEO", "A")], classTeacherOf: "SS2B" },
  { key: "adebayo", title: "Mrs", first: "Grace", last: "Adebayo", teaches: [jss("CMP")] },
  { key: "okon", title: "Mr", first: "Samuel", last: "Okon", teaches: [ss("LIT", "B"), jss("RST")] },
  { key: "lawal", title: "Mrs", first: "Rukayat", last: "Lawal", teaches: [ss("GOV", "B"), ss("CRS", "B"), ss("COM", "B")] },
];

function teacherFor(arm: ArmDef, code: string): TeacherDef {
  const t = TEACHERS.find((t) =>
    t.teaches.some(
      (s) => s.code === code && s.section === (arm.senior ? "SS" : "JSS") && (!s.arm || s.arm === arm.arm),
    ),
  );
  if (!t) throw new Error(`No teacher for ${arm.label} ${code}`);
  return t;
}

const COMPONENTS = [
  { code: "CA1", name: "1st CA", maxScore: 10 },
  { code: "CA2", name: "2nd CA", maxScore: 10 },
  { code: "ASSIGN", name: "Note/Assignment", maxScore: 10 },
  { code: "PROJ", name: "Midterm Project", maxScore: 10 },
  { code: "EXAM", name: "Examination", maxScore: 60 },
];

const BANDS = [
  { grade: "A", minScore: 95, maxScore: 100, remark: "Distinction", gradePoint: 6, isPass: true },
  { grade: "AB", minScore: 85, maxScore: 94, remark: "Very Good", gradePoint: 5, isPass: true },
  { grade: "B", minScore: 75, maxScore: 84, remark: "Satisfactory", gradePoint: 4, isPass: true },
  { grade: "C", minScore: 65, maxScore: 74, remark: "Average", gradePoint: 3, isPass: true },
  { grade: "D", minScore: 55, maxScore: 64, remark: "Fair", gradePoint: 2, isPass: true },
  { grade: "E", minScore: 50, maxScore: 54, remark: "Barely Passing", gradePoint: 1, isPass: true },
  { grade: "F", minScore: 0, maxScore: 49, remark: "Fail", gradePoint: 0, isPass: false },
];

/** Report-card traits, rated A–E by the class teacher each term. */
const TRAITS = {
  AFFECTIVE: [
    "Punctuality", "Neatness", "Attentiveness", "Politeness", "Class participation", "Honesty", "Respect to authority",
    "Perseverance", "Self control", "Leadership", "Emotional stability", "Sense of responsibility", "Handling of property", "Sociability",
  ],
  PSYCHOMOTOR: ["Craft", "Drama & painting", "Music", "Dancing", "Games & sports", "Handwriting", "Vocational skills"],
} as const;

const TERM_LABEL: Record<TermName, string> = { FIRST: "First Term", SECOND: "Second Term", THIRD: "Third Term" };

// ─── Helpers ─────────────────────────────────────────────────────────────────

const ascii = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const pad = (n: number, w = 4) => String(n).padStart(w, "0");

async function insertMany<T>(label: string, rows: T[], fn: (chunk: T[]) => Promise<unknown>, size = 2000) {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
  if (rows.length > 500) console.log(`  ${label}: ${rows.length}`);
}

async function reset() {
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (!tables.length) return;
  const list = tables.map((t) => `"${t.tablename}"`).join(", ");
  // TRUNCATE bypasses the AuditLog row trigger by design; only this dev reset uses it.
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

// ─── Students ────────────────────────────────────────────────────────────────

type Profile = "steady" | "improving" | "declining" | "atRisk";
type StudentDef = {
  id: string;
  arm: ArmDef;
  first: string;
  middle: string | null;
  last: string;
  gender: Gender;
  group: string;
  admissionNo: string;
  profile: Profile;
  ability: number;
  slope: number;
  aptitude: Record<string, number>;
  attendanceRate: number;
  familyId: number;
  email: string;
  /** Forced subject totals per term, for planted cases. */
  overrides?: Record<string, [number, number, number]>;
};
type Family = { id: number; surname: string; group: string; guardianFirst: string; guardianGender: Gender; children: number };

const usedEmails = new Set<string>();
function uniqueEmail(local: string, domain: string) {
  let candidate = `${local}@${domain}`;
  for (let n = 2; usedEmails.has(candidate); n++) candidate = `${local}${n}@${domain}`;
  usedEmails.add(candidate);
  return candidate;
}

const groupEntries = Object.entries(NAME_POOLS).map(([k, v]) => [k, v.weight] as const);

function profileParams(profile: Profile) {
  switch (profile) {
    case "steady":
      return { ability: clamp(rng.normal(70, 10), 45, 97), slope: rng.normal(0, 1.2), attendance: rng.normal(0.95, 0.02) };
    case "improving":
      return { ability: clamp(rng.normal(60, 7), 46, 78), slope: rng.normal(7, 1), attendance: rng.normal(0.95, 0.02) };
    case "declining":
      return { ability: clamp(rng.normal(74, 7), 58, 92), slope: rng.normal(-6, 1), attendance: rng.normal(0.9, 0.03) };
    case "atRisk":
      return { ability: clamp(rng.normal(54, 4), 46, 60), slope: rng.normal(-6, 1), attendance: rng.normal(0.72, 0.04) };
  }
}

function buildStudents() {
  const families: Family[] = [];
  const students: StudentDef[] = [];
  const seenNames = new Set<string>();

  const newStudent = (
    arm: ArmDef,
    seq: number,
    fixed?: Partial<StudentDef> & { first: string; last: string; gender: Gender; group: string; profile: Profile; familyId?: number },
  ): StudentDef => {
    let first: string, last: string, gender: Gender, group: string, familyId: number;
    let middle: string | null = null;
    const profile: Profile =
      fixed?.profile ??
      rng.weighted<Profile>([["steady", 75], ["improving", 10], ["declining", 10], ["atRisk", 5]]);

    if (fixed) {
      ({ first, last, gender, group } = fixed);
      familyId = fixed.familyId ?? -1;
    } else {
      // About 1 in 14 students is a sibling of someone already enrolled.
      const sibling = families.length > 20 && rng.chance(0.07)
        ? rng.pick(families.filter((f) => f.children < 3 && f.surname !== "Eze"))
        : undefined;
      gender = rng.chance(0.5) ? "MALE" : "FEMALE";
      group = sibling?.group ?? rng.weighted(groupEntries);
      const pool = NAME_POOLS[group];
      do {
        first = rng.pick(gender === "MALE" ? pool.male : pool.female);
        last = sibling?.surname ?? rng.pick(pool.surnames.filter((s) => s !== "Eze"));
      } while (seenNames.has(`${first} ${last}`));
      if (rng.chance(0.6)) {
        const m = rng.pick(gender === "MALE" ? pool.male : pool.female);
        if (m !== first) middle = m;
      }
      familyId = sibling?.id ?? -1;
    }
    seenNames.add(`${first} ${last}`);

    if (familyId === -1) {
      const pool = NAME_POOLS[group];
      const guardianGender: Gender = rng.chance(0.55) ? "MALE" : "FEMALE";
      families.push({
        id: families.length,
        surname: last,
        group,
        guardianFirst: rng.pick(guardianGender === "MALE" ? pool.male : pool.female),
        guardianGender,
        children: 0,
      });
      familyId = families.length - 1;
    }
    families[familyId].children++;

    const p = profileParams(profile);
    const entryYear = 2025 - (arm.level - 1);
    const s: StudentDef = {
      id: `stu_${arm.label.toLowerCase()}_${pad(seq, 2)}`,
      arm,
      first,
      middle,
      last,
      gender,
      group,
      admissionNo: `GMC/${entryYear}/${pad((arm.arm === "A" ? 0 : 100) + seq)}`,
      profile,
      ability: fixed?.ability ?? p.ability,
      slope: fixed?.slope ?? p.slope,
      aptitude: Object.fromEntries(SUBJECTS.map((sub) => [sub.code, rng.normal(0, 6)])),
      attendanceRate: clamp(p.attendance, 0.6, 0.995),
      familyId,
      email: uniqueEmail(`${ascii(first)}.${ascii(last)}`, "student.greenfield.demo"),
      overrides: fixed?.overrides,
    };
    students.push(s);
    return s;
  };

  // The demo family first, so their emails are the plain ones.
  const ss2a = ARMS.find((a) => a.label === "SS2A")!;
  const jss2b = ARMS.find((a) => a.label === "JSS2B")!;
  const chiamaka = newStudent(ss2a, 1, { first: "Chiamaka", last: "Eze", gender: "FEMALE", group: "igbo", profile: "steady", ability: 85, slope: 0.8 });
  newStudent(jss2b, 1, {
    first: "Tobenna", last: "Eze", gender: "MALE", group: "igbo", profile: "improving", ability: 62, slope: 7, familyId: chiamaka.familyId,
  });
  families[chiamaka.familyId].guardianFirst = "Emeka";
  families[chiamaka.familyId].guardianGender = "MALE";

  for (const arm of ARMS) {
    const start = arm.label === "SS2A" || arm.label === "JSS2B" ? 2 : 1;
    for (let seq = start; seq <= 25; seq++) {
      const s = newStudent(arm, seq);
      // Planted: a sudden 41-point jump in Mathematics (SS2A, Third Term).
      if (arm.label === "SS2A" && seq === 8) {
        s.profile = "steady";
        s.overrides = { MTH: [41, 38, 79] };
      }
    }
  }
  return { students, families };
}

// ─── Scores ──────────────────────────────────────────────────────────────────

/** Target total (0–100) for a student in a subject in a term (0, 1, 2). */
function targetTotal(s: StudentDef, code: string, termIdx: number) {
  const forced = s.overrides?.[code];
  if (forced) return forced[termIdx];
  const t = s.ability + subjectOf(code).offset + s.aptitude[code] + s.slope * termIdx + rng.normal(0, 3.5);
  return clamp(Math.round(t), 4, 100);
}

/** Split a target total across the components, roughly in proportion. */
function splitTotal(total: number) {
  const values = COMPONENTS.map((c) =>
    clamp(Math.round(c.maxScore * (total / 100 + rng.normal(0, 0.07))), 0, c.maxScore),
  );
  // Nudge the exam so the sum lands on the target (keeps planted totals exact).
  const exam = COMPONENTS.length - 1;
  const diff = total - values.reduce((a, b) => a + b, 0);
  values[exam] = clamp(values[exam] + diff, 0, COMPONENTS[exam].maxScore);
  return values;
}

// ─── Comments ────────────────────────────────────────────────────────────────

function classTeacherComment(s: StudentDef, average: number, weakest: string, strongest: string) {
  const he = s.gender === "MALE" ? "he" : "she";
  const his = s.gender === "MALE" ? "his" : "her";
  const w = subjectOf(weakest).name;
  const st = subjectOf(strongest).name;
  if (average >= 85) return `${s.first} is an outstanding student who works with focus and maturity. ${his[0].toUpperCase() + his.slice(1)} work in ${st} is excellent. Keep it up!`;
  if (average >= 75) return `${s.first} has done very well this term, especially in ${st}. With a little more attention to ${w}, ${he} can reach the top of the class.`;
  if (average >= 65) return `A good term for ${s.first}. ${his[0].toUpperCase() + his.slice(1)} effort in ${st} shows what ${he} can do; steady revision in ${w} will lift the overall result.`;
  if (average >= 50) return `${s.first} has passed this term but needs to work harder, particularly in ${w}. Regular homework and revision will help.`;
  return `${s.first} needs extra support this term, especially in ${w}. We would like to meet ${his} parents to agree a plan for next term.`;
}

function principalComment(average: number) {
  if (average >= 85) return "Excellent result. Well done.";
  if (average >= 75) return "A very good result. Aim even higher next term.";
  if (average >= 65) return "A good result. Keep working steadily.";
  if (average >= 50) return "Satisfactory. More effort is needed next term.";
  return "Below expectation. The school will work with you and your parents to improve.";
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.SEED_ALLOW !== "true") {
    throw new Error("Refusing to seed in production. Set SEED_ALLOW=true if you really mean it.");
  }
  const password = process.env.SEED_DEMO_PASSWORD;
  if (!password || password.length < 8) {
    throw new Error("Set SEED_DEMO_PASSWORD (at least 8 characters) in .env before seeding.");
  }

  console.log("Resetting database…");
  await reset();
  const passwordHash = await bcrypt.hash(password, 10);

  // School, roles, departments, subjects, classes
  await db.school.create({
    data: {
      id: SCHOOL_ID,
      name: "Greenfield Model College",
      shortName: "GMC",
      motto: "Knowledge · Character · Service",
      address: "Gwarinpa, Abuja, FCT",
      passMark: 50,
      promotionMinAverage: 50,
    },
  });
  const roleKeys: RoleKey[] = ["SUPER_ADMIN", "SCHOOL_ADMIN", "PRINCIPAL", "HOD", "CLASS_TEACHER", "SUBJECT_TEACHER", "STUDENT", "PARENT"];
  const roleNames: Record<RoleKey, string> = {
    SUPER_ADMIN: "Super Admin", SCHOOL_ADMIN: "School Admin", PRINCIPAL: "Principal", HOD: "Head of Department",
    CLASS_TEACHER: "Class Teacher", SUBJECT_TEACHER: "Subject Teacher", STUDENT: "Student", PARENT: "Parent",
  };
  await db.role.createMany({ data: roleKeys.map((key) => ({ id: `role_${key.toLowerCase()}`, key, name: roleNames[key] })) });
  const roleId = (k: RoleKey) => `role_${k.toLowerCase()}`;

  // Staff users
  const users: Prisma.UserCreateManyInput[] = [];
  const userRoles: Prisma.UserRoleCreateManyInput[] = [];
  const addUser = (id: string, email: string, name: string, roles: RoleKey[]) => {
    usedEmails.add(email);
    users.push({ id, schoolId: SCHOOL_ID, email, name, passwordHash });
    for (const r of roles) userRoles.push({ userId: id, roleId: roleId(r) });
  };
  addUser("user_superadmin", "superadmin@greenfield.demo", "NERGY Support", ["SUPER_ADMIN"]);
  addUser("user_admin", "admin@greenfield.demo", "Mrs Funmilayo Adeyemi", ["SCHOOL_ADMIN"]);
  addUser("user_principal", "principal@greenfield.demo", "Dr Aminu Bello", ["PRINCIPAL"]);
  const teacherUserId = (key: string) => `user_t_${key}`;
  const teacherName = (t: TeacherDef) => `${t.title} ${t.first} ${t.last}`;
  for (const t of TEACHERS) {
    const roles: RoleKey[] = ["SUBJECT_TEACHER"];
    if (t.classTeacherOf) roles.push("CLASS_TEACHER");
    if (t.hodOf) roles.push("HOD");
    addUser(teacherUserId(t.key), `${ascii(t.first)}.${ascii(t.last)}@greenfield.demo`, teacherName(t), roles);
  }

  const { students, families } = buildStudents();
  const guardianUserId = (f: Family) => `user_g_${pad(f.id)}`;
  for (const f of families) {
    const email = uniqueEmail(`${ascii(f.guardianFirst)}.${ascii(f.surname)}`, "parent.greenfield.demo");
    addUser(guardianUserId(f), email, `${f.guardianFirst} ${f.surname}`, ["PARENT"]);
  }
  for (const s of students) addUser(`user_s_${s.id}`, s.email, `${s.first} ${s.last}`, ["STUDENT"]);

  await insertMany("users", users, (c) => db.user.createMany({ data: c }));
  await insertMany("user roles", userRoles, (c) => db.userRole.createMany({ data: c }));

  await db.teacher.createMany({
    data: TEACHERS.map((t, i) => ({
      id: `teacher_${t.key}`,
      schoolId: SCHOOL_ID,
      userId: teacherUserId(t.key),
      staffNo: `GMC/STF/${pad(i + 11, 3)}`,
      title: t.title,
      phone: `+234 800 000 ${pad(1100 + i)}`,
    })),
  });

  await db.department.createMany({
    data: DEPARTMENTS.map((d) => ({
      id: `dept_${d.key}`,
      schoolId: SCHOOL_ID,
      name: d.name,
      hodTeacherId: `teacher_${TEACHERS.find((t) => t.hodOf === d.key)!.key}`,
    })),
  });
  await db.subject.createMany({
    data: SUBJECTS.map((s) => ({
      id: `subj_${s.code.toLowerCase()}`,
      schoolId: SCHOOL_ID,
      departmentId: `dept_${s.dept}`,
      name: s.name,
      code: s.code,
      requiredForPromotion: !!s.required,
    })),
  });
  const subjectId = (code: string) => `subj_${code.toLowerCase()}`;

  await db.class.createMany({
    data: CLASSES.map((c) => ({ id: `class_${c.name.toLowerCase()}`, schoolId: SCHOOL_ID, ...c })),
  });
  await db.classArm.createMany({
    data: ARMS.map((a) => ({
      id: a.id,
      classId: `class_${a.className.toLowerCase()}`,
      name: a.arm,
      stream: a.senior ? (a.arm === "A" ? "Science" : "Arts & Commercial") : null,
    })),
  });

  // Grading scheme, session, terms
  await db.gradingScheme.create({
    data: {
      id: "scheme_standard",
      schoolId: SCHOOL_ID,
      name: "Standard 2025/2026",
      isDefault: true,
      components: { create: COMPONENTS.map((c, i) => ({ id: `comp_${c.code.toLowerCase()}`, ...c, order: i + 1 })) },
      bands: { create: BANDS },
    },
  });
  await db.academicSession.create({
    data: { id: "session_2025", schoolId: SCHOOL_ID, name: SESSION.name, startsOn: date(SESSION.startsOn), endsOn: date(SESSION.endsOn), isCurrent: true },
  });
  const termId = (name: TermName) => `term_2025_${name.toLowerCase()}`;
  await db.term.createMany({
    data: TERMS.map((t) => ({
      id: termId(t.name),
      sessionId: "session_2025",
      name: t.name,
      startsOn: date(t.startsOn),
      endsOn: date(t.endsOn),
      resultDeadline: date(t.resultDeadline),
      nextTermBegins: date(t.nextTermBegins),
      nextTermEnds: date(t.nextTermEnds),
      isCurrent: t.name === "THIRD",
      gradingSchemeId: "scheme_standard",
    })),
  });

  // People: students, guardians, enrolments, assignments
  await insertMany("students", students, (c) =>
    db.student.createMany({
      data: c.map((s) => {
        const birthYear = 2025 - (10 + s.arm.level) - (rng.chance(0.3) ? 1 : 0);
        return {
          id: s.id,
          schoolId: SCHOOL_ID,
          userId: `user_s_${s.id}`,
          admissionNo: s.admissionNo,
          firstName: s.first,
          middleName: s.middle,
          lastName: s.last,
          gender: s.gender,
          dateOfBirth: new Date(Date.UTC(birthYear, rng.int(0, 11), rng.int(1, 28))),
          house: rng.pick(HOUSES),
          admittedOn: date(`${2025 - (s.arm.level - 1)}-09-15`),
        };
      }),
    }),
  );
  await insertMany("guardians", families, (c) =>
    db.guardian.createMany({
      data: c.map((f) => {
        const hausa = f.group === "hausa" || f.group === "nupe";
        const title = f.guardianGender === "MALE" ? (hausa && rng.chance(0.4) ? "Alhaji" : rng.chance(0.15) ? "Dr" : "Mr") : hausa && rng.chance(0.4) ? "Hajiya" : rng.chance(0.15) ? "Dr" : "Mrs";
        return {
          id: `guardian_${pad(f.id)}`,
          schoolId: SCHOOL_ID,
          userId: guardianUserId(f),
          title,
          name: `${f.guardianFirst} ${f.surname}`,
          phone: `+234 800 000 ${pad(2000 + f.id)}`,
          email: users.find((u) => u.id === guardianUserId(f))!.email,
          address: `${rng.pick(["Gwarinpa", "Wuse II", "Maitama", "Asokoro", "Garki", "Jabi", "Kubwa", "Lugbe", "Lokogoma", "Utako"])}, Abuja`,
        };
      }),
    }),
  );
  await db.studentGuardian.createMany({
    data: students.map((s) => ({
      studentId: s.id,
      guardianId: `guardian_${pad(s.familyId)}`,
      relationship: families[s.familyId].guardianGender === "MALE" ? "Father" : "Mother",
      isPrimary: true,
    })),
  });
  await db.enrollment.createMany({
    data: students.map((s) => ({ id: `enr_${s.id}`, studentId: s.id, sessionId: "session_2025", classArmId: s.arm.id })),
  });

  const assignments: Prisma.TeacherAssignmentCreateManyInput[] = [];
  for (const arm of ARMS) {
    for (const code of arm.subjects) {
      assignments.push({
        id: `ta_${arm.label.toLowerCase()}_${code.toLowerCase()}`,
        teacherId: `teacher_${teacherFor(arm, code).key}`,
        sessionId: "session_2025",
        classArmId: arm.id,
        subjectId: subjectId(code),
        kind: "SUBJECT_TEACHER",
      });
    }
    const ct = TEACHERS.find((t) => t.classTeacherOf === arm.label)!;
    assignments.push({
      id: `ta_${arm.label.toLowerCase()}_ct`,
      teacherId: `teacher_${ct.key}`,
      sessionId: "session_2025",
      classArmId: arm.id,
      kind: "CLASS_TEACHER",
    });
  }
  await db.teacherAssignment.createMany({ data: assignments });

  // ─── Result sheets, scores, history ──────────────────────────────────────

  const sheets: Prisma.ResultSheetCreateManyInput[] = [];
  const scores: Prisma.ScoreCreateManyInput[] = [];
  const history: Prisma.StatusHistoryCreateManyInput[] = [];
  const audits: Prisma.AuditLogCreateManyInput[] = [];
  const notifications: Prisma.NotificationCreateManyInput[] = [];
  /** totals[studentId][termIdx][code] */
  const totals = new Map<string, Record<string, number>[]>();

  const hodUserFor = (code: string, teacher: TeacherDef) => {
    const hod = TEACHERS.find((t) => t.hodOf === subjectOf(code).dept)!;
    // Nobody reviews their own sheet: the Principal steps in.
    return hod.key === teacher.key ? "user_principal" : teacherUserId(hod.key);
  };
  const actorName = new Map(users.map((u) => [u.id, u.name]));

  /** Third Term status per sheet. Planted and demo-critical sheets are fixed. */
  const FIXED_THIRD: Record<string, { status: SheetStatus; incomplete?: boolean }> = {
    "SS1A:MTH": { status: "DRAFT", incomplete: true },
    "SS1B:MTH": { status: "DRAFT" },
    "SS2A:MTH": { status: "DRAFT" }, // the presentation sheet (see SS2A below); contains the 41-point jump
    "SS2B:MTH": { status: "REVIEWED" },
    "SS3A:MTH": { status: "APPROVED" },
    "SS3B:MTH": { status: "DRAFT", incomplete: true },
    "JSS3B:SST": { status: "SUBMITTED" }, // identical scores
    "SS1A:CHE": { status: "DRAFT" }, // the rejected 105
  };
  // Presentation story: in SS2A every subject is approved except Mrs Okafor's Mathematics,
  // so the demo accounts can take it Teacher -> HOD -> Principal -> Admin -> Parent and end
  // on Chiamaka's Third Term report card. Four students still need their exam score.
  const SS2A_EXAM_GAPS = new Set(["stu_ss2a_20", "stu_ss2a_21", "stu_ss2a_22", "stu_ss2a_23"]);
  const ORDER: SheetStatus[] = ["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "PUBLISHED"];

  for (const [termIdx, term] of TERMS.entries()) {
    const tId = termId(term.name);
    const third = term.name === "THIRD";
    for (const arm of ARMS) {
      for (const code of arm.subjects) {
        const teacher = teacherFor(arm, code);
        const tUser = teacherUserId(teacher.key);
        const sheetId = `sheet_${term.name.toLowerCase()}_${arm.label.toLowerCase()}_${code.toLowerCase()}`;
        const key = `${arm.label}:${code}`;
        const fixed = FIXED_THIRD[key];
        let status: SheetStatus = "PUBLISHED";
        let incomplete = false;
        if (third) {
          if (arm.label === "JSS1A") status = "APPROVED"; // a whole arm ready to publish
          else if (fixed) ({ status, incomplete = false } = fixed);
          else if (arm.label === "SS2A") status = "APPROVED"; // all but SS2A Mathematics
          else {
            status = rng.weighted<SheetStatus>([["DRAFT", 15], ["SUBMITTED", 30], ["REVIEWED", 30], ["APPROVED", 25]]);
            incomplete = status === "DRAFT" && rng.chance(0.5);
          }
        }

        // Timeline for this sheet
        const day = third ? 10 + rng.int(0, 3) : rng.int(1, 4);
        const base = third ? "2026-07" : term.name === "FIRST" ? "2025-12" : "2026-03";
        const d = (offset: number) => `${base}-${pad(Math.min(day + offset, term.name === "SECOND" ? 31 : 30), 2)}`;
        const reviewer = hodUserFor(code, teacher);
        const steps: { to: SheetStatus; actor: string; when: Date; verb: string }[] = [
          { to: "SUBMITTED", actor: tUser, when: at(d(0), rng.int(9, 16), rng.int(0, 59)), verb: "submitted" },
          { to: "REVIEWED", actor: reviewer, when: at(d(2), rng.int(9, 16), rng.int(0, 59)), verb: "reviewed" },
          { to: "APPROVED", actor: "user_principal", when: at(d(third ? 3 : 4), rng.int(9, 16), rng.int(0, 59)), verb: "approved" },
          { to: "PUBLISHED", actor: "user_admin", when: third ? new Date(0) : at(term.name === "FIRST" ? "2025-12-11" : "2026-04-01", 10), verb: "published" },
        ];
        const reached = steps.filter((s) => ORDER.indexOf(s.to) <= ORDER.indexOf(status));
        const sheetLabel = `${arm.label} ${subjectOf(code).name} (${TERM_LABEL[term.name]} ${SESSION.name})`;
        let from: SheetStatus = "DRAFT";
        for (const s of reached) {
          const id = `${sheetId}_${s.to.toLowerCase()}`;
          history.push({ id: `sh_${id}`, resultSheetId: sheetId, fromStatus: from, toStatus: s.to, actorId: s.actor, createdAt: s.when });
          audits.push({
            id: `audit_${id}`,
            schoolId: SCHOOL_ID,
            actorId: s.actor,
            action: "sheet.transition",
            entityType: "ResultSheet",
            entityId: sheetId,
            summary: `${actorName.get(s.actor)} ${s.verb} ${sheetLabel}`,
            before: { status: from },
            after: { status: s.to },
            createdAt: s.when,
          });
          from = s.to;
        }
        sheets.push({
          id: sheetId,
          termId: tId,
          classArmId: arm.id,
          subjectId: subjectId(code),
          status,
          submittedAt: reached.find((s) => s.to === "SUBMITTED")?.when ?? null,
          publishedAt: reached.find((s) => s.to === "PUBLISHED")?.when ?? null,
        });

        // In-app notifications for work waiting on someone (Third Term only).
        if (third && status !== "DRAFT") {
          const last = reached[reached.length - 1];
          const next =
            status === "SUBMITTED" ? [reviewer] : status === "REVIEWED" ? ["user_principal"] : ["user_admin"];
          const what = status === "SUBMITTED" ? "is waiting for your review" : status === "REVIEWED" ? "is waiting for your approval" : "is approved and ready to publish";
          for (const userId of next) {
            notifications.push({
              id: `notif_${sheetId}_${userId}`,
              userId,
              type: `sheet.${status.toLowerCase()}`,
              title: `${arm.label} ${subjectOf(code).name} ${what}`,
              body: `${actorName.get(last.actor)} ${last.verb} it on ${last.when.toUTCString().slice(5, 16)}.`,
              link: `/results/${sheetId}`,
              createdAt: last.when,
            });
          }
        }

        // Scores
        const armStudents = students.filter((s) => s.arm.id === arm.id);
        const identical = third && key === "JSS3B:SST";
        let entered = 0;
        for (const s of armStudents) {
          const target = identical ? 76 : targetTotal(s, code, termIdx);
          const values = identical ? [8, 8, 8, 8, 44] : splitTotal(target);
          let total = 0;
          for (const [ci, comp] of COMPONENTS.entries()) {
            // Incomplete drafts: exam (and sometimes the assignment) not yet entered.
            if (incomplete && comp.code === "EXAM" && rng.chance(0.45)) continue;
            if (third && key === "SS2A:MTH" && comp.code === "EXAM" && SS2A_EXAM_GAPS.has(s.id)) continue;
            if (incomplete && comp.code === "ASSIGN" && rng.chance(0.15)) continue;
            // Planted cases stay exact: no random absences on them.
            const planted = identical || !!s.overrides?.[code];
            const absent = !planted && comp.code !== "EXAM" && rng.chance(s.profile === "atRisk" ? 0.1 : 0.006);
            const value = absent ? null : values[ci];
            total += value ?? 0;
            scores.push({
              id: `score_${sheetId}_${s.id.slice(4)}_${comp.code.toLowerCase()}`,
              resultSheetId: sheetId,
              studentId: s.id,
              componentId: `comp_${comp.code.toLowerCase()}`,
              value,
              isAbsent: absent,
              enteredById: tUser,
              updatedAt: at(third ? "2026-07-08" : term.name === "FIRST" ? "2025-11-28" : "2026-03-20", 14),
            });
            entered++;
          }
          const perTerm = totals.get(s.id) ?? [{}, {}, {}];
          perTerm[termIdx][code] = total;
          totals.set(s.id, perTerm);
        }
        audits.push({
          id: `audit_${sheetId}_import`,
          schoolId: SCHOOL_ID,
          actorId: tUser,
          action: "score.import",
          entityType: "ResultSheet",
          entityId: sheetId,
          summary: `${teacherName(teacher)} entered ${entered} scores for ${sheetLabel} (seeded history)`,
          after: { scoresEntered: entered },
          createdAt: at(third ? "2026-07-08" : term.name === "FIRST" ? "2025-11-28" : "2026-03-20", 14),
        });
      }
    }
  }

  // Planted: a rejected entry of 105 in SS1A Chemistry (exam max 60).
  const chemStudent = students.find((s) => s.arm.label === "SS1A" && s.overrides === undefined)!;
  audits.push({
    id: "audit_planted_105",
    schoolId: SCHOOL_ID,
    actorId: teacherUserId("iorliam"),
    action: "score.rejected",
    entityType: "ResultSheet",
    entityId: "sheet_third_ss1a_che",
    studentId: chemStudent.id,
    summary: `Mr Terver Iorliam tried to enter 105 for Examination (max 60) for ${chemStudent.admissionNo} in SS1A Chemistry; the entry was rejected`,
    after: { component: "EXAM", value: "105", max: "60" },
    createdAt: at("2026-07-15", 10, 42),
  });

  await insertMany("result sheets", sheets, (c) => db.resultSheet.createMany({ data: c }));
  await insertMany("scores", scores, (c) => db.score.createMany({ data: c }), 4000);
  await insertMany("status history", history, (c) => db.statusHistory.createMany({ data: c }));

  // ─── Comments (published terms) ──────────────────────────────────────────

  const comments: Prisma.CommentCreateManyInput[] = [];
  for (const s of students) {
    const ct = TEACHERS.find((t) => t.classTeacherOf === s.arm.label)!;
    for (const [termIdx, term] of TERMS.entries()) {
      if (term.name === "THIRD") continue;
      const t = totals.get(s.id)![termIdx];
      const entries = Object.entries(t);
      const average = entries.reduce((a, [, v]) => a + v, 0) / entries.length;
      const sorted = [...entries].sort((a, b) => a[1] - b[1]);
      const when = at(term.name === "FIRST" ? "2025-12-09" : "2026-03-30", 15);
      comments.push(
        {
          id: `comment_${s.id}_${term.name.toLowerCase()}_ct`,
          studentId: s.id,
          termId: termId(term.name),
          kind: "CLASS_TEACHER",
          body: classTeacherComment(s, average, sorted[0][0], sorted[sorted.length - 1][0]),
          authorId: teacherUserId(ct.key),
          createdAt: when,
        },
        {
          id: `comment_${s.id}_${term.name.toLowerCase()}_p`,
          studentId: s.id,
          termId: termId(term.name),
          kind: "PRINCIPAL",
          body: principalComment(average),
          authorId: "user_principal",
          createdAt: when,
        },
      );
    }
  }
  await insertMany("comments", comments, (c) => db.comment.createMany({ data: c }));

  // ─── Trait ratings (affective + psychomotor, by the class teacher) ────────
  // Every term is rated, except that half of SS2A is still to do in Third Term, so the
  // class-teacher demo account has ratings waiting.

  const traits = (Object.keys(TRAITS) as (keyof typeof TRAITS)[]).flatMap((domain) =>
    TRAITS[domain].map((name, i) => ({ id: `trait_${domain.toLowerCase()}_${i + 1}`, schoolId: SCHOOL_ID, domain, name, order: i + 1 })),
  );
  await db.trait.createMany({ data: traits });
  const LEVELS = ["A", "B", "C", "D", "E"] as const;
  const ratings: Prisma.TraitRatingCreateManyInput[] = [];
  for (const s of students) {
    const ct = TEACHERS.find((t) => t.classTeacherOf === s.arm.label)!;
    // Centre of the A–E scale for this student: strong, steady students sit near B.
    const centre = s.profile === "atRisk" ? 2.6 : s.ability >= 80 ? 0.9 : s.ability >= 65 ? 1.4 : 1.9;
    for (const [termIdx, term] of TERMS.entries()) {
      const seq = Number(s.id.slice(-2));
      if (term.name === "THIRD" && s.arm.label === "SS2A" && seq > 12) continue;
      const drift = s.profile === "declining" || s.profile === "atRisk" ? 0.25 * termIdx : s.profile === "improving" ? -0.2 * termIdx : 0;
      for (const t of traits) {
        const level = clamp(Math.round(centre + drift + rng.normal(0, 0.7)), 0, 4);
        ratings.push({
          id: `rating_${s.id.slice(4)}_${term.name.toLowerCase()}_${t.id.slice(6)}`,
          studentId: s.id,
          termId: termId(term.name),
          traitId: t.id,
          rating: LEVELS[level],
          ratedById: teacherUserId(ct.key),
          updatedAt: at(term.name === "FIRST" ? "2025-12-08" : term.name === "SECOND" ? "2026-03-27" : "2026-07-14", 13),
        });
      }
    }
  }
  await insertMany("trait ratings", ratings, (c) => db.traitRating.createMany({ data: c }), 5000);

  // ─── Attendance (every school day up to DEMO_TODAY) ──────────────────────

  const attendance: Prisma.AttendanceCreateManyInput[] = [];
  for (const term of TERMS) {
    const days = schoolDays(term, DEMO_TODAY);
    for (const s of students) {
      const ct = TEACHERS.find((t) => t.classTeacherOf === s.arm.label)!;
      // At-risk students' attendance also slides through the year.
      const rate = s.profile === "atRisk" ? s.attendanceRate - 0.04 * TERMS.indexOf(term) : s.attendanceRate;
      for (const day of days) {
        const r = rng.next();
        const status: AttendanceStatus =
          r < rate - 0.04 ? "PRESENT" : r < rate ? "LATE" : r < rate + 0.005 ? "EXCUSED" : "ABSENT";
        attendance.push({
          id: `att_${s.id.slice(4)}_${day.toISOString().slice(0, 10)}`,
          studentId: s.id,
          termId: termId(term.name),
          date: day,
          status,
          recordedById: teacherUserId(ct.key),
        });
      }
    }
  }
  await insertMany("attendance", attendance, (c) => db.attendance.createMany({ data: c }), 5000);

  // ─── Notifications for portal users (Second Term publication) ────────────

  for (const s of students) {
    for (const userId of [`user_s_${s.id}`, guardianUserId(families[s.familyId])]) {
      const id = `notif_published_second_${userId}`;
      if (notifications.some((n) => n.id === id)) continue;
      notifications.push({
        id,
        userId,
        type: "result.published",
        title: "Second Term results are now available",
        body: "Second Term 2025/2026 results have been published. You can view them and download the report card.",
        link: "/portal",
        readAt: at("2026-04-02", 18),
        createdAt: at("2026-04-01", 10),
      });
    }
  }
  await insertMany("notifications", notifications, (c) => db.notification.createMany({ data: c }));
  await insertMany("audit log", audits, (c) => db.auditLog.createMany({ data: c }));

  // ─── Anomaly flags (same rules the app runs on submit) ───────────────────
  // Every Third Term sheet that has left draft, plus the draft with the refused 105.
  const toScan = sheets.filter((x) => x.termId === termId("THIRD") && (x.status !== "DRAFT" || x.id === "sheet_third_ss1a_che"));
  let flagged = 0;
  for (const sh of toScan) flagged += (await scanAndStoreFlags(db, sh.id as string)).length;
  console.log(`  anomaly flags: ${flagged} open across ${toScan.length} sheets`);

  // ─── Demo snapshot (fast "Reset demo data" and the nightly reset) ─────────
  const copied = await saveSnapshot(db);
  console.log(`  demo snapshot: ${copied} tables saved`);

  // ─── Summary ─────────────────────────────────────────────────────────────

  const byStatus = sheets
    .filter((s) => s.termId === termId("THIRD"))
    .reduce<Record<string, number>>((acc, s) => ({ ...acc, [s.status as string]: (acc[s.status as string] ?? 0) + 1 }), {});
  const profiles = students.reduce<Record<string, number>>((acc, s) => ({ ...acc, [s.profile]: (acc[s.profile] ?? 0) + 1 }), {});
  console.log(`\nSeeded Greenfield Model College:
  ${students.length} students in ${ARMS.length} arms, ${families.length} parents, ${TEACHERS.length} teachers
  student profiles: ${JSON.stringify(profiles)}
  ${sheets.length} result sheets; Third Term by status: ${JSON.stringify(byStatus)}
  ${scores.length} scores, ${attendance.length} attendance records, ${audits.length} audit rows
  planted: rejected 105 (SS1A Chemistry), identical scores (JSS3B Social Studies), 41-point jump (${students.find((s) => s.overrides)!.first} ${students.find((s) => s.overrides)!.last}, SS2A Mathematics)
  demo accounts: see lib/demo-accounts.ts (password = SEED_DEMO_PASSWORD)`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

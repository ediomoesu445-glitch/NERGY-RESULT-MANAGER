"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { action } from "@/lib/action";
import { askNergy, runPreset } from "@/lib/ai/ask";
import { decideSuggestion, suggestComments, TONES } from "@/lib/ai/comments";
import { studentSummary } from "@/lib/ai/summary";
import { db } from "@/lib/db";
import { reviewFlag, rescanSheet } from "@/lib/services/flags";
import { sheetResource } from "@/lib/services/sheets";
import { reportCardResource } from "@/lib/services/report-cards";
import { enforce } from "@/lib/rate-limit";

// AI and anomaly-flag actions. The wrapper checks the broad permission; the services
// re-check the exact scope (assigned sheet, class-teacher arm, reviewer, lock).

const id = z.string().min(1).max(100);
const TX = { timeout: 60_000 };

const target = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("SUBJECT_TEACHER"), sheetId: id }),
  z.object({ kind: z.enum(["CLASS_TEACHER", "PRINCIPAL"]), termId: id }),
]);

export const suggestCommentsAction = action(
  {
    // Staff only here; suggestComments() checks the teacher may comment on each student.
    permission: "dashboard.view",
    input: z.object({ target, studentIds: z.array(id).min(1).max(60), tone: z.enum(TONES) }),
  },
  async (input, { user }) => {
    await enforce("ai", user.id);
    return suggestComments(user, input);
  },
);

export const decideSuggestionAction = action(
  {
    permission: "dashboard.view",
    input: z.object({ aiOutputId: id, decision: z.enum(["accept", "reject"]), body: z.string().max(600).optional() }),
  },
  async (input, { user }) => {
    const saved = await db.$transaction((tx) => decideSuggestion(tx, user, input), TX);
    return { body: saved?.body ?? null };
  },
);

export const studentSummaryAction = action(
  {
    permission: "students.read",
    input: z.object({ studentId: id, termId: id, refresh: z.boolean().optional() }),
    resource: (i, { user }) => reportCardResource(i.studentId, i.termId, user.schoolId),
  },
  async ({ studentId, termId, refresh: again }, { user }) => {
    await enforce("ai", user.id);
    const s = await studentSummary(user, studentId, termId, { refresh: again });
    return s ? { text: s.text, source: s.source, note: s.note ?? null, createdAt: s.createdAt.toISOString() } : null;
  },
);

export const askAction = action(
  { permission: "ai.ask", input: z.object({ question: z.string().trim().min(3, "Ask a question").max(500) }) },
  async ({ question }, { user }) => {
    await enforce("ai", user.id);
    const a = await askNergy(user, question);
    return { ...a, createdAt: a.createdAt.toISOString() };
  },
);

export const presetAction = action(
  { permission: "ai.ask", input: z.object({ presetId: z.string().max(40) }) },
  async ({ presetId }, { user }) => {
    // No model call, but each preset runs school-wide queries: same limit as typed questions.
    await enforce("ai", user.id);
    const a = await runPreset(user, presetId);
    return { ...a, createdAt: a.createdAt.toISOString() };
  },
);

export const reviewFlagAction = action(
  {
    permission: "results.view",
    input: z.object({ flagId: id, sheetId: id, decision: z.enum(["confirm", "dismiss"]), note: z.string().max(500).nullable().optional() }),
    resource: (i, { user }) => sheetResource(db, i.sheetId, user.schoolId),
  },
  async (input, { user }) => {
    await db.$transaction((tx) => reviewFlag(tx, user, input), TX);
    refresh();
  },
);

export const rescanSheetAction = action(
  { permission: "results.view", input: z.object({ sheetId: id }), resource: (i, { user }) => sheetResource(db, i.sheetId, user.schoolId) },
  async ({ sheetId }, { user }) => {
    const flags = await db.$transaction((tx) => rescanSheet(tx, user, sheetId), TX);
    refresh();
    return { open: flags.length };
  },
);

"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { action } from "@/lib/action";
import { db } from "@/lib/db";
import { saveComment } from "@/lib/services/comments";
import { RATING_VALUES, saveRatings } from "@/lib/services/ratings";
import {
  closeTerm,
  decideCorrection,
  requestCorrection,
  saveScores,
  sheetResource,
  transitionSheet,
} from "@/lib/services/sheets";

// Thin wrappers: permission + validation here, rules and audit in lib/services.
const TX = { timeout: 30_000 };
const id = z.string().min(1).max(100);

export const saveScoresAction = action(
  {
    permission: "scores.enter",
    input: z.object({
      sheetId: id,
      cells: z.array(z.object({ studentId: id, componentId: id, raw: z.string().max(20) })).min(1).max(2000),
    }),
    resource: (i, { user }) => sheetResource(db, i.sheetId, user.schoolId),
  },
  async ({ sheetId, cells }, { user }) => db.$transaction((tx) => saveScores(tx, user, sheetId, cells), TX),
);

const workflowAction = z.enum(["submit", "review", "approve", "publish", "return"]);

export const transitionAction = action(
  {
    // The specific permission (submit/review/approve/publish) is checked by the service
    // for the sheet's current status; here the caller must at least be able to see it.
    permission: "results.view",
    input: z.object({ sheetId: id, action: workflowAction, note: z.string().max(500).nullable().optional() }),
    resource: (i, { user }) => sheetResource(db, i.sheetId, user.schoolId),
  },
  async (input, { user }) => {
    const res = await db.$transaction((tx) => transitionSheet(tx, user, input), TX);
    refresh();
    return res;
  },
);

/** Approve or publish several sheets at once (e.g. a whole arm). Each sheet is checked individually. */
export const bulkTransitionAction = action(
  {
    permission: "results.view", // no resource: passes for school leadership only
    input: z.object({ sheetIds: z.array(id).min(1).max(200), action: z.enum(["approve", "publish"]) }),
  },
  async ({ sheetIds, action: act }, { user }) => {
    const done = await db.$transaction(
      async (tx) => {
        let n = 0;
        for (const sheetId of sheetIds) {
          await transitionSheet(tx, user, { sheetId, action: act });
          n++;
        }
        return n;
      },
      { timeout: 120_000 },
    );
    refresh();
    return { done };
  },
);

export const closeTermAction = action(
  { permission: "results.lock", input: z.object({ termId: id }) },
  async ({ termId }, { user }) => {
    const res = await db.$transaction((tx) => closeTerm(tx, user, termId), { timeout: 120_000 });
    refresh();
    return res;
  },
);

export const requestCorrectionAction = action(
  {
    permission: "corrections.request",
    input: z.object({
      sheetId: id,
      studentId: id,
      componentId: id,
      raw: z.string().trim().min(1, "Enter the corrected score").max(20),
      reason: z.string().trim().min(10, "Explain the correction in a sentence (at least 10 characters)").max(500),
    }),
    resource: (i, { user }) => sheetResource(db, i.sheetId, user.schoolId),
  },
  async (input, { user }) => {
    await db.$transaction((tx) => requestCorrection(tx, user, input), TX);
    refresh();
  },
);

export const decideCorrectionAction = action(
  {
    permission: "corrections.decide",
    input: z.object({ requestId: id, approve: z.boolean(), note: z.string().max(500).nullable().optional() }),
  },
  async (input, { user }) => {
    await db.$transaction((tx) => decideCorrection(tx, user, input), TX);
    refresh();
  },
);

const commentTarget = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("SUBJECT_TEACHER"), sheetId: id }),
  z.object({ kind: z.enum(["CLASS_TEACHER", "PRINCIPAL"]), termId: id }),
]);

/** Save a report-card comment typed by hand. The service checks who may write it and the lock. */
export const saveCommentAction = action(
  { permission: "dashboard.view", input: z.object({ target: commentTarget, studentId: id, body: z.string().max(600) }) },
  async (input, { user }) => {
    await db.$transaction((tx) => saveComment(tx, user, input), TX);
  },
);

/** Save one student's trait ratings. The service checks the class teacher and the lock. */
export const saveRatingsAction = action(
  {
    permission: "dashboard.view",
    input: z.object({
      termId: id,
      studentId: id,
      ratings: z.array(z.object({ traitId: id, rating: z.enum(RATING_VALUES).nullable() })).min(1).max(40),
    }),
  },
  async (input, { user }) => db.$transaction((tx) => saveRatings(tx, user, input), TX),
);

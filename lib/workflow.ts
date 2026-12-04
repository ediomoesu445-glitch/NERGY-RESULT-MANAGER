// Result approval workflow (spec §13, §14; decisions E1, E2). Pure rules: the
// service in lib/services/sheets.ts applies them inside a transaction.
//
//   DRAFT → SUBMITTED (subject teacher) → REVIEWED (HOD; Principal if no HOD or the
//   HOD teaches the sheet) → APPROVED (Principal) → PUBLISHED (Admin) → LOCKED (Admin,
//   by closing the term). Reviewers may return a sheet to DRAFT with a note.
//   Scores change only in DRAFT; PUBLISHED changes only via an approved correction;
//   LOCKED never changes. There is no unpublish.

import type { SheetStatus } from "@/generated/prisma/enums";
import type { Permission } from "./permissions";

export type WorkflowAction = "submit" | "review" | "approve" | "publish" | "return";

export const STATUS_ORDER: SheetStatus[] = ["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "PUBLISHED", "LOCKED"];

export const STATUS_LABELS: Record<SheetStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  REVIEWED: "Reviewed",
  APPROVED: "Approved",
  PUBLISHED: "Published",
  LOCKED: "Locked",
};

const FORWARD: Record<Exclude<WorkflowAction, "return">, { from: SheetStatus; to: SheetStatus; permission: Permission; verb: string }> = {
  submit: { from: "DRAFT", to: "SUBMITTED", permission: "results.submit", verb: "submitted" },
  review: { from: "SUBMITTED", to: "REVIEWED", permission: "results.review", verb: "reviewed" },
  approve: { from: "REVIEWED", to: "APPROVED", permission: "results.approve", verb: "approved" },
  publish: { from: "APPROVED", to: "PUBLISHED", permission: "results.publish", verb: "published" },
};

/** Who may send a sheet back to DRAFT depends on where it is: the person whose step it is. */
const RETURN_PERMISSION: Partial<Record<SheetStatus, Permission>> = {
  SUBMITTED: "results.review",
  REVIEWED: "results.approve",
  APPROVED: "results.publish",
};

export function transitionTarget(action: WorkflowAction, from: SheetStatus): SheetStatus | null {
  if (action === "return") return RETURN_PERMISSION[from] ? "DRAFT" : null;
  return FORWARD[action].from === from ? FORWARD[action].to : null;
}

export function permissionFor(action: WorkflowAction, from: SheetStatus): Permission | null {
  if (action === "return") return RETURN_PERMISSION[from] ?? null;
  return FORWARD[action].permission;
}

export const verbFor = (action: WorkflowAction) => (action === "return" ? "returned" : FORWARD[action].verb);

export const MIN_NOTE = 5;

/**
 * Business rules for a transition, beyond role permission. Returns a user-facing
 * reason it isn't allowed, or null when it is.
 */
export function checkTransition(input: {
  action: WorkflowAction;
  status: SheetStatus;
  note?: string | null;
  /** Every student has every component filled in or marked absent. */
  complete: boolean;
  /** The actor is the sheet's subject teacher. */
  actorTeachesSheet: boolean;
  /** Anomaly flags still OPEN on the sheet (decision G6: reviewers settle each one). */
  openFlags?: number;
}): string | null {
  const to = transitionTarget(input.action, input.status);
  if (!to) {
    if (input.status === "LOCKED") return "This sheet is locked. Locked results can't change.";
    if (input.status === "PUBLISHED") return "This sheet is published. Use a correction request to change a score.";
    return `A ${STATUS_LABELS[input.status].toLowerCase()} sheet can't be ${verbFor(input.action)}.`;
  }
  if (input.action === "return" && (input.note ?? "").trim().length < MIN_NOTE) {
    return "Add a note explaining what needs fixing before returning the sheet.";
  }
  if (input.action === "submit" && !input.complete) {
    return "Some students still have missing scores. Fill them in or mark them absent (ABS) before submitting.";
  }
  if (input.action !== "submit" && input.actorTeachesSheet) {
    return "You can't review or approve a sheet you teach. Someone else needs to check it.";
  }
  if (input.action === "review" && (input.openFlags ?? 0) > 0) {
    const n = input.openFlags!;
    return `${n} flag${n === 1 ? " needs" : "s need"} review first. Confirm or dismiss ${n === 1 ? "it" : "each one"} in the Flags tab.`;
  }
  return null;
}

/** Scores can be typed in only while the sheet is a draft. */
export const scoresEditable = (status: SheetStatus) => status === "DRAFT";

/** Corrections apply to published results only. Locked results are final (E2). */
export const correctable = (status: SheetStatus) => status === "PUBLISHED";

/** Visible to students and parents. */
export const isReleased = (status: SheetStatus) => status === "PUBLISHED" || status === "LOCKED";

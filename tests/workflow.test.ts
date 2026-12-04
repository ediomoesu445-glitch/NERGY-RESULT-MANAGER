import { describe, expect, it } from "vitest";
import type { SheetStatus } from "@/generated/prisma/enums";
import {
  checkTransition,
  correctable,
  permissionFor,
  scoresEditable,
  STATUS_ORDER,
  transitionTarget,
  type WorkflowAction,
} from "@/lib/workflow";

const ok = { complete: true, actorTeachesSheet: false, note: null };
const ACTIONS: WorkflowAction[] = ["submit", "review", "approve", "publish", "return"];

describe("transitionTarget", () => {
  it("allows exactly the forward chain", () => {
    expect(transitionTarget("submit", "DRAFT")).toBe("SUBMITTED");
    expect(transitionTarget("review", "SUBMITTED")).toBe("REVIEWED");
    expect(transitionTarget("approve", "REVIEWED")).toBe("APPROVED");
    expect(transitionTarget("publish", "APPROVED")).toBe("PUBLISHED");
  });

  it("rejects every illegal forward move (skipping or repeating a step)", () => {
    const legal = new Set(["submit:DRAFT", "review:SUBMITTED", "approve:REVIEWED", "publish:APPROVED"]);
    for (const action of ACTIONS.filter((a) => a !== "return")) {
      for (const from of STATUS_ORDER) {
        if (!legal.has(`${action}:${from}`)) expect(transitionTarget(action, from), `${action} from ${from}`).toBeNull();
      }
    }
  });

  it("returns to DRAFT only from SUBMITTED, REVIEWED or APPROVED: never unpublishes", () => {
    expect(transitionTarget("return", "SUBMITTED")).toBe("DRAFT");
    expect(transitionTarget("return", "APPROVED")).toBe("DRAFT");
    for (const from of ["DRAFT", "PUBLISHED", "LOCKED"] as SheetStatus[]) {
      expect(transitionTarget("return", from)).toBeNull();
    }
  });

  it("never moves a LOCKED or PUBLISHED sheet anywhere", () => {
    for (const action of ACTIONS) {
      expect(transitionTarget(action, "LOCKED")).toBeNull();
      expect(transitionTarget(action, "PUBLISHED")).toBeNull();
    }
  });
});

describe("permissionFor", () => {
  it("maps each step to the role whose step it is", () => {
    expect(permissionFor("submit", "DRAFT")).toBe("results.submit");
    expect(permissionFor("review", "SUBMITTED")).toBe("results.review");
    expect(permissionFor("approve", "REVIEWED")).toBe("results.approve");
    expect(permissionFor("publish", "APPROVED")).toBe("results.publish");
    expect(permissionFor("return", "SUBMITTED")).toBe("results.review");
    expect(permissionFor("return", "REVIEWED")).toBe("results.approve");
    expect(permissionFor("return", "APPROVED")).toBe("results.publish");
    expect(permissionFor("return", "PUBLISHED")).toBeNull();
  });
});

describe("checkTransition", () => {
  it("passes a valid move", () => {
    expect(checkTransition({ action: "approve", status: "REVIEWED", ...ok })).toBeNull();
  });

  it("explains why a locked or published sheet can't move", () => {
    expect(checkTransition({ action: "submit", status: "LOCKED", ...ok })).toMatch(/locked/);
    expect(checkTransition({ action: "return", status: "PUBLISHED", ...ok, note: "please fix" })).toMatch(/correction request/);
  });

  it("requires a note to return a sheet", () => {
    expect(checkTransition({ action: "return", status: "SUBMITTED", ...ok })).toMatch(/note/);
    expect(checkTransition({ action: "return", status: "SUBMITTED", ...ok, note: "   ok  " })).toMatch(/note/);
    expect(checkTransition({ action: "return", status: "SUBMITTED", ...ok, note: "CA2 for row 4 looks wrong" })).toBeNull();
  });

  it("blocks submitting a sheet with missing scores", () => {
    expect(checkTransition({ action: "submit", status: "DRAFT", ...ok, complete: false })).toMatch(/missing scores/);
  });

  it("blocks reviewing or approving your own sheet", () => {
    expect(checkTransition({ action: "review", status: "SUBMITTED", ...ok, actorTeachesSheet: true })).toMatch(/you teach/);
    expect(checkTransition({ action: "submit", status: "DRAFT", ...ok, actorTeachesSheet: true })).toBeNull();
  });
});

describe("anomaly flags (G6)", () => {
  it("blocks marking a sheet reviewed while flags are open", () => {
    expect(checkTransition({ action: "review", status: "SUBMITTED", ...ok, openFlags: 2 })).toMatch(/2 flags need review first/);
    expect(checkTransition({ action: "review", status: "SUBMITTED", ...ok, openFlags: 1 })).toMatch(/1 flag needs review/);
  });

  it("doesn't block submitting, returning or approving", () => {
    expect(checkTransition({ action: "submit", status: "DRAFT", ...ok, openFlags: 3 })).toBeNull();
    expect(checkTransition({ action: "return", status: "SUBMITTED", ...ok, note: "please check row 8", openFlags: 3 })).toBeNull();
    expect(checkTransition({ action: "approve", status: "REVIEWED", ...ok, openFlags: 3 })).toBeNull();
  });
});

describe("lock rules", () => {
  it("lets scores change only in DRAFT", () => {
    expect(STATUS_ORDER.filter(scoresEditable)).toEqual(["DRAFT"]);
  });

  it("allows corrections on PUBLISHED only: LOCKED is final", () => {
    expect(STATUS_ORDER.filter(correctable)).toEqual(["PUBLISHED"]);
  });
});

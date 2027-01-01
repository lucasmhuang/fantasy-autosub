import { describe, expect, it } from "vitest";
import { type RoutingInput, routeRequest, writeGateFor } from "./routing";

function routing(overrides: Partial<RoutingInput> = {}): RoutingInput {
  return {
    teamId: 5,
    period: { isPlayoffs: false, hasOpponent: true },
    allowlist: [1, 5],
    mode: "auto",
    ...overrides,
  };
}

describe("routeRequest", () => {
  it("queues an allowlisted direct swap in auto mode", () => {
    expect(routeRequest(routing())).toEqual({ status: "queued", reviewReason: null });
  });

  it("waits for approval in approval-required mode", () => {
    expect(routeRequest(routing({ mode: "approval_required" }))).toEqual({
      status: "awaiting_approval",
      reviewReason: null,
    });
  });

  it("sends every request to the commissioner while automation is off", () => {
    expect(routeRequest(routing({ allowlist: [] }))).toEqual({
      status: "needs_review",
      reviewReason: "automation_off",
    });
  });

  it("sends a team outside the allowlist to the commissioner", () => {
    expect(routeRequest(routing({ allowlist: [1] }))).toEqual({
      status: "needs_review",
      reviewReason: "not_allowlisted",
    });
  });

  it("sends a playoff week or a bye to the commissioner before the gates", () => {
    expect(
      routeRequest(routing({ period: { isPlayoffs: true, hasOpponent: true } }))
    ).toMatchObject({
      reviewReason: "playoffs",
    });
    expect(
      routeRequest(routing({ period: { isPlayoffs: false, hasOpponent: false } }))
    ).toMatchObject({
      reviewReason: "playoffs",
    });
    expect(
      routeRequest(routing({ period: { isPlayoffs: true, hasOpponent: true }, allowlist: [] }))
    ).toEqual({ status: "needs_review", reviewReason: "playoffs" });
  });
});

describe("writeGateFor", () => {
  it("is open for an allowlisted team, and names why it's shut otherwise", () => {
    expect(writeGateFor([1, 2], 1)).toBe("open");
    expect(writeGateFor([], 1)).toBe("automation_off");
    expect(writeGateFor([2], 1)).toBe("not_allowlisted");
  });
});

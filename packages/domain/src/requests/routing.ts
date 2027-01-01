import type { ReviewReason, SubRequestStatus, WriteGate } from "./lifecycle";

export const leagueExecutionModes = ["approval_required", "auto"] as const;
export type LeagueExecutionMode = (typeof leagueExecutionModes)[number];

export type RoutingInput = {
  teamId: number;
  period: { isPlayoffs: boolean; hasOpponent: boolean };
  allowlist: readonly number[];
  mode: LeagueExecutionMode;
};

// The reasons a filing can send a request to the commissioner; the worker adds the others.
export type FilingReviewReason = Extract<
  ReviewReason,
  "playoffs" | "automation_off" | "not_allowlisted"
>;

export type RoutedRequest = {
  status: Extract<SubRequestStatus, "queued" | "awaiting_approval" | "needs_review">;
  reviewReason: FilingReviewReason | null;
};

// Where a valid request goes. What can't be automated goes to the commissioner first: a playoff
// week or a bye. Then the two gates, in the same order everywhere: the allowlist (empty means
// automation is off), then the execution mode.
export function routeRequest(input: RoutingInput): RoutedRequest {
  if (input.period.isPlayoffs || !input.period.hasOpponent) {
    return { status: "needs_review", reviewReason: "playoffs" };
  }
  const gate = writeGateFor(input.allowlist, input.teamId);
  if (gate !== "open") return { status: "needs_review", reviewReason: gate };
  return input.mode === "approval_required"
    ? { status: "awaiting_approval", reviewReason: null }
    : { status: "queued", reviewReason: null };
}

// Gate 2 (behaviors, "Write-gate precedence"): an empty allowlist means automation is off.
export function writeGateFor(allowlist: readonly number[], teamId: number): WriteGate {
  if (allowlist.length === 0) return "automation_off";
  return allowlist.includes(teamId) ? "open" : "not_allowlisted";
}

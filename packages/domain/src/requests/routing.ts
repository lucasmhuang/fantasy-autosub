import type { DesignationStatus } from "./eligibility";
import type { ReviewReason, SubRequestKind, SubRequestStatus, WriteGate } from "./lifecycle";

export const leagueExecutionModes = ["approval_required", "auto"] as const;
export type LeagueExecutionMode = (typeof leagueExecutionModes)[number];

export type RoutingInput = {
  kind: SubRequestKind;
  teamId: number;
  injuredDesignation: DesignationStatus;
  period: { isPlayoffs: boolean; hasOpponent: boolean };
  allowlist: readonly number[];
  mode: LeagueExecutionMode;
};

// The reasons a filing can send a request to the commissioner; the worker adds the others.
export type FilingReviewReason = Extract<
  ReviewReason,
  "playoffs" | "suspension" | "automation_off" | "not_allowlisted"
>;

export type RoutedRequest = {
  status: Extract<SubRequestStatus, "queued" | "awaiting_approval" | "needs_review">;
  reviewReason: FilingReviewReason | null;
};

// Where a valid request goes. What can't be automated goes to the commissioner first: a playoff
// week or a bye, then a suspension (`optionHoldFor`). Then the two gates, in the same order
// everywhere: the allowlist (empty means automation is off), then the execution mode. The proving
// request skips only the suspension's hold (it may name any starter): a week without an opponent
// has no side to take its test adjustment.
export function routeRequest(input: RoutingInput): RoutedRequest {
  const held = heldForTheCommissioner(input);
  if (held !== null) return { status: "needs_review", reviewReason: held };
  const gate = writeGateFor(input.allowlist, input.teamId);
  if (gate !== "open") return { status: "needs_review", reviewReason: gate };
  return input.mode === "approval_required"
    ? { status: "awaiting_approval", reviewReason: null }
    : { status: "queued", reviewReason: null };
}

function heldForTheCommissioner(input: RoutingInput): "playoffs" | "suspension" | null {
  if (input.period.isPlayoffs || !input.period.hasOpponent) return "playoffs";
  return input.kind === "proving" ? null : optionHoldFor(input.injuredDesignation);
}

// What a replacement option leaves to the commissioner, as Confirm routes it and the board shows
// it: a suspension, their call. However many other starters move, the swap is automated alike.
export function optionHoldFor(injuredDesignation: DesignationStatus): "suspension" | null {
  return injuredDesignation === "SUSPENSION" ? "suspension" : null;
}

// Gate 2 (behaviors, "Write-gate precedence"): an empty allowlist means automation is off.
export function writeGateFor(allowlist: readonly number[], teamId: number): WriteGate {
  if (allowlist.length === 0) return "automation_off";
  return allowlist.includes(teamId) ? "open" : "not_allowlisted";
}

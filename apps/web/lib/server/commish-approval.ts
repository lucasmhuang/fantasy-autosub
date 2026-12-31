import { loadServerEnv } from "@injurysub/config";
import type { RequestDetail, RequestPatch, SubRequestRecord } from "@injurysub/db";
import {
  amountInReasonEntry,
  type EarlierSwap,
  findRequestEntry,
  PROVING_TOKEN_TENTHS,
  swapAdjustment,
} from "@injurysub/domain";
import type { MatchupSide, TeamWeekRead } from "@injurysub/espn";
import { z } from "zod";
import type { Change, CommissionerActionResult } from "./commish-actions";

const HOUR_MS = 3_600_000;
const WHOLE_TENTHS = /^-?\d+$/;
// The executor's hold keeps the amount it computed on its event.
const heldSchema = z.object({ computedTenths: z.number().int() });

type Approver = { form: FormData; now: Date; actorTeamId: number | null };

// The amount an approval approves: the adjustment if the lineup edit took effect on ESPN's day
// now, since an approvable request's lineup is still to do. Null when it can't be worked out, or
// when ESPN already holds this request's, which the executor won't add to. A
// proving request's is its test adjustment, written and then reverted (S9).
export function amountToApprove(
  read: TeamWeekRead,
  request: SubRequestRecord,
  earlier: readonly EarlierSwap[]
): number | null {
  if (request.kind === "proving") return PROVING_TOKEN_TENTHS;
  if (amountOnEspn(read, request) !== null) return null;
  const effectiveDay = read.week.todayScoringPeriodId;
  const computed = swapAdjustment({ read, request, effectiveDay, earlier });
  return computed.ok ? computed.totalTenths : null;
}

// The request's team's side of its matchup as ESPN has it now; null once ESPN's week has moved
// past the request's matchup.
export function requestSideNow(read: TeamWeekRead, request: SubRequestRecord): MatchupSide | null {
  if (read.week.matchupPeriodId !== request.matchupPeriodId) return null;
  const sides = [read.matchup?.home, read.matchup?.away];
  return sides.find((each) => each?.teamId === request.teamId) ?? null;
}

// The amount ESPN's side already holds for this request, by the entry its note names it in.
export function amountOnEspn(read: TeamWeekRead, request: SubRequestRecord): number | null {
  const side = requestSideNow(read, request);
  const entry = findRequestEntry(side?.adjustmentReason ?? "", request);
  return entry === null ? null : amountInReasonEntry(entry);
}

// The amount the executor held for re-approval, from the request's latest hold.
export function heldAmountOf(events: RequestDetail["events"]): number | null {
  const hold = events.findLast((event) => event.eventType === "sent_to_review");
  const held = heldSchema.safeParse(hold?.payload);
  return held.success ? held.data.computedTenths : null;
}

// Q6, Q18: approves the amount computed at this moment, which must be the one the page showed.
export function approval(
  approver: Approver,
  request: SubRequestRecord,
  read: TeamWeekRead,
  earlier: readonly EarlierSwap[]
): Change | CommissionerActionResult {
  const shown = approver.form.get("shownTenths");
  if (typeof shown !== "string" || !WHOLE_TENTHS.test(shown)) return { status: "invalid_form" };
  const computedTenths = amountToApprove(read, request, earlier);
  if (computedTenths === null) return { status: "not_allowed" };
  if (Number(shown) !== computedTenths) return { status: "amount_changed" };
  // A refused lineup was read back untouched before it reached review, so it's in line again as
  // one never sent: the manager can still withdraw it.
  const patch = request.lineupState === "failed" ? { lineupState: "pending" as const } : {};
  return approvalChange("approved", approver, request, computedTenths, patch);
}

// Q6: approves the amount the executor held, which the page's version pins.
export function reapproval(
  approver: Approver,
  request: SubRequestRecord,
  events: RequestDetail["events"]
): Change | CommissionerActionResult {
  const computedTenths = heldAmountOf(events);
  if (computedTenths === null) return { status: "not_allowed" };
  const patch = { adjustmentState: "pending" as const };
  return approvalChange("reapproved", approver, request, computedTenths, patch);
}

// The wait for execution starts again at the approval (AC2-1). The event keeps the lineup's state
// and effective day as they stood, which tell a re-approval of an amount computed after the
// lineup's readback from a first approval's projection (AC4-2).
function approvalChange(
  eventType: "approved" | "reapproved",
  approver: Approver,
  request: SubRequestRecord,
  computedTenths: number,
  patch: RequestPatch
): Change {
  const waitMs = loadServerEnv().REQUEST_EXPIRY_HOURS * HOUR_MS;
  const expiresAt = new Date(approver.now.getTime() + waitMs);
  return {
    patch: { ...patch, approvedComputedTenths: computedTenths, expiresAt },
    eventType,
    payload: {
      computedTenths,
      overrideTenths: request.overrideAdjustmentTenths,
      expiresAt: expiresAt.toISOString(),
      selfApproval: approver.actorTeamId === request.teamId,
      lineupState: request.lineupState,
      effectiveDay: request.effectiveDay,
    },
    snapshot: null,
    done: eventType,
  };
}

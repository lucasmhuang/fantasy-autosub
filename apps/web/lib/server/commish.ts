import {
  type AlertEmailState,
  type DatabaseExecutor,
  describeFailure,
  type EarlierSwapRecord,
  findLaterSwapCounting,
  findRequestAlertEmailState,
  findTeamManagerName,
  findUserDisplayName,
  getEspnAccess,
  getRequestDetail,
  isDatabaseQueryError,
  listEarlierSwaps,
  listTeamNames,
  NEEDS_THE_COMMISSIONER,
  type RequestDetail,
  readLeagueSettings,
  type SubRequestRecord,
} from "@injurysub/db";
import {
  ADJUSTMENT_REASON_MAX_LENGTH,
  adjustmentMayBeOnEspn,
  adjustmentReasonEntry,
  allowedActions,
  buildManualInstructions,
  confirmedPlanOf,
  espnBlockFor,
  hasMatchupEnded,
  isSameEdit,
  type LineupKnown,
  type LineupMove,
  lineupKnownOf,
  planLineupEdit,
  type RequestActionType,
  type RequestSnapshotPhase,
  requestAmountTenths,
  type SubRequestStatus,
  type SwapAdjustment,
  swapAdjustment,
  toTenths,
  type UnknownEarlierSwap,
  type WriteGate,
  withoutRequestEntry,
  writeGateFor,
} from "@injurysub/domain";
import type { MatchupSide, TeamWeekRead } from "@injurysub/espn";
import { z } from "zod";
import { type EspnUnavailable, readTeamWeek } from "./board";
import type { CommissionerAction } from "./commish-actions";
import { amountOnEspn, amountToApprove, heldAmountOf, requestSideNow } from "./commish-approval";
import { getWebDatabaseConnection } from "./db";
import { getWebLogger } from "./logger";
import { type ReviewFacts, reviewFactsOf } from "./queue";
import { requestMoves } from "./request-moves";
import {
  type BreakdownLine,
  breakdownOf,
  namedLines,
  namedMoves,
  REQUEST_ID,
} from "./request-view";
import type { Attestation } from "./requests";

export type ManualSteps =
  | { status: "not_needed" }
  // When ESPN was read, or the read failed (FM-DETAIL-1); past its matchup, the commissioner's
  // override, which they add to what ESPN already holds (FM-DETAIL-3); null until they set one.
  | { status: "unavailable"; reason: "espn_unreachable"; readAt: Date }
  | {
      status: "unavailable";
      reason: "week_moved_on";
      readAt: Date;
      deltaTenths: number | null;
      mayBeOnEspn: boolean;
    }
  | {
      status: "ready";
      readAt: Date;
      // ESPN's day its lineup change took effect, or would now, which its amount is for.
      effectiveDay: number;
      lineupMoves: NamedMove[];
      // The swap no longer fits ESPN's lineup: where the starter is now (FM-DETAIL-2).
      lineupNoLongerFits: { starterSlot: string } | null;
      // When the lineup was read back done on ESPN (FS-DETAIL-8).
      lineupDoneAt: Date | null;
      // The edit confirmed, when it differs from the one the lineup now gives (Dec-D29b).
      confirmedMoves: NamedMove[] | null;
      // The earlier swap that leaves this one's amount unknown: none is offered until that one
      // settles or the commissioner sets an override.
      heldForEarlier: UnknownEarlierSwap | null;
      // The side's adjustment on ESPN now.
      sideTenths: number;
      // The amount ESPN's note already gives this request, so there's nothing to enter unless an
      // override changes it; and whether InjurySub sent one the note doesn't name.
      onEspnTenths: number | null;
      mayBeOnEspn: boolean;
      // Where ESPN's Scoreboard shows it: the matchup period's number and the team's name now.
      adjustment: {
        matchupPeriodId: number;
        teamName: string;
        currentTenths: number;
        // This request's own amount; enterTenths is the side's new total with it.
        deltaTenths: number;
        enterTenths: number;
        reason: string | null;
        reasonTooLong: boolean;
      } | null;
    };

type NamedMove = { playerId: number; name: string; fromSlot: string; toSlot: string };

export type RequestDetailView =
  | { status: "not_found" | "unavailable" | "proving" }
  | {
      status: "found";
      request: SubRequestRecord;
      blocked: "credentials_rejected" | "unreachable" | "not_connected" | null;
      // What InjurySub knows of ESPN's lineup for it.
      lineup: LineupKnown;
      // When ESPN's access began holding it up.
      blockedSince: Date | null;
      // What its review reason's sentence names (shared with the queue's row).
      facts: ReviewFacts | null;
      // What the commissioner may do with it now.
      actions: CommissionerAction[];
      // The approval on offer, with the amount it would approve; null when none is.
      approval: ApprovalOffer | null;
      breakdown: BreakdownLine[];
      events: { eventType: string; actorType: string; createdAt: Date; payload: unknown }[];
      snapshots: { phase: RequestSnapshotPhase; espnDay: number; takenAt: Date }[];
      // The lineup change it makes, the replacement last; null when none was recorded.
      moves: NamedMove[] | null;
      instructions: ManualSteps;
      adjustment: AdjustmentFigures;
      filing: OnBehalfFiling | null;
      // The team's name as ESPN shows it, and the manager's: whoever asked, or for a filing on a
      // team's behalf, whoever holds the team now (the request records the commissioner).
      names: { team: string | null; manager: string | null };
      // Whether the commissioner's email about it went out, while it waits on them (FS-DETAIL-18).
      alertEmail: AlertEmailState;
      // What an approval would send now (FS-DETAIL-4); null with no approval on offer.
      sends: ApprovalSends | null;
      // A done request's side on ESPN now and the value that takes its amount back off
      // (FS-DETAIL-15), and whether ESPN's note names the request; null when not done, or when ESPN
      // can't show the matchup.
      reversal: Reversal | null;
      // The later swap whose adjustment counts this one's, to take back before it.
      reverseFirst: Pick<SubRequestRecord, "requestId" | "injuredName" | "replacementName"> | null;
    };

export type Reversal = {
  currentTenths: number;
  enterTenths: number;
  appliedTenths: number;
  inNote: boolean;
};

export type ApprovalSends = {
  moves: { playerId: number; name: string; fromSlot: string; toSlot: string }[];
  amountTenths: number;
  // The side's total on ESPN now, and once the amount is posted.
  sideBeforeTenths: number;
  sideAfterTenths: number;
};

export type ApprovalOffer = {
  action: "approve" | "reapprove";
  computedTenths: number;
  overrideTenths: number | null;
};

// Q8: the computed amount, any override beside it, and the amount applied once it's done.
export type AdjustmentFigures = {
  computedTenths: number | null;
  // While it waits, from ESPN's week now: the first day the computed amount counts the replacement
  // as starting, the days he could have, and the amount if ESPN's lineup is never changed.
  effectiveDay: number | null;
  days: number[] | null;
  adjustmentOnlyTenths: number | null;
  // What ESPN's note already gives this request, which settling it records.
  onEspnTenths: number | null;
  overrideTenths: number | null;
  appliedTenths: number | null;
};

// Q16, H2: what the commissioner attested for a request filed on a team's behalf, with ESPN's
// designation at filing beside the one attested.
export type OnBehalfFiling = {
  statedMoment: Date;
  filedAt: Date;
  designation: string;
  designationAtFiling: string | null;
  replacementGame: Attestation["replacementGame"] | null;
  enteredTenths: number | null;
  note: string | null;
  attestedFields: string[];
};

const completionSchema = z.object({ computedTenths: z.number().int().nullable() });
const filedSchema = z.object({
  attestation: z.object({
    replacementGame: z.enum(["not_started", "ended", "in_progress"]),
    enteredTenths: z.number().int().nullable(),
    note: z.string().nullable(),
  }),
});

// One request's whole record (H2), why it needs the commissioner, and what's left to do by hand
// on ESPN (Q4, Q5).
export async function loadRequestDetail(input: { requestId: string }): Promise<RequestDetailView> {
  if (!REQUEST_ID.test(input.requestId)) return { status: "not_found" };
  const stored = await readStored(input.requestId);
  if (stored === "unavailable" || stored === "not_found") return { status: stored };
  const { detail, access, allowlist, names, alertEmail, earlier, reverseFirst } = stored;
  // A test run on team 1 has its own page (S20).
  if (detail.request.kind === "proving") return { status: "proving" };
  const { request, snapshots, events } = detail;
  // Read live, once, for what's left by hand, what can be approved, and what undoes a done one.
  const read =
    NEEDS_THE_COMMISSIONER.includes(request.status) || REVERSIBLE.includes(request.status)
      ? await readTeamWeek(request.teamId)
      : null;
  const week = read === null || "status" in read ? null : read;
  const gate = writeGateFor(allowlist, request.teamId);
  const allowed = allowedNow(request, gate, week);
  const approval = approvalOffer(allowed, request, events, week, earlier);
  const amount =
    week !== null && NEEDS_THE_COMMISSIONER.includes(request.status)
      ? adjustmentNow(week, request, earlier)
      : null;
  return {
    status: "found",
    request,
    blocked: espnBlockFor(request.status, access?.state ?? null),
    blockedSince:
      espnBlockFor(request.status, access?.state ?? null) === null ? null : (access?.since ?? null),
    lineup: lineupKnownOf(request.lineupState, detail.writes),
    facts: request.status === "needs_review" ? reviewFactsOf(detail) : null,
    actions: commissionerActionsFor(allowed, approval, reverseFirst !== null),
    approval,
    breakdown: breakdownNow(detail, amount),
    events: events.map(({ eventType, actorType, createdAt, payload }) => ({
      eventType,
      actorType,
      createdAt,
      payload,
    })),
    snapshots: snapshots.map(({ phase, espnDay, takenAt }) => ({ phase, espnDay, takenAt })),
    moves: namedMoves(request, snapshots, requestMoves(detail)),
    instructions: manualStepsFor(
      detail,
      NEEDS_THE_COMMISSIONER.includes(request.status) ? read : null,
      amount,
      new Date()
    ),
    reversal: reversalOf(request, week),
    reverseFirst,
    adjustment: adjustmentFiguresOf(request, events, amount),
    filing: filingOf(request, events),
    names: { ...names, team: names.team ?? week?.lineup.teamName ?? null },
    alertEmail,
    sends: approvalSends(request, week, approval),
  };
}

// The edit an approval would send and the amount it would post, against the side's total now.
function approvalSends(
  request: SubRequestRecord,
  week: TeamWeekRead | null,
  approval: ApprovalOffer | null
): ApprovalSends | null {
  if (approval?.action !== "approve" || week === null) return null;
  const side = requestSideNow(week, request);
  const moves = lineupMovesNow(week, request);
  if (side === null || moves === null) return null;
  const amountTenths = approval.overrideTenths ?? approval.computedTenths;
  const sideBeforeTenths = toTenths(side.score);
  return {
    moves: moves.map((move) => namedMove(week, move)),
    amountTenths,
    sideBeforeTenths,
    sideAfterTenths: sideBeforeTenths + amountTenths,
  };
}

// The request's record, ESPN's access state and the teams automation covers, from the database.
async function readStored(requestId: string) {
  try {
    const { db } = getWebDatabaseConnection();
    const detail = await getRequestDetail(db, requestId);
    if (detail === null) return "not_found" as const;
    const access = await getEspnAccess(db);
    const allowlist = (await readLeagueSettings(db)).writeAllowlist;
    const { request } = detail;
    const team = (await listTeamNames(db)).find((each) => each.teamId === request.teamId);
    const manager =
      request.kind === "on_behalf"
        ? await findTeamManagerName(db, request.teamId)
        : await findUserDisplayName(db, request.requestedBy);
    const alertEmail = NEEDS_THE_COMMISSIONER.includes(request.status)
      ? await findRequestAlertEmailState(db, request.requestId)
      : UNKNOWN_EMAIL;
    const { earlier, reverseFirst } = await swapsAround(db, request);
    return {
      detail,
      access,
      allowlist,
      names: { team: team?.name ?? null, manager },
      alertEmail,
      earlier,
      reverseFirst,
    };
  } catch (error) {
    if (!isDatabaseQueryError(error)) throw error;
    logFailure(error, "request_detail");
    return "unavailable" as const;
  }
}

// The swaps this request's amount counts, and, once it's done, the first later one counting it.
async function swapsAround(db: DatabaseExecutor, request: SubRequestRecord) {
  const earlier = await listEarlierSwaps(db, { ...request, before: request.createdAt });
  const reversible = REVERSIBLE.includes(request.status);
  return { earlier, reverseFirst: reversible ? await findLaterSwapCounting(db, request) : null };
}

// A waiting request's amount from ESPN now: for the day its swap took effect, or today while it can
// still. A swap found on ESPN without a readback took effect the first day ESPN shows the
// replacement active. Null once ESPN's week is past the request's.
function adjustmentNow(
  read: TeamWeekRead,
  request: SubRequestRecord,
  earlier: readonly EarlierSwapRecord[]
): AmountNow | null {
  if (read.week.matchupPeriodId !== request.matchupPeriodId) return null;
  const firstActive = read.days.find(
    (day) =>
      day.scoringPeriodId >= request.requestDay &&
      day.players.some((each) => each.playerId === request.replacementPlayerId && each.active)
  )?.scoringPeriodId;
  const { scoringPeriodIds, todayScoringPeriodId } = read.week;
  // ESPN's day runs on past the season's last matchup, when no lineup can change any more.
  const today = scoringPeriodIds.includes(todayScoringPeriodId) ? todayScoringPeriodId : null;
  const effectiveDay = request.effectiveDay ?? firstActive ?? today;
  return {
    onEspn: amountOnEspn(read, request),
    effectiveDay,
    days: scoringPeriodIds.filter((day) => day >= request.requestDay),
    swapped:
      effectiveDay === null ? null : swapAdjustment({ read, request, effectiveDay, earlier }),
    unswapped: swapAdjustment({ read, request, effectiveDay: null, earlier }),
  };
}

type AmountNow = {
  onEspn: number | null;
  effectiveDay: number | null;
  days: number[];
  swapped: SwapAdjustment | null;
  unswapped: SwapAdjustment;
};

// While a request waits, the lines behind the amount from ESPN now; else those it kept.
function breakdownNow(
  { request, snapshots }: RequestDetail,
  now: AmountNow | null
): BreakdownLine[] {
  if (now === null) return breakdownOf(request, snapshots);
  return now.swapped?.ok ? namedLines(request, now.swapped.lines) : [];
}

// Once completed by hand, the computed amount is the one worked out for the effective day; while
// it waits, the one from ESPN now, or none when an earlier swap leaves it unknown.
function adjustmentFiguresOf(
  request: SubRequestRecord,
  events: RequestDetail["events"],
  now: AmountNow | null
): AdjustmentFigures {
  const projected = request.projectedAdjustmentTenths;
  const tenthsOf = (amount: SwapAdjustment | null) => (amount?.ok ? amount.totalTenths : null);
  const completion = completionSchema.safeParse(
    events.findLast((event) => event.eventType === "completed_manually")?.payload
  );
  return {
    computedTenths: completion.success
      ? completion.data.computedTenths
      : now === null
        ? projected
        : tenthsOf(now.swapped),
    effectiveDay: now?.effectiveDay ?? null,
    days: now?.days ?? null,
    onEspnTenths: now?.onEspn ?? null,
    adjustmentOnlyTenths: now === null ? null : tenthsOf(now.unswapped),
    overrideTenths: request.overrideAdjustmentTenths,
    appliedTenths: request.finalAdjustmentTenths,
  };
}

function filingOf(
  request: SubRequestRecord,
  events: RequestDetail["events"]
): OnBehalfFiling | null {
  if (request.kind !== "on_behalf") return null;
  const filed = filedSchema.safeParse(
    events.find((event) => event.eventType === "request_filed")?.payload
  );
  const attestation = filed.success ? filed.data.attestation : null;
  return {
    statedMoment: request.requestMoment,
    filedAt: request.filedAt,
    designation: request.designationAtRequest,
    designationAtFiling: request.designationAtFiling,
    replacementGame: attestation?.replacementGame ?? null,
    enteredTenths: attestation?.enteredTenths ?? null,
    note: attestation?.note ?? null,
    attestedFields: request.attestedFields,
  };
}

const COMMISSIONER_ACTIONS: { domain: RequestActionType; action: CommissionerAction }[] = [
  { domain: "approve", action: "approve" },
  { domain: "reapprove", action: "reapprove" },
  { domain: "reject", action: "reject" },
  { domain: "override", action: "override" },
  { domain: "complete_manually", action: "complete" },
  { domain: "reverse", action: "reverse" },
];

// What the domain allows under the settings as they stand and ESPN's week now. While ESPN's week
// can't be read, an approval that still has the lineup to write counts as past its week: it
// can't be judged, and the POST would refuse it.
function allowedNow(
  request: SubRequestRecord,
  writeGate: WriteGate,
  week: TeamWeekRead | null
): RequestActionType[] {
  const matchupEnded =
    week === null || hasMatchupEnded(request, { season: week.meta.season, week: week.week });
  return allowedActions(request, { matchupEnded, writeGate });
}

// The approval the page offers, with the amount it would approve (S4): the one computed from
// ESPN now for a first approval, the held one for a re-approval.
function approvalOffer(
  allowed: RequestActionType[],
  request: SubRequestRecord,
  events: RequestDetail["events"],
  week: TeamWeekRead | null,
  earlier: readonly EarlierSwapRecord[]
): ApprovalOffer | null {
  const overrideTenths = request.overrideAdjustmentTenths;
  // ESPN already holds this request's adjustment, which the executor won't add to.
  if (week !== null && amountOnEspn(week, request) !== null) return null;
  if (allowed.includes("reapprove")) {
    const held = heldAmountOf(events);
    return held === null ? null : { action: "reapprove", computedTenths: held, overrideTenths };
  }
  if (!allowed.includes("approve") || week === null) return null;
  const computed = amountToApprove(week, request, earlier);
  return computed === null ? null : { action: "approve", computedTenths: computed, overrideTenths };
}

// An approval is listed only with its amount, which its form carries; a reversal only once no
// later swap counts this one's adjustment.
function commissionerActionsFor(
  allowed: RequestActionType[],
  approval: ApprovalOffer | null,
  countedLater: boolean
): CommissionerAction[] {
  return COMMISSIONER_ACTIONS.filter(({ domain }) => allowed.includes(domain))
    .map(({ action }) => action)
    .filter((action) => !isApproval(action) || approval?.action === action)
    .filter((action) => action !== "reverse" || !countedLater);
}

function isApproval(action: CommissionerAction): boolean {
  return action === "approve" || action === "reapprove";
}

// From ESPN as read for this page, since what's left depends on ESPN now: the lineup as it stands,
// and the side's adjustment and reason, which the value to enter must keep (Q5).
function manualStepsFor(
  { request, snapshots, events, writes }: RequestDetail,
  read: TeamWeekRead | EspnUnavailable | null,
  amount: AmountNow | null,
  now: Date
): ManualSteps {
  if (read === null) return { status: "not_needed" };
  if ("status" in read) return { status: "unavailable", reason: "espn_unreachable", readAt: now };
  const readAt = new Date(read.meta.readAt);
  const { overrideAdjustmentTenths } = request;
  const side = requestSideNow(read, request);
  const { swapped = null, effectiveDay = null, onEspn = null } = amount ?? {};
  if (side === null || swapped === null || effectiveDay === null) {
    return {
      status: "unavailable",
      reason: "week_moved_on",
      readAt,
      deltaTenths: overrideAdjustmentTenths,
      mayBeOnEspn: adjustmentMayBeOnEspn({ events, writes }),
    };
  }
  const delta = overrideAdjustmentTenths ?? (swapped.ok ? swapped.totalTenths : 0);
  const unknown = !swapped.ok && swapped.reason === "earlier_swap_unknown" ? swapped.earlier : null;
  const lineupDone = request.lineupState === "verified";
  const moves = lineupDone ? [] : lineupMovesNow(read, request);
  const sideTenths = toTenths(side.adjustment);
  const currentReason = side.adjustmentReason ?? "";
  const steps = buildManualInstructions({
    lineupMoves: moves ?? [],
    lineupDone: lineupDone || moves === null,
    // ESPN's side as it would be without this request's own entry.
    side: {
      currentTenths: sideTenths - (onEspn ?? 0),
      currentReason: withoutRequestEntry(currentReason, request),
    },
    onEspn: onEspn !== null,
    deltaTenths: delta,
    reasonEntry: adjustmentReasonEntry(request, delta),
    reasonMaxLength: ADJUSTMENT_REASON_MAX_LENGTH,
  });
  const unchanged = onEspn !== null && (overrideAdjustmentTenths ?? onEspn) === onEspn;
  return {
    status: "ready",
    readAt,
    lineupMoves: steps.lineupMoves.map((move) => namedMove(read, move)),
    lineupNoLongerFits:
      moves === null ? { starterSlot: slotOf(read, request.injuredPlayerId) } : null,
    lineupDoneAt: lineupDone ? lastEventAt(events, "lineup_verified") : null,
    confirmedMoves: confirmedBeside(read, steps.lineupMoves, snapshots),
    effectiveDay,
    heldForEarlier: overrideAdjustmentTenths === null ? unknown : null,
    sideTenths,
    onEspnTenths: onEspn,
    mayBeOnEspn: onEspn === null && adjustmentMayBeOnEspn({ events, writes }),
    adjustment: unchanged ? null : adjustmentStepOf(steps.adjustment, side, read, delta),
  };
}

// Where a player is in ESPN's lineup now ("BE", "IR", a starting slot), or "off the roster".
function slotOf(read: TeamWeekRead, playerId: number): string {
  const { starters, bench, injuredReserve } = read.lineup;
  const slot = [...starters, ...bench, ...injuredReserve].find(
    (each) => each.player?.playerId === playerId
  );
  return slot?.slot ?? "off the roster";
}

function lastEventAt(events: RequestDetail["events"], type: string): Date | null {
  return events.findLast((event) => event.eventType === type)?.createdAt ?? null;
}

function adjustmentStepOf(
  adjustment: ReturnType<typeof buildManualInstructions>["adjustment"],
  side: MatchupSide,
  read: TeamWeekRead,
  deltaTenths: number
): Extract<ManualSteps, { status: "ready" }>["adjustment"] {
  if (adjustment === null) return null;
  return {
    matchupPeriodId: read.week.matchupPeriodId,
    teamName: read.lineup.teamName,
    currentTenths: toTenths(side.adjustment),
    deltaTenths,
    enterTenths: adjustment.enterTenths,
    reason: adjustment.reason,
    reasonTooLong: adjustment.reason === null,
  };
}

// The edit from the lineup as ESPN has it now, the one the app would send; null once the swap no
// longer fits it.
function lineupMovesNow(read: TeamWeekRead, request: SubRequestRecord): LineupMove[] | null {
  const edit = planLineupEdit({
    lineup: read.lineup,
    injuredPlayerId: request.injuredPlayerId,
    replacementPlayerId: request.replacementPlayerId,
  });
  return edit === null ? null : edit.items;
}

// The edit confirmed at Confirm, while the lineup is still to do and it differs from the edit now.
function confirmedBeside(
  read: TeamWeekRead,
  movesNow: LineupMove[],
  snapshots: RequestDetail["snapshots"]
): NamedMove[] | null {
  const filed = snapshots.find((snapshot) => snapshot.phase === "request");
  const confirmed = confirmedPlanOf(filed?.payload);
  if (confirmed === null || movesNow.length === 0 || isSameEdit(confirmed, movesNow)) return null;
  return confirmed.map((move) => namedMove(read, move));
}

const REVERSIBLE: readonly SubRequestStatus[] = ["completed", "completed_manually"];

function reversalOf(request: SubRequestRecord, week: TeamWeekRead | null): Reversal | null {
  if (!REVERSIBLE.includes(request.status) || week === null) return null;
  const side = requestSideNow(week, request);
  if (side === null) return null;
  const currentTenths = toTenths(side.adjustment);
  const appliedTenths = requestAmountTenths(request) ?? 0;
  const inNote = amountOnEspn(week, request) !== null;
  return { currentTenths, enterTenths: currentTenths - appliedTenths, appliedTenths, inNote };
}
const UNKNOWN_EMAIL: AlertEmailState = { state: "unknown" };

function namedMove(read: TeamWeekRead, move: LineupMove) {
  const { starters, bench, injuredReserve } = read.lineup;
  const player = [...starters, ...bench, ...injuredReserve].find(
    (slot) => slot.player?.playerId === move.playerId
  )?.player;
  return {
    playerId: move.playerId,
    name: player?.name ?? `player ${move.playerId}`,
    fromSlot: move.fromSlot,
    toSlot: move.toSlot,
  };
}

function logFailure(error: unknown, flow: string): void {
  getWebLogger().error("web.commish.database_failed", undefined, {
    flow,
    reason: describeFailure(error),
  });
}

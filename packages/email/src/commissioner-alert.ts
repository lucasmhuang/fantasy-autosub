import {
  commissionerReasonFact,
  firstName,
  formatMoment,
  type LineupKnown,
  PACIFIC,
  REASON_PILLS,
  type ReviewReason,
  slotLabel,
  surname,
  teamName,
} from "@injurysub/domain";
import { type EmailFact, type EmailRecord, emailAmount } from "./record";

// The amount an alert shows, and which amount it is (Revision 6 K): the filing's projection, the
// amount the worker computed (a held or refused adjustment), or the settled final or override.
// Null while an earlier swap leaves it unknown.
export type AlertAmount = { tenths: number | null; kind: "projected" | "computed" | "settled" };

type ReasonWithFacts =
  | "rearrangement"
  | "adjustment_held_rules"
  | "adjustment_changed"
  | "adjustment_failed"
  | "expired"
  | "week_ended"
  | "next_week_full"
  | "lineup_failed"
  | "ambiguous"
  | "stale";

// Why the request needs the commissioner, with the facts the reason's sentence and panel name.
export type AlertSituation =
  | { kind: "approval"; expiresAt: Date }
  | {
      kind: "review";
      reason: "rearrangement";
      // The other starters the plan moves, each to the slot it takes.
      moves: readonly { name: string; toSlot: string }[];
    }
  | {
      kind: "review";
      reason: "adjustment_held_rules";
      // The first rule that differed, worded as the request's page words it, and how many more.
      rules: { first: string; more: number } | null;
    }
  | { kind: "review"; reason: "adjustment_changed"; nowTenths: number; thenTenths: number | null }
  // The amount sent to ESPN; null when none was.
  | {
      kind: "review";
      reason: "adjustment_failed";
      sentTenths: number | null;
      adjustmentMayBeOnEspn: boolean;
      proving: boolean;
    }
  | { kind: "review"; reason: "expired"; hours: number }
  | {
      kind: "review";
      reason: "ambiguous";
      lineup: LineupKnown;
      adjustmentMayBeOnEspn: boolean;
      // The test run on team 1.
      proving: boolean;
    }
  | { kind: "review"; reason: "stale"; lineup: LineupKnown }
  // ESPN's answer to the refused lineup change ("HTTP 409 TRAN_…"), when kept.
  | { kind: "review"; reason: "lineup_failed"; espnAnswer: string | null }
  | { kind: "review"; reason: "week_ended"; week: number }
  | {
      kind: "review";
      reason: "next_week_full";
      // The request's week, and the players the swap would take off IR in the next one.
      week: number;
      offIr: readonly string[];
    }
  | { kind: "review"; reason: Exclude<ReviewReason, ReasonWithFacts> };

export type CommissionerAlertInput = {
  to: string;
  requestId: string;
  // The request's version after the change the email is about.
  version: number;
  teamId: number;
  // ESPN's team name from the filing, or null when none was stored.
  teamName: string | null;
  injuredName: string;
  replacementName: string;
  slot: string;
  askedAt: Date;
  // The team's manager, whoever filed; null when the team has no active account.
  askedBy: string | null;
  amount: AlertAmount;
  situation: AlertSituation;
};

// The reason's one fact, shared with the queue and the detail (copy table 1, S2), or its pill
// where the pill says it all. A changed adjustment's two amounts are the Adjustment row's.
function reasonLine(
  situation: Extract<AlertSituation, { kind: "review" }>,
  input: CommissionerAlertInput
): string {
  const { reason } = situation;
  const sent = situation.reason === "adjustment_failed" ? situation.sentTenths : null;
  const fact =
    reason === "adjustment_changed"
      ? null
      : commissionerReasonFact(reason, {
          starter: surname(input.injuredName),
          week:
            situation.reason === "week_ended" || situation.reason === "next_week_full"
              ? situation.week
              : 0,
          moves:
            situation.reason === "rearrangement"
              ? situation.moves.map((move) => ({ name: surname(move.name), slot: move.toSlot }))
              : [],
          sent: sent === null ? null : emailAmount(sent),
          lineup: "lineup" in situation ? situation.lineup : undefined,
          proving: "proving" in situation && situation.proving,
          adjustmentMayBeOnEspn:
            "adjustmentMayBeOnEspn" in situation && situation.adjustmentMayBeOnEspn,
          mismatch: situation.reason === "adjustment_held_rules" ? situation.rules : null,
          hours: situation.reason === "expired" ? situation.hours : 12,
          offIr: situation.reason === "next_week_full" ? situation.offIr.map(surname) : [],
          espnAnswer: situation.reason === "lineup_failed" ? situation.espnAnswer : null,
        });
  return fact ?? `${REASON_PILLS[reason]}.`;
}

// "Adjustment" in the panel (FS-EMAIL-7, Revision 6 K and L).
function adjustmentFact(input: CommissionerAlertInput): EmailFact {
  const { situation, amount } = input;
  if (situation.kind === "review" && situation.reason === "adjustment_changed") {
    const then =
      situation.thenTenths === null ? "" : `, ${emailAmount(situation.thenTenths)} when approved`;
    return { label: "Adjustment", value: `${emailAmount(situation.nowTenths)} now${then}` };
  }
  const { tenths } = amount;
  if (tenths === null) return { label: "Adjustment", value: "You set it" };
  if (tenths === 0) return { label: "Adjustment", value: "None" };
  const askedOnly =
    situation.kind === "review" &&
    (situation.reason === "expired" || situation.reason === "week_ended");
  const meta =
    amount.kind === "settled"
      ? undefined
      : amount.kind === "computed"
        ? "computed"
        : askedOnly
          ? "projected when asked"
          : "projected";
  return {
    label: "Adjustment",
    value: emailAmount(tenths),
    ...(meta === undefined ? {} : { meta }),
    ...(tenths < 0 ? { tone: "out" as const } : {}),
  };
}

// The commissioner's alert, "{team} needs you" (FS-EMAIL-7 to -11), as one record.
export function commissionerAlertRecord(input: CommissionerAlertInput): EmailRecord {
  const team = teamName(input.teamId, input.teamName);
  const askedBy = firstName(input.askedBy);
  const asked = formatMoment(input.askedAt, PACIFIC, "date");
  const facts: EmailFact[] = [
    {
      label: "Swap",
      value: `${input.replacementName} in for ${input.injuredName} · ${slotLabel(input.slot)} slot`,
    },
    { label: "Asked", value: askedBy === null ? asked : `${asked}, by ${askedBy}` },
    adjustmentFact(input),
  ];
  const { situation } = input;
  if (situation.kind === "approval") {
    return {
      kind: "alert",
      subject: `${team} needs you`,
      lead: `A request from ${team} is waiting for your approval.`,
      facts: [
        ...facts,
        { label: "Expires", value: formatMoment(situation.expiresAt, PACIFIC, "weekday") },
      ],
    };
  }
  return {
    kind: "alert",
    subject: `${team} needs you`,
    lead: `A request from ${team} needs you. ${reasonLine(situation, input)}`,
    facts,
  };
}

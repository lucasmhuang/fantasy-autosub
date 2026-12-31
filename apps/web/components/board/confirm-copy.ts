import {
  type AdjustmentLine as DomainAdjustmentLine,
  espnDayLabel,
  type UnknownEarlierSwap,
} from "@injurysub/domain";
import type { AdjustmentLine, WeekStripProps } from "@injurysub/ui";
import type { BoardDay, BoardEdit, OptionStatus } from "../../lib/server/board";
import { type ReadyRoute, signedPoints } from "./board-copy";
import { surname, swapName } from "./option-copy";

// How a confirmed request goes: sent at once, once approved, made by hand (automation off for the
// team, or a playoff week), or decided by the commissioner (a suspension).
export type ConfirmRoute = "now" | "approval" | "off" | "review";

export function confirmRoute(status: OptionStatus, route: ReadyRoute): ConfirmRoute {
  if (route === "commissioner") return "off";
  return status === "ready_now" ? route : "review";
}

function routeLabel(route: ConfirmRoute, commissioner: string): string {
  if (route === "now") return "Ready now";
  if (route === "approval") return `Ready once ${commissioner} approves`;
  if (route === "off") return `${commissioner} makes it`;
  return `${commissioner} decides`;
}

function shape(edit: BoardEdit) {
  const injured = edit.items[0];
  const replacement = edit.items.at(-1);
  const moves = edit.items.slice(1, -1);
  const openSlot = moves.length === 0 && replacement?.toSlot !== injured?.fromSlot;
  return { injured, replacement, moves, openSlot };
}

// "Adebayo moves to C and Markkanen to F/C to make room".
function roomMade([first, ...rest]: BoardEdit["items"]): string {
  const moved = [
    `${first?.name} moves to ${first?.toSlot}`,
    ...rest.map(({ name, toSlot }) => `${name} to ${toSlot}`),
  ];
  return `${[moved.slice(0, -1).join(", "), moved.at(-1)].filter(Boolean).join(" and ")} to make room`;
}

export function confirmSubtitle(
  route: ConfirmRoute,
  edit: BoardEdit,
  commissioner: string
): string {
  const { injured, replacement, moves, openSlot } = shape(edit);
  let kind: string;
  if (moves.length > 0) kind = roomMade(moves);
  else if (openSlot) kind = `takes the open ${replacement?.toSlot ?? ""}`;
  else kind = `a straight swap into ${injured?.fromSlot ?? ""}`;
  return `${routeLabel(route, commissioner)} · ${kind}`;
}

export function confirmButtonLabel(
  route: ConfirmRoute,
  // Null when the commissioner sets it.
  amount: string | null,
  commissioner: string,
  // Shown again after ESPN's lineup changed before Confirm (IF-CONFIRM-5).
  renewed = false
): string {
  const shown = amount === null ? "" : ` · ${amount}`;
  if (route === "now") return `Confirm ${renewed ? "new swap" : "swap"}${shown}`;
  if (route === "approval") return `Send for approval${shown}`;
  return `Send to ${commissioner}${shown}`;
}

type AfterCase = {
  route: ConfirmRoute;
  edit: BoardEdit;
  amount: string;
  // Anything is owed, and the adjustment isn't held while the league's rules differ.
  owed: boolean;
  rulesHeld: boolean;
  // An earlier swap leaves the adjustment unknown, so the commissioner sets it.
  unknown: boolean;
};

// "After you confirm": what happens on ESPN, by route. The lineup rows above show each move, so
// this says only when the swap goes and what posts with it (copy table 2, B).
export function afterYouConfirm(at: AfterCase, commissioner: string): string {
  const coming = surname(shape(at.edit).replacement?.name ?? "");
  if (at.route === "approval" || at.route === "review") {
    return `Nothing changes on ESPN until ${commissioner} approves. ${coming}'s points count from now either way.`;
  }
  if (at.route === "off") {
    return `${commissioner} settles it by hand. ${coming}'s points count from now.`;
  }
  if (at.unknown) return `The swap goes to ESPN now. ${commissioner} sets the adjustment.`;
  if (at.rulesHeld) return "The swap runs now.";
  if (!at.owed) return "The swap goes to ESPN now.";
  return `The swap goes to ESPN now. ${at.amount} posts on ESPN.`;
}

export type ChangeRow = {
  playerId: number;
  slot: string;
  name: string;
  text: string;
  bench: boolean;
};

// The lineup changes beyond a straight swap: each moved starter, the replacement, then the
// injured starter to the bench. A straight swap needs none: the cards say it.
export function lineupChangeRows(edit: BoardEdit, review: boolean): ChangeRow[] {
  const { injured, replacement, moves, openSlot } = shape(edit);
  if (injured === undefined || replacement === undefined || (moves.length === 0 && !openSlot)) {
    return [];
  }
  const moved = moves.map((move) => ({
    playerId: move.playerId,
    slot: move.toSlot,
    name: move.name,
    text: review
      ? `Moves from ${move.fromSlot}.`
      : `Moves from ${move.fromSlot}. His points count either way.`,
    bench: false,
  }));
  return [
    ...moved,
    {
      playerId: replacement.playerId,
      slot: replacement.toSlot,
      name: replacement.name,
      text: openSlot
        ? `Comes off the bench into the open ${replacement.toSlot}.`
        : "Comes off the bench.",
      bench: false,
    },
    {
      playerId: injured.playerId,
      slot: "BN",
      name: injured.name,
      text: "Goes to the bench.",
      bench: true,
    },
  ];
}

// What an earlier swap did for the starter, undone: a credit given back, or points it already took
// off, which this one mustn't take again.
export function adjustmentKind({
  why,
  tenths,
}: Pick<DomainAdjustmentLine, "why" | "tenths">): NonNullable<AdjustmentLine["kind"]> {
  return why === "earlier_credit_forfeited" && tenths > 0 ? "returned" : KINDS[why];
}

// Why an adjustment can't be projected: an earlier swap this week isn't settled, or was settled in a
// way a later one can't count (an override, an adjustment only).
export function unknownAdjustment(earlier: UnknownEarlierSwap, commissioner: string): string {
  return earlier.settled
    ? `${swapName(earlier)} can't be counted, so ${commissioner} sets this adjustment.`
    : `${swapName(earlier)} isn't settled yet, so ${commissioner} sets this adjustment.`;
}

// Whether an adjustment's lines account for the amount shown over them.
export function addUpTo(lines: readonly { tenths: number }[], amountTenths: number | null) {
  return lines.reduce((sum, line) => sum + line.tenths, 0) === amountTenths;
}

const KINDS: Record<DomainAdjustmentLine["why"], NonNullable<AdjustmentLine["kind"]>> = {
  injured_credited_before_swap: "start",
  earlier_credit_forfeited: "credit",
  replacement_after_request: "after",
  replacement_on_bench: "bench",
  replacement_before_request: "before",
};

const WEEK = 7;
// A run of days without games this long, inside a matchup longer than a week, is the All-Star break
// (days 123-128 of 2027's schedule).
const BREAK_DAYS = 3;

// The matchup's days with each one's net: a week in one row, a longer matchup in rows of seven with
// the All-Star break folded into one cell a row.
export function weekStrip(
  days: readonly BoardDay[],
  netByDay: ReadonlyMap<number, number>
): Required<Pick<WeekStripProps, "cells" | "columns">> {
  const columns = Math.min(days.length, WEEK);
  const rows = Array.from({ length: Math.ceil(days.length / WEEK) }, (_, row) =>
    days.slice(row * WEEK, (row + 1) * WEEK)
  );
  const inBreak = days.length > WEEK ? breakDays(days) : new Set<BoardDay>();
  return { columns, cells: rows.flatMap((row) => rowCells(row, inBreak, netByDay)) };
}

function breakDays(days: readonly BoardDay[]): ReadonlySet<BoardDay> {
  const runs: BoardDay[][] = [[]];
  for (const day of days) {
    if (day.games) runs.push([]);
    else runs.at(-1)?.push(day);
  }
  return new Set(runs.filter((run) => run.length >= BREAK_DAYS).flat());
}

function rowCells(
  row: readonly BoardDay[],
  inBreak: ReadonlySet<BoardDay>,
  netByDay: ReadonlyMap<number, number>
): WeekStripProps["cells"] {
  const off = row.filter((day) => inBreak.has(day));
  return row.flatMap((day): WeekStripProps["cells"] => {
    const { weekday, date } = dayParts(day);
    if (!inBreak.has(day)) {
      const net = netByDay.get(day.scoringPeriodId);
      return [{ day: weekday, date, ...(net === undefined ? {} : { net: signedPoints(net) }) }];
    }
    if (day !== off[0]) return [];
    const last = dayParts(off.at(-1) ?? day);
    const dates = off.length === 1 ? "" : ` – ${last.weekday} ${last.date}`;
    return [{ title: "All-Star break", dates: `${weekday} ${date}${dates}`, span: off.length }];
  });
}

function dayParts({ date }: BoardDay): { weekday: string; date: string } {
  const [weekday = "", , dayOfMonth = ""] = date === null ? [] : espnDayLabel(date).split(" ");
  return { weekday, date: dayOfMonth };
}

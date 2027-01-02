import { formatMoment } from "@injurysub/domain";
import type { ProGame } from "@injurysub/espn";
import type { NoteKind } from "@injurysub/ui";
import type { BoardOption } from "../../lib/server/board";
import { gamesText, gameText, points, pointsOrDash, type ReadyRoute } from "./board-copy";

export type OptionNote = { kind: NoteKind; text: string };

// "Keegan Murray" → "Murray"; a one-word name stays whole.
export function surname(name: string): string {
  const [, ...rest] = name.trim().split(/\s+/);
  return rest.length === 0 ? name : rest.join(" ");
}

// A swap by its two players: "Murray in for Tatum".
export function swapName(swap: { injuredName: string; replacementName: string }): string {
  return `${surname(swap.replacementName)} in for ${surname(swap.injuredName)}`;
}

// What changes the outcome of picking him: the other starters who move, the open slot he takes, or
// why he isn't valid.
export function optionNotes(option: BoardOption): OptionNote[] {
  if (option.status === "not_valid") {
    const text =
      option.reason === "taken"
        ? `Named in your request for ${surname(option.takenFor ?? "another starter")}, still in progress.`
        : "No legal lineup with him in it.";
    return [{ kind: "stop", text }];
  }
  const items = option.edit?.items ?? [];
  const injured = items[0];
  const replacement = items.at(-1);
  if (injured === undefined || replacement === undefined) return [];
  const moves = items.slice(1, -1);
  if (moves.length === 0) {
    if (replacement.toSlot === injured.fromSlot) return [];
    return [{ kind: "move", text: `Takes the open ${replacement.toSlot}.` }];
  }
  const moved = moves.map((move) => `${move.name} moves to ${move.toSlot}`).join("; ");
  return [
    { kind: "move", text: `${moved}; ${surname(replacement.name)} takes ${replacement.toSlot}.` },
  ];
}

// What he scored this week before the swap, none of it the team's; null when he has nothing.
export function alreadyScoredText(option: BoardOption): string | null {
  if (!option.warnings.includes("already_scored")) return null;
  return `${points(option.weekPoints)} already scored won't count`;
}

// The row's spoken label: his full name, where picking him goes, and what he projects to.
export function optionLabel(option: BoardOption, route: ReadyRoute, commissioner: string): string {
  const projection = projectionText(option.projected);
  const projected = projection === null ? "" : `, projected ${projection} points`;
  if (route === "commissioner") return `${option.name}, ${commissioner} decides${projected}`;
  return route === "now"
    ? `${option.name}, ready now${projected}`
    : `${option.name}, ready once ${commissioner} approves${projected}`;
}

// Season averages are an estimate, so whole points; null where there's none to go on.
export function projectionText(projected: number | null): string | null {
  return projected === null ? null : String(Math.round(projected));
}

const STATUS_WORDS: Partial<Record<BoardOption["designation"], string>> = {
  OUT: "OUT",
  SUSPENSION: "suspended",
  DAY_TO_DAY: "day-to-day",
};

// "MIN · PF/C · avg 27.8", and his status when he may not play: "… · OUT".
export function optionMeta(option: BoardOption): string {
  const meta = `${option.proTeam} · ${option.position} · avg ${pointsOrDash(option.seasonAveragePoints)}`;
  const status = STATUS_WORDS[option.designation];
  return status === undefined ? meta : `${meta} · ${status}`;
}

// "3 games left", or that his last is on: what's left of it can still count.
export function gamesLeftText(option: Pick<BoardOption, "gamesLeft" | "gameState">): string {
  if (option.gamesLeft > 0) return `${gamesText(option.gamesLeft)} left`;
  return option.gameState?.phase === "live" ? "playing now" : "no games left";
}

// "3 games left · Fri, Sat, Sun", after his game's state while it's on.
export function optionGames(option: BoardOption, zone: string): { text: string; live: boolean } {
  const { text, live } = gameText(option, zone);
  if (option.gamesLeft === 0) return { text: live ? text : "No games left", live };
  const left = `${gamesLeftText(option)} · ${gameDays(option.upcomingGames, zone)}`;
  return { text: live ? `${text} · ${left}` : left, live };
}

// His games' weekdays from today on ("Wed, Fri, Sun"), in the reader's zone.
export function gameDays(games: readonly ProGame[], zone: string): string {
  if (games.length === 0) return "None";
  return games
    .map((game) => formatMoment(new Date(game.date), zone, "weekday").split(" ")[0])
    .join(", ");
}

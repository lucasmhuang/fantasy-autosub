import { formatMoment, type ShortName } from "@injurysub/domain";
import type { ProGame } from "@injurysub/espn";
import type { NoteKind, OptionStats } from "@injurysub/ui";
import type { BoardOption } from "../../lib/server/board";
import { gamesText, gameText, points, pointsOrDash, type ReadyRoute } from "./board-copy";

export type OptionNote = { kind: NoteKind; text: string };

// What changes the outcome of picking him: where the other starters who move and he go, the open
// slot he takes, or why he isn't valid. None for a direct swap.
export function optionNote(option: BoardOption, shortName: ShortName): OptionNote | null {
  if (option.status === "not_valid") {
    const text =
      option.reason === "taken"
        ? `Named in your request for ${option.takenFor === null ? "another starter" : shortName(option.takenFor)}, still in progress.`
        : "No legal lineup with him in it.";
    return { kind: "stop", text };
  }
  const items = option.edit?.items ?? [];
  const injured = items[0];
  const replacement = items.at(-1);
  if (injured === undefined || replacement === undefined) return null;
  if (items.length > 2) {
    const moves = items.slice(1).map((move) => `${shortName(move.name)} to ${move.toSlot}`);
    return { kind: "move", text: moves.join(", ") };
  }
  if (replacement.toSlot === injured.fromSlot) return null;
  return { kind: "move", text: `Takes the open ${replacement.toSlot}.` };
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

// "MIN · PF/C", and his status when he may not play: "… · OUT".
export function optionMeta(option: BoardOption): string {
  const meta = `${option.proTeam} · ${option.position}`;
  const status = STATUS_WORDS[option.designation];
  return status === undefined ? meta : `${meta} · ${status}`;
}

// His game while it's on: what's left of it counts if he's picked.
export function optionLive(option: BoardOption, zone: string): string | null {
  const { text, live } = gameText(option, zone);
  return live ? text : null;
}

export function optionStats(option: BoardOption, zone: string): OptionStats {
  return {
    seasonAverage: pointsOrDash(option.seasonAveragePoints),
    gamesLeft: String(option.gamesLeft),
    gameDays: option.gamesLeft === 0 ? "" : gameDays(option.upcomingGames, zone),
    wontCount: option.warnings.includes("already_scored") ? points(option.weekPoints) : null,
    projected: projectionText(option.projected),
  };
}

// "3 games left", or that his last is on: what's left of it can still count.
export function gamesLeftText(option: Pick<BoardOption, "gamesLeft" | "gameState">): string {
  if (option.gamesLeft > 0) return `${gamesText(option.gamesLeft)} left`;
  return option.gameState?.phase === "live" ? "playing now" : "no games left";
}

// His games' weekdays from today on ("Wed, Fri, Sun"), in the reader's zone.
export function gameDays(games: readonly ProGame[], zone: string): string {
  if (games.length === 0) return "None";
  return games
    .map((game) => formatMoment(new Date(game.date), zone, "weekday").split(" ")[0])
    .join(", ");
}

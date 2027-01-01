import { formatMoment, type KeepingValue } from "@injurysub/domain";
import type { ProGame } from "@injurysub/espn";
import type { NoteKind, WorthBar } from "@injurysub/ui";
import type { BoardOption } from "../../lib/server/board";
import { gamesText, gameText, pointsOrDash, type ReadyRoute } from "./board-copy";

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

function minusPoints(points: number): string {
  return `−${(Math.round(points * 10) / 10).toFixed(1)}`;
}

// What changes the outcome of picking him: the other starters who move, the open slot he takes, why
// he isn't valid, and points or games that won't count.
export function optionNotes(option: BoardOption): OptionNote[] {
  return [
    ...routeNotes(option),
    ...option.warnings.flatMap((warning) => warningNote(option, warning) ?? []),
  ];
}

function routeNotes(option: BoardOption): OptionNote[] {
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

// "No games left" is the row's own line, so it adds no note.
function warningNote(
  option: BoardOption,
  warning: BoardOption["warnings"][number]
): OptionNote | null {
  if (warning === "already_scored") {
    return {
      kind: "taken",
      text: `${minusPoints(option.weekPoints)} scored before you ask won't count`,
    };
  }
  return null;
}

// The row's spoken label: his full name, where picking him goes, and what he's worth.
export function optionLabel(option: BoardOption, route: ReadyRoute, commissioner: string): string {
  const { gain } = option.value;
  const worth = gain === null ? "" : `, ${spokenGain(Math.round(gain))}`;
  if (route === "commissioner") return `${option.name}, ${commissioner} decides${worth}`;
  return route === "now"
    ? `${option.name}, ready now${worth}`
    : `${option.name}, ready once ${commissioner} approves${worth}`;
}

function spokenGain(gain: number): string {
  if (gain === 0) return "worth about the same as keeping him";
  return `worth about ${Math.abs(gain)} ${gain > 0 ? "more" : "less"} than keeping him`;
}

// "MIN · PF/C · avg 27.8".
export function optionMeta(option: BoardOption): string {
  return `${option.proTeam} · ${option.position} · avg ${pointsOrDash(option.seasonAveragePoints)}`;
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

// "+12", "−47" or "0", against keeping the starter; null where it can't be told.
export function optionGain({ value }: BoardOption): { text: string; better: boolean } | null {
  if (value.gain === null) return null;
  const gain = Math.round(value.gain);
  const sign = gain === 0 ? "" : gain > 0 ? "+" : "−";
  return { text: `${sign}${Math.abs(gain)}`, better: gain > 0 };
}

// His worth and the starter's on one scale: the best of them all is the whole bar.
export function worthBar(
  option: BoardOption,
  options: readonly BoardOption[],
  keeping: KeepingValue | null
): WorthBar | null {
  const scale = Math.max(keeping?.total ?? 0, ...options.map(({ value }) => value.worth ?? 0));
  if (option.value.worth === null || scale <= 0) return null;
  return {
    share: option.value.worth / scale,
    keeping: keeping === null ? null : keeping.total / scale,
  };
}

// What the options are measured against, the estimate said first; null when it can't be told.
export function keepingSentence(keeping: KeepingValue | null): string | null {
  if (keeping === null) return null;
  const { total, soFar, gamesLeft, seasonAverage } = keeping;
  if (gamesLeft === 0) {
    const has = soFar === 0 ? "nothing" : `the ${pointsOrDash(soFar)} he has`;
    return `By season averages. Keeping him is worth ${has}.`;
  }
  const games = `${gamesText(gamesLeft)} at ${pointsOrDash(seasonAverage)}`;
  const parts = soFar === 0 ? games : `${pointsOrDash(soFar)} so far, plus ${games}`;
  return `By season averages, keeping him is worth about ${Math.round(total)}: ${parts}.`;
}

// His games' weekdays from today on ("Wed, Fri, Sun"), in the reader's zone.
export function gameDays(games: readonly ProGame[], zone: string): string {
  if (games.length === 0) return "None";
  return games
    .map((game) => formatMoment(new Date(game.date), zone, "weekday").split(" ")[0])
    .join(", ");
}

import type { GameState, ProGame } from "@injurysub/espn";
import { describe, expect, it } from "vitest";
import type { BoardEdit, BoardOption } from "../../lib/server/board";
import {
  alreadyScoredText,
  gameDays,
  optionGames,
  optionLabel,
  optionMeta,
  optionNotes,
  projectionText,
} from "./option-copy";

const PT = "America/Los_Angeles";

const edit = (items: [string, string, string][]): BoardEdit => ({
  items: items.map(([name, fromSlot, toSlot], index) => ({
    playerId: index,
    name,
    fromSlot,
    toSlot,
  })),
  movedStarters: Math.max(0, items.length - 2),
});

const option = (fields: Partial<BoardOption>): BoardOption => ({
  playerId: 1,
  name: "Keegan Murray",
  proTeam: "SAC",
  position: "SF/PF",
  gameState: null,
  status: "ready_now",
  reason: null,
  takenFor: null,
  edit: edit([
    ["Joel Embiid", "C", "BE"],
    ["Keegan Murray", "BE", "C"],
  ]),
  warnings: [],
  gamesLeft: 3,
  todaysGame: null,
  nextGame: null,
  upcomingGames: [],
  weekPoints: 0,
  seasonAveragePoints: 31.2,
  designation: "ACTIVE",
  projected: null,
  lineup: null,
  ...fields,
});

describe("optionNotes", () => {
  it("says nothing for a direct swap, and names a one-move rearrangement or an open slot", () => {
    expect(optionNotes(option({}))).toEqual([]);
    expect(
      optionNotes(
        option({
          edit: edit([
            ["Joel Embiid", "C", "BE"],
            ["Bam Adebayo", "F/C", "C"],
            ["Keegan Murray", "BE", "F/C"],
          ]),
        })
      )
    ).toEqual([{ kind: "move", text: "Bam Adebayo moves to C; Murray takes F/C." }]);
    expect(
      optionNotes(
        option({
          edit: edit([
            ["Joel Embiid", "C", "BE"],
            ["Keegan Murray", "BE", "UTIL"],
          ]),
        })
      )
    ).toEqual([{ kind: "move", text: "Takes the open UTIL." }]);
  });

  it("names both starters who move", () => {
    const twoMoves = edit([
      ["Joel Embiid", "C", "BE"],
      ["Bam Adebayo", "F/C", "C"],
      ["Lauri Markkanen", "F", "F/C"],
      ["Coby White", "BE", "F"],
    ]);
    const notes = [
      {
        kind: "move",
        text: "Bam Adebayo moves to C; Lauri Markkanen moves to F/C; White takes F.",
      },
    ];

    expect(optionNotes(option({ edit: twoMoves }))).toEqual(notes);
  });

  it("says why an option isn't valid, and nothing about points he already scored", () => {
    expect(
      optionNotes(
        option({ status: "not_valid", reason: "taken", takenFor: "Joel Embiid", edit: null })
      )
    ).toEqual([{ kind: "stop", text: "Named in your request for Embiid, still in progress." }]);
    expect(
      optionNotes(option({ status: "not_valid", reason: "no_valid_lineup", edit: null }))
    ).toEqual([{ kind: "stop", text: "No legal lineup with him in it." }]);
    expect(
      optionNotes(option({ warnings: ["already_scored", "no_games_left"], weekPoints: 5.7 }))
    ).toEqual([]);
  });
});

describe("optionLabel", () => {
  it("speaks the full name and where the option goes", () => {
    expect(optionLabel(option({}), "now", "Sam")).toBe("Keegan Murray, ready now");
    expect(optionLabel(option({}), "approval", "Sam")).toBe(
      "Keegan Murray, ready once Sam approves"
    );
    expect(optionLabel(option({}), "commissioner", "Sam")).toBe("Keegan Murray, Sam decides");
    expect(optionLabel(option({ projected: 34.3 }), "now", "Sam")).toBe(
      "Keegan Murray, ready now, projected 34 points"
    );
  });
});

describe("an option's row", () => {
  it("projects him in whole points, none where it can't be told", () => {
    expect(projectionText(34.3)).toBe("34");
    expect(projectionText(0)).toBe("0");
    expect(projectionText(null)).toBeNull();
  });

  it("says the points he already scored won't count, as scored, and nothing when he has none", () => {
    expect(alreadyScoredText(option({ warnings: ["already_scored"], weekPoints: 38.7 }))).toBe(
      "38.7 already scored won't count"
    );
    expect(alreadyScoredText(option({ warnings: ["no_games_left"] }))).toBeNull();
  });

  it("says his team, positions and average, and his games left after a live game's state", () => {
    const today: ProGame = {
      ...{ scoringPeriodId: 8, date: "2026-10-28T02:00:00.000Z" },
      ...{ opponentProTeamId: 2, opponent: "BOS", home: true },
    };
    const friday = { ...today, scoringPeriodId: 11, date: "2026-10-31T00:30:00.000Z" };
    const live: GameState = {
      ...{ homeProTeamId: 23, awayProTeamId: 2, tip: today.date, phase: "live", period: 3 },
    };
    const playing = { todaysGame: today, gameState: live, gamesLeft: 1, upcomingGames: [friday] };

    expect(optionMeta(option({}))).toBe("SAC · SF/PF · avg 31.2");
    expect(optionMeta(option({ seasonAveragePoints: null }))).toBe("SAC · SF/PF · avg —");
    const statuses = (["OUT", "SUSPENSION", "DAY_TO_DAY"] as const).map((designation) =>
      optionMeta(option({ designation }))
    );
    expect(statuses).toEqual([
      "SAC · SF/PF · avg 31.2 · OUT",
      "SAC · SF/PF · avg 31.2 · suspended",
      "SAC · SF/PF · avg 31.2 · day-to-day",
    ]);
    expect(optionGames(option(playing), PT)).toEqual({
      text: "Live, Q3 vs BOS · 1 game left · Fri",
      live: true,
    });
    // His last game: what's left of it can still count.
    expect(optionGames(option({ ...playing, gamesLeft: 0, upcomingGames: [] }), PT)).toEqual({
      text: "Live, Q3 vs BOS",
      live: true,
    });
    expect(optionGames(option({ gamesLeft: 0 }), PT)).toEqual({
      text: "No games left",
      live: false,
    });
  });
});

describe("gameDays", () => {
  it("lists his games' weekdays in the reader's zone", () => {
    const at = (date: string): ProGame => ({
      scoringPeriodId: 1,
      date,
      opponentProTeamId: 1,
      opponent: "BOS",
      home: true,
    });

    expect(gameDays([at("2026-10-29T02:00:00.000Z"), at("2026-10-31T00:30:00.000Z")], PT)).toBe(
      "Wed, Fri"
    );
    expect(gameDays([], PT)).toBe("None");
  });
});

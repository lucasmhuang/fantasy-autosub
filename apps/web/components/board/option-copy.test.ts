import type { GameState, ProGame } from "@injurysub/espn";
import { describe, expect, it } from "vitest";
import type { BoardEdit, BoardOption } from "../../lib/server/board";
import {
  gameDays,
  keepingSentence,
  optionGain,
  optionGames,
  optionLabel,
  optionMeta,
  optionNotes,
  worthBar,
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
  value: { worth: null, gain: null },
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

  it("says why an option isn't valid, and warns about points and games that won't count", () => {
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
    ).toEqual([{ kind: "taken", text: "−5.7 scored before you ask won't count" }]);
  });
});

describe("optionLabel", () => {
  it("speaks the full name and where the option goes", () => {
    expect(optionLabel(option({}), "now", "Sam")).toBe("Keegan Murray, ready now");
    expect(optionLabel(option({}), "approval", "Sam")).toBe(
      "Keegan Murray, ready once Sam approves"
    );
    expect(optionLabel(option({}), "commissioner", "Sam")).toBe("Keegan Murray, Sam decides");
    const gains = [12.4, -47, 0.3].map((gain) =>
      optionLabel(option({ value: { worth: 50, gain } }), "now", "Sam")
    );
    expect(gains).toEqual([
      "Keegan Murray, ready now, worth about 12 more than keeping him",
      "Keegan Murray, ready now, worth about 47 less than keeping him",
      "Keegan Murray, ready now, worth about the same as keeping him",
    ]);
  });
});

describe("what an option is worth", () => {
  const keeping = { total: 71, soFar: 8.2, gamesLeft: 2, seasonAverage: 31.4 };
  const worth = (value: BoardOption["value"]) => option({ value });

  it("says the gain against keeping in whole points, signed, none where it can't be told", () => {
    expect(optionGain(worth({ worth: 83.4, gain: 12.4 }))).toEqual({ text: "+12", better: true });
    expect(optionGain(worth({ worth: 24, gain: -47 }))).toEqual({ text: "−47", better: false });
    expect(optionGain(worth({ worth: 71, gain: -0.4 }))).toEqual({ text: "0", better: false });
    expect(optionGain(worth({ worth: null, gain: null }))).toBeNull();
  });

  it("draws every bar on one scale, the best of them all filling it", () => {
    const best = worth({ worth: 100, gain: 29 });
    const half = worth({ worth: 50, gain: -21 });

    expect(worthBar(half, [best, half], keeping)).toEqual({ share: 0.5, keeping: 0.71 });
    expect(worthBar(half, [half], keeping)).toEqual({ share: 50 / 71, keeping: 1 });
    expect(worthBar(half, [best, half], null)).toEqual({ share: 0.5, keeping: null });
    expect(worthBar(worth({ worth: null, gain: null }), [best], keeping)).toBeNull();
    expect(worthBar(worth({ worth: 0, gain: 0 }), [worth({ worth: 0, gain: 0 })], null)).toBeNull();
  });

  it("says what keeping him is worth, the estimate first", () => {
    expect(keepingSentence(keeping)).toBe(
      "By season averages, keeping him is worth about 71: 8.2 so far, plus 2 games at 31.4."
    );
    expect(keepingSentence({ ...keeping, soFar: 0, total: 31.4, gamesLeft: 1 })).toBe(
      "By season averages, keeping him is worth about 31: 1 game at 31.4."
    );
    // OUT, suspended or done for the week: what he has is all there is.
    expect(keepingSentence({ ...keeping, gamesLeft: 0, total: 8.2 })).toBe(
      "By season averages. Keeping him is worth the 8.2 he has."
    );
    expect(keepingSentence({ ...keeping, gamesLeft: 0, soFar: 0, total: 0 })).toBe(
      "By season averages. Keeping him is worth nothing."
    );
    expect(keepingSentence(null)).toBeNull();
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

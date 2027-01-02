import { shortNames } from "@injurysub/domain";
import type { GameState, ProGame } from "@injurysub/espn";
import { describe, expect, it } from "vitest";
import type { BoardEdit, BoardOption } from "../../lib/server/board";
import {
  gameDays,
  optionLabel,
  optionLive,
  optionMeta,
  optionNote,
  optionStats,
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

const short = shortNames([
  ...["Joel Embiid", "Bam Adebayo", "Lauri Markkanen", "Coby White", "Keegan Murray"],
  ...["Baba Miller", "Brandon Miller"],
]);

describe("optionNote", () => {
  it("says nothing for a direct swap, and the open slot he takes", () => {
    expect(optionNote(option({}), short)).toBeNull();
    const open = edit([
      ["Joel Embiid", "C", "BE"],
      ["Keegan Murray", "BE", "UTIL"],
    ]);
    expect(optionNote(option({ edit: open }), short)).toEqual({
      kind: "move",
      text: "Takes the open UTIL.",
    });
  });

  it("says where each other starter goes, then him", () => {
    const twoMoves = edit([
      ["Joel Embiid", "C", "BE"],
      ["Bam Adebayo", "F/C", "C"],
      ["Lauri Markkanen", "F", "F/C"],
      ["Coby White", "BE", "F"],
    ]);

    expect(optionNote(option({ edit: twoMoves }), short)).toEqual({
      kind: "move",
      text: "Adebayo to C, Markkanen to F/C, White to F",
    });
  });

  it("names a player whole when a teammate shares his surname", () => {
    const oneMove = edit([
      ["Joel Embiid", "F", "BE"],
      ["Baba Miller", "F/C", "F"],
      ["Keegan Murray", "BE", "F/C"],
    ]);

    expect(optionNote(option({ edit: oneMove }), short)?.text).toBe(
      "Baba Miller to F, Murray to F/C"
    );
  });

  it("says why an option isn't valid", () => {
    const notValid = (fields: Partial<BoardOption>) =>
      optionNote(option({ status: "not_valid", edit: null, ...fields }), short);

    expect(notValid({ reason: "taken", takenFor: "Joel Embiid" })).toEqual({
      kind: "stop",
      text: "Named in your request for Embiid, still in progress.",
    });
    expect(notValid({ reason: "no_valid_lineup" })).toEqual({
      kind: "stop",
      text: "No legal lineup with him in it.",
    });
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
  const today: ProGame = {
    ...{ scoringPeriodId: 8, date: "2026-10-28T02:00:00.000Z" },
    ...{ opponentProTeamId: 2, opponent: "BOS", home: true },
  };
  const friday = { ...today, scoringPeriodId: 11, date: "2026-10-31T00:30:00.000Z" };
  const live: GameState = {
    ...{ homeProTeamId: 23, awayProTeamId: 2, tip: today.date, phase: "live", period: 3 },
  };

  it("says his team and positions, and his status when he may not play", () => {
    expect(optionMeta(option({}))).toBe("SAC · SF/PF");
    const statuses = (["OUT", "SUSPENSION", "DAY_TO_DAY"] as const).map((designation) =>
      optionMeta(option({ designation }))
    );
    expect(statuses).toEqual([
      "SAC · SF/PF · OUT",
      "SAC · SF/PF · suspended",
      "SAC · SF/PF · day-to-day",
    ]);
  });

  it("says his game only while it's on", () => {
    expect(optionLive(option({ todaysGame: today, gameState: live }), PT)).toBe("Live, Q3 vs BOS");
    expect(optionLive(option({ todaysGame: today }), PT)).toBeNull();
    expect(optionLive(option({}), PT)).toBeNull();
  });

  it("gives his numbers: the average, the games left by day, what won't count, the projection", () => {
    const scored = { warnings: ["already_scored" as const], weekPoints: 38.7 };
    const one = { gamesLeft: 1, upcomingGames: [friday], projected: 34.3 };

    expect(optionStats(option({ ...scored, ...one }), PT)).toEqual({
      ...{ seasonAverage: "31.2", gamesLeft: "1", gameDays: "Fri" },
      ...{ wontCount: "38.7", projected: "34" },
    });
    const none = option({ gamesLeft: 0, seasonAveragePoints: null, projected: 0 });
    expect(optionStats(none, PT)).toEqual({
      ...{ seasonAverage: "—", gamesLeft: "0", gameDays: "" },
      ...{ wontCount: null, projected: "0" },
    });
    expect(projectionText(null)).toBeNull();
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

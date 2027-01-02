import type { GameState, ProGame } from "@injurysub/espn";
import { describe, expect, it } from "vitest";
import type { StarterDay } from "../../lib/server/board";
import {
  commissionerWord,
  dayChangeNote,
  gameText,
  keepFrom,
  noTeamCopy,
  playoffsSentence,
  readyGroupLabel,
  requestPill,
  scoreLineWeek,
  sideToday,
  signedPoints,
  starterDayCell,
  uncountedText,
  weekLabel,
} from "./board-copy";

const PT = "America/Los_Angeles";
const ET = "America/New_York";

const game = (fields: Partial<ProGame> = {}): ProGame => ({
  scoringPeriodId: 8,
  date: "2026-10-28T02:00:00.000Z",
  opponentProTeamId: 23,
  opponent: "SAC",
  home: true,
  ...fields,
});

const state = (fields: Partial<GameState>): GameState => ({
  homeProTeamId: 9,
  awayProTeamId: 23,
  tip: "2026-10-28T02:00:00.000Z",
  phase: "scheduled",
  period: 0,
  ...fields,
});

describe("commissionerWord", () => {
  it("names the commissioner by first name, else says the commissioner, capitalised to start a sentence", () => {
    expect(commissionerWord("Sam Lee")).toBe("Sam");
    expect(commissionerWord(null)).toBe("the commissioner");
    expect(commissionerWord(null, true)).toBe("The commissioner");
    expect(commissionerWord("  ")).toBe("the commissioner");
  });
});

describe("weekLabel", () => {
  it("says the week by number and its Monday to Sunday, and a playoff week as such", () => {
    const week = {
      matchupPeriodId: 4,
      playoffs: false,
      firstDate: "2026-11-09",
      lastDate: "2026-11-15",
    };

    expect(weekLabel(week)).toBe("Week 4 · Mon Nov 9 – Sun Nov 15");
    expect(weekLabel({ ...week, matchupPeriodId: 19, playoffs: true })).toBe(
      "Playoffs · Week 19 · Mon Nov 9 – Sun Nov 15"
    );
    expect(weekLabel({ ...week, firstDate: null })).toBe("Week 4");
  });
});

describe("sideToday", () => {
  it("labels today's points as live, plain when the read is stale, and none before any game", () => {
    expect(sideToday({ livePoints: 110.5 }, { stale: false, beforeFirstGame: false })).toBe(
      "+110.5 today, live"
    );
    expect(sideToday({ livePoints: 71 }, { stale: true, beforeFirstGame: false })).toBe(
      "+71.0 today"
    );
    expect(
      sideToday({ livePoints: null }, { stale: false, beforeFirstGame: false })
    ).toBeUndefined();
    expect(sideToday({ livePoints: null }, { stale: false, beforeFirstGame: true })).toBe(
      "No games yet"
    );
  });
});

describe("the team's head", () => {
  it("says in a playoff week who settles every request, while one can be made", () => {
    const sentence = (fields: { playoffs: boolean; closed: boolean }) =>
      playoffsSentence(fields, "Sam");

    expect(sentence({ playoffs: true, closed: false })).toBe(
      "In playoff weeks Sam settles every request. You can still ask."
    );
    expect(sentence({ playoffs: true, closed: true })).toBeNull();
    expect(sentence({ playoffs: false, closed: false })).toBeNull();
  });

  it("names the week and the opponent over the score, or a bye", () => {
    const week = { matchupPeriodId: 4, playoffs: false };

    expect(scoreLineWeek(week, "Rivals")).toBe("Week 4 vs Rivals");
    expect(scoreLineWeek({ matchupPeriodId: 19, playoffs: true }, null)).toBe(
      "Playoffs · Week 19 · bye"
    );
  });
});

describe("a starter's card", () => {
  const day = (fields: Partial<StarterDay> = {}): StarterDay => ({
    scoringPeriodId: 8,
    date: "2026-10-27",
    countedTenths: null,
    scoredTenths: null,
    game: null,
    ...fields,
  });
  const at = { today: 9, unknown: false };

  it("gives each day what it counted for, else his game to come, else nothing", () => {
    expect(starterDayCell(day({ countedTenths: 82, scoredTenths: 82 }), at)).toEqual({
      day: "Tue",
      text: "8.2",
      kind: "counted",
      today: false,
    });
    expect(starterDayCell(day({ scoringPeriodId: 9, game: game() }), at)).toMatchObject({
      text: "SAC",
      kind: "to-come",
      today: true,
    });
    expect(starterDayCell(day({ game: { ...game(), home: false } }), at).text).toBe("@SAC");
    expect(starterDayCell(day(), at)).toMatchObject({ text: "–", kind: "none" });
  });

  it("says a day he played on the bench counted for nothing, unless his points are unknown", () => {
    expect(starterDayCell(day({ scoredTenths: 270 }), at).text).toBe("BN");
    expect(starterDayCell(day({ scoredTenths: 270 }), { ...at, unknown: true }).text).toBe("—");
  });

  it("says which of his points didn't count: on the bench, or through earlier swaps", () => {
    const counted = day({ scoringPeriodId: 7, scoredTenths: 200, countedTenths: 200 });
    const benched = day({ scoredTenths: 270 });
    // Brought back after a swap gave his points up, or swapped in with points already that day.
    const givenUp = day({ scoredTenths: 404, countedTenths: 0 });
    const text = (days: StarterDay[], forfeitTenths: number | null = 0) =>
      uncountedText({ days, forfeitTenths });

    expect(text([counted, benched])).toBe("27.0 on your bench didn't count.");
    expect(text([givenUp])).toBe("40.4 didn't count because of earlier swaps.");
    expect(text([givenUp, benched])).toBe("67.4 didn't count because of earlier swaps.");
    expect(text([counted, day()])).toBeNull();
    expect(text([benched], null)).toBeNull();
  });

  it("says what keeping him projects from: his points, a live game's rest, his games left", () => {
    const starter = {
      ...{ forfeitTenths: 473, designation: "ACTIVE" as const, gameState: null },
      ...{ gamesLeft: 2, seasonAveragePoints: 24.3, days: [day({ scoringPeriodId: 9 })] },
    };
    const from = (fields: Partial<Parameters<typeof keepFrom>[0]>) =>
      keepFrom({ ...starter, ...fields }, 9);
    const live = state({ phase: "live", period: 2 });

    expect(from({})).toBe("47.3 so far + 2 games at 24.3");
    expect(from({ gamesLeft: 1 })).toBe("47.3 so far + 1 game at 24.3");
    expect(from({ gamesLeft: 0 })).toBe("47.3 so far, no games left");
    // Under way, his points in it among those so far, or none yet and it still counted as left.
    const started = [day({ scoringPeriodId: 9, scoredTenths: 60, countedTenths: 60 })];
    expect(from({ gameState: live, days: started })).toBe(
      "47.3 so far + the rest of this game + 2 games at 24.3"
    );
    expect(from({ gameState: live })).toBe("47.3 so far + the rest of this game + 1 game at 24.3");
    expect(from({ designation: "OUT" })).toBe("47.3 so far, OUT");
    expect(from({ designation: "SUSPENSION" })).toBe("47.3 so far, suspended");
  });
});

describe("gameText", () => {
  it("gives today's game its state, quarter included", () => {
    const today = game();

    expect(
      gameText(
        { todaysGame: today, nextGame: today, gameState: state({ phase: "live", period: 3 }) },
        PT
      )
    ).toEqual({
      text: "Live, Q3 vs SAC",
      live: true,
    });
    expect(
      gameText(
        { todaysGame: today, nextGame: today, gameState: state({ phase: "live", period: 5 }) },
        PT
      ).text
    ).toBe("Live, OT vs SAC");
    expect(
      gameText(
        {
          todaysGame: { ...today, home: false },
          nextGame: null,
          gameState: state({ phase: "final" }),
        },
        PT
      )
    ).toEqual({ text: "Final @ SAC", live: false });
  });

  it("falls back to the tip time when its state isn't read or the game hasn't started", () => {
    const today = game();

    expect(gameText({ todaysGame: today, nextGame: today, gameState: null }, PT)).toEqual({
      text: "7:00 PM PT vs SAC",
      live: false,
    });
    expect(gameText({ todaysGame: today, nextGame: today, gameState: null }, ET).text).toBe(
      "10:00 PM ET vs SAC"
    );
  });

  it("names the next game's weekday when there's none today, and says when none is left", () => {
    expect(
      gameText(
        { todaysGame: null, nextGame: game({ date: "2026-10-30T02:00:00.000Z" }), gameState: null },
        PT
      )
    ).toEqual({
      text: "next Thu",
      live: false,
    });
    expect(gameText({ todaysGame: null, nextGame: null, gameState: null }, PT)).toEqual({
      text: "No games left",
      live: false,
    });
  });
});

describe("signedPoints", () => {
  it("writes an amount with its sign, and a dash for none", () => {
    expect(signedPoints(-878)).toBe("−87.8");
    expect(signedPoints(51)).toBe("+5.1");
    expect(signedPoints(null)).toBe("—");
  });
});

describe("readyGroupLabel", () => {
  it("says who makes the swap, as the league's mode routes it", () => {
    expect(readyGroupLabel("now", "Sam")).toBe("Ready now");
    expect(readyGroupLabel("approval", "Sam")).toBe("Ready once Sam approves");
    expect(readyGroupLabel("commissioner", "Sam")).toBe("Sam makes it");
  });
});

describe("requestPill", () => {
  it("gives every request status the canvas's word and kind, the commissioner named", () => {
    expect(requestPill("queued", "Sam")).toEqual({ kind: "in-line", word: "In line" });
    expect(requestPill("executing", "Sam")).toEqual({ kind: "in-progress", word: "In progress" });
    expect(requestPill("awaiting_approval", "Sam")).toEqual({
      kind: "waiting",
      word: "Waiting for Sam",
    });
    expect(requestPill("needs_review", "Sam")).toEqual({
      kind: "waiting",
      word: "Waiting for Sam",
    });
    expect(requestPill("completed", "Sam")).toEqual({ kind: "done", word: "Done" });
    expect(requestPill("completed_manually", "Sam")).toEqual({
      kind: "done",
      word: "Settled by hand",
    });
    expect(requestPill("rejected", "Sam")).toEqual({ kind: "stopped", word: "Rejected" });
    expect(requestPill("refused", "Sam")).toEqual({ kind: "stopped", word: "Refused" });
    expect(requestPill("withdrawn", "Sam")).toEqual({ kind: "undone", word: "Withdrawn" });
    expect(requestPill("reversed", "Sam")).toEqual({ kind: "undone", word: "Reversed" });
    expect(requestPill("needs_review", "the commissioner")).toEqual({
      kind: "waiting",
      word: "Waiting for the commissioner",
    });
  });
});

describe("noTeamCopy", () => {
  it("says why there's no team to show, never calling InjurySub's outage ESPN's", () => {
    expect(noTeamCopy("credentials_rejected", "Sam")).toEqual({
      title: "Can't read ESPN",
      sentence:
        "ESPN refused the league's cookie; Sam knows. No new requests until it's renewed; earlier ones wait. Starter ruled OUT? Text Sam; they can file it with the time you asked.",
      retry: false,
    });
    expect(noTeamCopy("not_connected", "Sam")).toEqual({
      title: "No ESPN cookie yet",
      sentence: "Sam adds it before requests open.",
      retry: false,
    });
    expect(noTeamCopy("worker_down", "Sam")).toEqual({
      title: "Can't load your team right now",
      sentence:
        "Requests in line wait. Starter ruled OUT? Text Sam; they can file it with the time you asked.",
      retry: true,
    });
    expect(noTeamCopy("unavailable", "Sam")).toEqual({
      title: "Can't reach ESPN right now",
      sentence: "Starter ruled OUT? Text Sam; they can file it with the time you asked.",
      retry: true,
    });
    expect(noTeamCopy("no_team", null)).toEqual({
      title: "No team yet",
      sentence: "Ask the commissioner to set your team.",
      retry: false,
    });
    expect(noTeamCopy("season_over", "Sam")).toMatchObject({ title: "Season over", sentence: "" });
    expect(noTeamCopy("database_down", "Sam").title).toBe("Can't load InjurySub right now");
  });
});

describe("dayChangeNote", () => {
  it("says when ESPN's day ends in the reader's zone, midnight in Pacific", () => {
    const evening = new Date("2026-11-16T05:00:00.000Z");

    expect(dayChangeNote(evening, PT)).toBe(
      "ESPN's day ends at midnight PT; it can still correct stats after that."
    );
    expect(dayChangeNote(evening, ET)).toBe(
      "ESPN's day ends at 3:00 AM ET; it can still correct stats after that."
    );
  });
});

import { readLeagueSettings, writeLeagueSettings } from "@injurysub/db";
import { planLineupEdit } from "@injurysub/domain";
import {
  createEspnReadClient,
  EspnError,
  type EspnErrorCode,
  type GameState,
  type GameStatesRead,
  type MatchupSide,
  type ScenarioName,
  type TeamWeekRead,
} from "@injurysub/espn";
import { describe, expect } from "vitest";
import {
  type BoardRosterRow,
  type BoardStarter,
  forgetLastReads,
  loadTeamBoard,
  type TeamBoard,
} from "./board";
import { createWebDatabaseConnection } from "./db";
import {
  insertInventedRequest,
  insertInventedUser,
  setRefusingWebEspn,
  setWebEspn,
  type TeamWeekChange,
  webDbTest,
  withEligibleSlots,
  withLine,
} from "./test-support";

// Team 1 in the scenarios: Damian Lillard (6606) is the OUT guard, Jayson Tatum (4065648) the
// second OUT starter, on day 8 of matchup 2 (days 7-13); the bench is Zach Edey (4600663), Day'Ron
// Sharpe (4432194), Jeremiah Fears (5144091) and Pelle Larsson (4601025); IR holds Keegan Murray
// (4594327) and Jalen Suggs (4432165), both OUT.
const LILLARD = 6606;
const TATUM = 4065648;
const EDEY = 4600663;
const LARSSON = 4601025;
const FEARS = 5144091;
// A guard at UTIL: a center from the bench takes his UTIL once he moves to Lillard's G.
const UTIL_GUARD = 4900671;
const BENCH = [EDEY, 4432194, FEARS, 4601025];
const IR = [4594327, 4432165];

type ReadChange = TeamWeekChange;

function webEspnFor(espn: Parameters<typeof setWebEspn>[0], change?: ReadChange): void {
  setWebEspn(espn, change);
}

function scripted(scenario: ScenarioName, change?: ReadChange): void {
  setWebEspn(createEspnReadClient({ mode: "scripted", scenario }), change);
}

function refusingWith(code: EspnErrorCode): void {
  setRefusingWebEspn(code);
}

function boardOf(result: TeamBoard): Extract<TeamBoard, { status: "board" }> {
  if (result.status !== "board") throw new Error(`expected a board, got ${result.status}`);
  return result;
}

function starter(board: Extract<TeamBoard, { status: "board" }>, playerId: number): BoardStarter {
  const found = board.starters.find((each) => each.playerId === playerId);
  if (found === undefined) throw new Error(`no starter ${playerId} on the board`);
  return found;
}

// The starters ESPN lists under a designation, in slot order.
function listedAs(board: Extract<TeamBoard, { status: "board" }>, designation: string): number[] {
  return board.starters
    .filter((each) => each.designation === designation)
    .map((each) => each.playerId);
}

// One bench player with no game this week.
function withoutGames(playerId: number): ReadChange {
  return (read) => ({
    ...read,
    players: read.players.map((player) =>
      player.playerId === playerId ? { ...player, gamesLeft: 0, weekGames: [] } : player
    ),
  });
}

// One bench player with a line on the week's first day, benched.
function withBenchLine(playerId: number, fantasyPoints: number): ReadChange {
  const line = {
    fantasyPoints,
    points: 0,
    rebounds: 0,
    assists: 0,
    steals: 0,
    blocks: 0,
    turnovers: 0,
  };
  return (read) => ({
    ...read,
    days: read.days.map((day) =>
      day.scoringPeriodId !== 7
        ? day
        : {
            ...day,
            players: day.players.map((each) =>
              each.playerId === playerId ? { ...each, active: false, line } : each
            ),
          }
    ),
  });
}

// The UTIL guard able to play forward only: a center then fits Lillard's G only once a UTIL
// starter moves to F and a guard-eligible forward moves to G (two moves).
const utilGuardForwardOnly = withEligibleSlots(UTIL_GUARD, ["SF", "F", "UTIL", "BE", "IR"]);

// One bench player whom no starting slot can take.
function withBenchPlayerUnplaceable(playerId: number): ReadChange {
  return (read) => ({
    ...read,
    lineup: {
      ...read.lineup,
      bench: read.lineup.bench.map((slot) =>
        slot.player?.playerId === playerId
          ? { ...slot, player: { ...slot.player, eligibleSlots: ["BE", "IR"] } }
          : slot
      ),
    },
  });
}

// Day 8's games in the recordings, all on 2026-10-27 Pacific: Lillard's POR at LAL (03:00Z, the
// next UTC day) and Day'Ron Sharpe's BKN at BOS (23:30Z). No other bench player plays that day.
const SHARPE = 4432194;
const POR_AT_LAL: GameState = {
  homeProTeamId: 13,
  awayProTeamId: 22,
  tip: "2026-10-28T03:00:00.000Z",
  phase: "scheduled",
  period: 0,
};
const BKN_AT_BOS: GameState = {
  homeProTeamId: 2,
  awayProTeamId: 17,
  tip: "2026-10-27T23:30:00.000Z",
  phase: "live",
  period: 3,
};

// The one-out-starter scenario, its game states answering `answer` and keeping each day asked.
function scriptedWithGameStates(
  answer: () => Promise<readonly GameState[]>,
  change?: ReadChange
): number[] {
  const asked: number[] = [];
  const espn = createEspnReadClient({ mode: "scripted", scenario: "one-out-starter" });
  setWebEspn(
    {
      ...espn,
      getGameStates: async (scoringPeriodId): Promise<GameStatesRead> => {
        asked.push(scoringPeriodId);
        return {
          meta: { source: "live", readAt: "2026-10-28T01:00:00.000Z" },
          scoringPeriodId,
          games: await answer(),
        };
      },
    },
    change
  );
  return asked;
}

function option(board: Extract<TeamBoard, { status: "board" }>, playerId: number) {
  const found = starter(board, LILLARD).options.find((each) => each.playerId === playerId);
  if (found === undefined) throw new Error(`no option ${playerId} for Lillard`);
  return found;
}

// Every game state on the board, by player: the starters' and their options'.
function gameStatesOn(board: Extract<TeamBoard, { status: "board" }>) {
  return board.starters.flatMap((each) => [
    [each.playerId, each.gameState] as const,
    ...each.options.map((choice) => [choice.playerId, choice.gameState] as const),
  ]);
}

describe("loadTeamBoard: game states", () => {
  webDbTest("asks for the game states once, of ESPN's today", async () => {
    const asked = scriptedWithGameStates(async () => []);

    await loadTeamBoard({ teamId: 1, revealAll: true });

    expect(asked).toEqual([8]);
  });

  webDbTest(
    "gives each player whose game is today that game's state, and others none",
    async () => {
      scriptedWithGameStates(async () => [POR_AT_LAL, BKN_AT_BOS]);

      const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: true }));

      expect(starter(board, LILLARD).gameState).toEqual(POR_AT_LAL);
      expect(option(board, SHARPE).gameState).toEqual(BKN_AT_BOS);
      expect(option(board, EDEY).gameState).toBeNull();
    }
  );

  // FM-BOARD-9: when the game state can't be read, the board shows tip times and no live state,
  // and nothing else on it changes.
  webDbTest.for(["not_recorded", "espn_unavailable", "worker_unreachable"] as const)(
    "shows no game state when the read fails with %s, and nothing else changes",
    async (code, { webLog }) => {
      scriptedWithGameStates(async () => []);
      const unread = boardOf(await loadTeamBoard({ teamId: 1, revealAll: true }));
      scriptedWithGameStates(async () => Promise.reject(new EspnError(code, "invented refusal")));

      const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: true }));

      expect(gameStatesOn(board).filter(([, state]) => state !== null)).toEqual([]);
      expect({ ...board, readAt: "read time" }).toEqual({ ...unread, readAt: "read time" });
      expect(webLog.events()).toContainEqual(
        expect.objectContaining({ event: "web.board.game_states_unread", code })
      );
    }
  );

  webDbTest("asks nothing when none of the team's players plays today", async () => {
    const asked = scriptedWithGameStates(
      async () => [POR_AT_LAL, BKN_AT_BOS],
      (read) => ({
        ...read,
        players: read.players.map((player) => ({
          ...player,
          weekGames: player.weekGames.filter(
            (game) => game.scoringPeriodId !== read.week.todayScoringPeriodId
          ),
        })),
      })
    );

    const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: true }));

    expect(asked).toEqual([]);
    expect(gameStatesOn(board).filter(([, state]) => state !== null)).toEqual([]);
  });
});

describe("loadTeamBoard", () => {
  webDbTest("lists the team's OUT starter with his week and what a sub would forfeit", async () => {
    scripted("one-out-starter");

    const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));

    expect(listedAs(board, "OUT")).toEqual([LILLARD]);
    expect(listedAs(board, "SUSPENSION")).toEqual([]);
    const lillard = starter(board, LILLARD);
    expect(lillard).toMatchObject({
      name: "Damian Lillard",
      proTeam: expect.any(String),
      position: "PG",
      slot: "G",
      designation: "OUT",
      request: null,
    });
    expect(lillard.weekToDate).toMatchObject({ fantasyPoints: expect.any(Number) });
    expect(lillard.forfeitTenths).toBeGreaterThanOrEqual(0);
    expect(board.readAt).toEqual(expect.any(String));
  });

  webDbTest("offers the bench, never IR, with Ready now first and each one's week", async () => {
    scripted("one-out-starter");

    const { options } = starter(
      boardOf(await loadTeamBoard({ teamId: 1, revealAll: true })),
      LILLARD
    );

    expect(options.map((option) => option.playerId).sort()).toEqual([...BENCH].sort());
    expect(options.some((option) => IR.includes(option.playerId))).toBe(false);
    const ranks = { ready_now: 0, not_valid: 1 } as const;
    const statusRanks = options.map((option) => ranks[option.status]);
    expect(statusRanks).toEqual([...statusRanks].sort((a, b) => a - b));
    const fears = options.find((option) => option.playerId === FEARS);
    expect(fears).toMatchObject({ status: "ready_now", reason: null });
    expect(fears).toMatchObject({
      proTeam: expect.any(String),
      gamesLeft: 3,
      nextGame: { date: "2026-10-29T00:00:00.000Z" },
      seasonAveragePoints: expect.any(Number),
    });
    expect(fears?.lineup?.find((slot) => slot.playerId === FEARS)).toMatchObject({
      slot: "G",
      name: "Jeremiah Fears",
    });
    expect(fears?.lineup?.some((slot) => slot.playerId === LILLARD)).toBe(false);
  });

  webDbTest(
    "offers an option that moves two other starters as Ready now, naming both moves",
    async () => {
      scripted("one-out-starter", utilGuardForwardOnly);

      const { options } = starter(
        boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })),
        LILLARD
      );

      expect(options.find((option) => option.playerId === EDEY)).toMatchObject({
        status: "ready_now",
        reason: null,
        edit: {
          items: [
            { playerId: LILLARD, fromSlot: "G", toSlot: "BE" },
            { fromSlot: "F", toSlot: "G", name: expect.any(String) },
            { fromSlot: "UTIL", toSlot: "F", name: expect.any(String) },
            { playerId: EDEY, fromSlot: "BE", toSlot: "UTIL" },
          ],
          movedStarters: 2,
        },
      });
    }
  );

  webDbTest("offers a one-move rearrangement as Ready now, naming its move", async () => {
    scripted("one-out-starter");

    const { options } = starter(
      boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })),
      LILLARD
    );

    expect(options.find((option) => option.playerId === EDEY)).toMatchObject({
      status: "ready_now",
      reason: null,
      edit: {
        items: [
          { playerId: LILLARD, name: "Damian Lillard", fromSlot: "G", toSlot: "BE" },
          { playerId: UTIL_GUARD, name: expect.any(String), fromSlot: "UTIL", toSlot: "G" },
          { playerId: EDEY, name: "Zach Edey", fromSlot: "BE", toSlot: "UTIL" },
        ],
        movedStarters: 1,
      },
    });
  });

  webDbTest(
    "offers each option as Ready now, whether it moves no, one or two other starters",
    async () => {
      const movedStarters = new Set<number>();
      for (const change of [undefined, utilGuardForwardOnly]) {
        scripted("one-out-starter", change);
        const raw = await createEspnReadClient({
          mode: "scripted",
          scenario: "one-out-starter",
        }).getTeamWeek(1);
        const read = change === undefined ? raw : change(raw);
        const { options } = starter(
          boardOf(await loadTeamBoard({ teamId: 1, revealAll: true })),
          LILLARD
        );

        for (const option of options) {
          const edit = planLineupEdit({
            lineup: read.lineup,
            injuredPlayerId: LILLARD,
            replacementPlayerId: option.playerId,
          });
          if (edit === null) throw new Error(`no edit for ${option.playerId}`);
          movedStarters.add(edit.movedStarters);
          expect(option.status).toBe("ready_now");
        }
      }
      expect([...movedStarters].sort()).toEqual([0, 1, 2]);
    }
  );

  webDbTest("hides Not valid options until every bench player is asked for", async () => {
    scripted("one-out-starter", withBenchPlayerUnplaceable(EDEY));

    const hidden = starter(boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })), LILLARD);
    const shown = starter(boardOf(await loadTeamBoard({ teamId: 1, revealAll: true })), LILLARD);

    expect(hidden.options.some((option) => option.playerId === EDEY)).toBe(false);
    expect(hidden.hiddenOptionCount).toBe(1);
    expect(shown.options.at(-1)).toMatchObject({
      playerId: EDEY,
      status: "not_valid",
      reason: "no_valid_lineup",
      lineup: null,
    });
  });

  webDbTest("warns, without refusing, about a replacement with no games left", async () => {
    scripted("one-out-starter", withoutGames(FEARS));

    const { options } = starter(
      boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })),
      LILLARD
    );

    expect(options.find((option) => option.playerId === FEARS)).toMatchObject({
      status: "ready_now",
      warnings: ["no_games_left"],
    });
  });

  webDbTest("warns, without refusing, about a replacement who has scored this week", async () => {
    scripted("one-out-starter", withBenchLine(FEARS, 12.4));

    const { options } = starter(
      boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })),
      LILLARD
    );

    expect(options.find((option) => option.playerId === FEARS)).toMatchObject({
      status: "ready_now",
      warnings: ["already_scored"],
    });
  });

  webDbTest("offers every starter's options, in slot order, though none is OUT", async () => {
    const espn = createEspnReadClient({ mode: "stub" });
    webEspnFor(espn);
    const { lineup } = await espn.getTeamWeek(1);

    const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));

    expect(listedAs(board, "OUT")).toEqual([]);
    expect(board.starters.map((each) => each.playerId)).toEqual(
      lineup.starters.flatMap(({ player }) => (player === null ? [] : [player.playerId]))
    );
    for (const each of board.starters) expect(each.optionCounts.readyNow).toBeGreaterThan(0);
  });

  webDbTest("handles each of two OUT starters on its own", async () => {
    scripted("two-out-starters");

    const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));

    expect(listedAs(board, "OUT")).toEqual([LILLARD, TATUM]);
    for (const id of [LILLARD, TATUM]) {
      expect(starter(board, id).options.length).toBeGreaterThan(0);
    }
  });

  webDbTest("lists a suspended starter apart, his options like any other's", async () => {
    scripted("suspended-starter");

    const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));

    expect(listedAs(board, "SUSPENSION")).toEqual([LILLARD]);
    const lillard = starter(board, LILLARD);
    expect(lillard.designation).toBe("SUSPENSION");
    expect(lillard.options.length).toBeGreaterThan(0);
    for (const option of lillard.options) {
      expect(option).toMatchObject({ status: "ready_now", reason: null });
    }
  });

  webDbTest(
    "shows a starter's request this week instead of options, and marks its replacement taken",
    async ({ database }) => {
      scripted("two-out-starters");
      const requestId = await insertInventedRequest(database.connection.db);

      const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));

      expect(starter(board, LILLARD)).toMatchObject({
        request: { requestId, status: "needs_review", replacementName: "Jeremiah Fears" },
        options: [],
      });
      expect(starter(board, TATUM).options.find((option) => option.playerId === FEARS)).toBe(
        undefined
      );
      const tatumAll = starter(boardOf(await loadTeamBoard({ teamId: 1, revealAll: true })), TATUM);
      expect(tatumAll.options.find((option) => option.playerId === FEARS)).toMatchObject({
        status: "not_valid",
        reason: "taken",
        takenFor: "Damian Lillard",
      });
    }
  );

  for (const status of ["completed", "reversed"] as const) {
    webDbTest(
      `classifies a bench player a ${status} request named like any other bench player`,
      async ({ database }) => {
        scripted("two-out-starters");
        await insertInventedRequest(database.connection.db, { status, reviewReason: null });

        const tatum = starter(boardOf(await loadTeamBoard({ teamId: 1, revealAll: true })), TATUM);

        expect(tatum.options.find((option) => option.playerId === FEARS)).toMatchObject({
          status: "ready_now",
          reason: null,
          takenFor: null,
        });
      }
    );
  }

  for (const status of ["rejected", "completed", "completed_manually", "reversed"] as const) {
    webDbTest(`offers options again once his request is ${status}`, async ({ database }) => {
      scripted("one-out-starter");
      await insertInventedRequest(database.connection.db, { status, reviewReason: null });

      const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));

      expect(starter(board, LILLARD).request).toBeNull();
      expect(starter(board, LILLARD).options.length).toBeGreaterThan(0);
    });
  }

  webDbTest("says ESPN isn't connected yet in none mode", async () => {
    webEspnFor(createEspnReadClient({ mode: "none" }));

    expect(await loadTeamBoard({ teamId: 1, revealAll: false })).toEqual({
      status: "not_connected",
    });
  });

  webDbTest("says the app can't reach ESPN when ESPN refuses its credentials", async () => {
    scripted("credentials-rejected");

    expect(await loadTeamBoard({ teamId: 1, revealAll: false })).toEqual({
      status: "credentials_rejected",
    });
  });

  webDbTest("says InjurySub's own service is down when the worker doesn't answer", async () => {
    refusingWith("worker_unreachable");

    expect(await loadTeamBoard({ teamId: 1, revealAll: false })).toEqual({
      status: "worker_down",
    });
  });

  webDbTest("offers nothing once the season's last week has concluded", async () => {
    scripted("week-concluded");

    expect(await loadTeamBoard({ teamId: 1, revealAll: false })).toEqual({
      status: "season_over",
    });
  });
});

// The read's matchup replaced: team 1 at home or away against team 7.
function withMatchup(
  mine: Partial<MatchupSide>,
  opponent: Partial<MatchupSide> | null,
  home = true
) {
  return (read: TeamWeekRead): TeamWeekRead => {
    const side = (teamId: number, fields: Partial<MatchupSide>): MatchupSide => ({
      teamId,
      score: 0,
      adjustment: 0,
      adjustmentReason: null,
      creditedPlayers: [],
      ...fields,
    });
    const ours = side(1, mine);
    const theirs = opponent === null ? null : side(7, opponent);
    const matchupId = read.matchup?.matchupId ?? 7;
    if (!home && theirs !== null)
      return { ...read, matchup: { matchupId, home: theirs, away: ours } };
    return { ...read, matchup: { matchupId, home: ours, away: theirs } };
  };
}

function withWeek(fields: Partial<TeamWeekRead["week"]>, rest: Partial<TeamWeekRead> = {}) {
  return (read: TeamWeekRead): TeamWeekRead => ({
    ...read,
    ...rest,
    week: { ...read.week, ...fields },
  });
}

// One player's lines this week set to these points by day (active when he started), and none on
// the other days.
function withLines(playerId: number, byDay: Record<number, number>, active = true) {
  const line = (fantasyPoints: number) => ({
    fantasyPoints,
    points: 10,
    rebounds: 2,
    assists: 3,
    steals: 1,
    blocks: 0,
    turnovers: 1,
  });
  return (read: TeamWeekRead): TeamWeekRead => ({
    ...read,
    days: read.days.map((day) => ({
      ...day,
      players: day.players.map((each) => {
        if (each.playerId !== playerId) return each;
        const points = byDay[day.scoringPeriodId];
        return points === undefined
          ? { ...each, line: null }
          : { ...each, active, line: line(points) };
      }),
    })),
  });
}

function both(...changes: ReadChange[]): ReadChange {
  return (read) => changes.reduce((each, change) => change(each), read);
}

function rowOf(rows: readonly BoardRosterRow[], playerId: number): BoardRosterRow {
  const found = rows.find((row) => row.player?.playerId === playerId);
  if (found === undefined) throw new Error(`no row for ${playerId}`);
  return found;
}

describe("loadTeamBoard: the matchup and the week", () => {
  webDbTest(
    "shows the week by number and dates, and each side's name, total and live points",
    async () => {
      for (const home of [true, false]) {
        scripted(
          "one-out-starter",
          withMatchup(
            { score: 412.5, livePoints: 31.2, teamName: "Team One Name" },
            { score: 398.1, livePoints: null, teamName: "Rivals" },
            home
          )
        );

        const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));

        expect(board.week).toMatchObject({
          matchupPeriodId: 2,
          playoffs: false,
          firstDate: "2026-10-26",
          lastDate: "2026-11-01",
          afterLastGame: false,
          beforeFirstGame: false,
          today: 8,
        });
        expect(board.week.days).toHaveLength(7);
        expect(board.week.days[1]).toEqual({ scoringPeriodId: 8, date: "2026-10-27", games: true });
        expect(board.matchup).toEqual({
          mine: { teamId: 1, name: "Team One Name", total: 412.5, livePoints: 31.2 },
          opponent: { teamId: 7, name: "Rivals", total: 398.1, livePoints: null },
        });
      }
    }
  );

  webDbTest(
    "marks a day no NBA team plays, and none when the worker is too old to say",
    async () => {
      const daysWithout = async (change: ReadChange) => {
        scripted("one-out-starter", change);
        const { week } = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));
        return week.days.filter((day) => !day.games).map((day) => day.scoringPeriodId);
      };

      expect(await daysWithout((read) => ({ ...read, gameDays: [7, 8, 12, 13] }))).toEqual([
        9, 10, 11,
      ]);
      expect(await daysWithout((read) => ({ ...read, gameDays: undefined }))).toEqual([]);
    }
  );

  // FS-CHOOSE-6
  webDbTest(
    "offers a healthy starter swapped out earlier this week for another OUT starter",
    async ({ database }) => {
      const { db } = database.connection;
      // Larsson was swapped out earlier this week; ESPN lists him healthy, on the bench.
      await insertInventedRequest(db, {
        status: "completed",
        reviewReason: null,
        lineupState: "verified",
        injuredPlayerId: LARSSON,
        injuredName: "Pelle Larsson",
        replacementPlayerId: 999,
        replacementName: "Invented Starter",
      });
      scripted("one-out-starter");

      const { options } = starter(
        boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })),
        LILLARD
      );

      expect(options.find((option) => option.playerId === LARSSON)).toMatchObject({
        status: "ready_now",
      });
    }
  );

  webDbTest(
    "names the team's own side by its lineup when the read didn't, and an older worker's missing live points as none",
    async () => {
      scripted("one-out-starter", withMatchup({ score: 10 }, { score: 12 }));

      const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));

      expect(board.matchup?.mine).toEqual({
        teamId: 1,
        name: board.teamName,
        total: 10,
        livePoints: null,
      });
      expect(board.matchup?.opponent).toEqual({
        teamId: 7,
        name: null,
        total: 12,
        livePoints: null,
      });
    }
  );

  webDbTest("reads a playoff week, and a side with no opponent as a bye", async () => {
    scripted(
      "one-out-starter",
      both(withWeek({ matchupPeriodId: 19 }), withMatchup({ score: 50 }, null))
    );

    const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));

    expect(board.week.playoffs).toBe(true);
    expect(board.matchup?.opponent).toBeNull();
  });

  webDbTest(
    "says the week's last game has ended once ESPN's day is the last and its latest tip is long past",
    async () => {
      const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
      scripted(
        "one-out-starter",
        withWeek({ todayScoringPeriodId: 13 }, { lastDayLatestTipAt: hoursAgo(5) })
      );
      expect(boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })).week.afterLastGame).toBe(
        true
      );

      scripted(
        "one-out-starter",
        withWeek({ todayScoringPeriodId: 13 }, { lastDayLatestTipAt: hoursAgo(1) })
      );
      expect(boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })).week.afterLastGame).toBe(
        false
      );
    }
  );
});

describe("loadTeamBoard: the roster", () => {
  webDbTest(
    "lists every slot in ESPN's order, each player's week, average, designation and games",
    async () => {
      const read = await createEspnReadClient({
        mode: "scripted",
        scenario: "one-out-starter",
      }).getTeamWeek(1);
      scriptedWithGameStates(async () => [BKN_AT_BOS], withLines(EDEY, { 7: 12.5 }, false));

      const { roster } = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));

      expect(roster.starters.map((row) => row.slot)).toEqual(
        read.lineup.starters.map((slot) => slot.slot)
      );
      expect(roster.bench.map((row) => row.player?.playerId)).toEqual(BENCH);
      expect(roster.injuredReserve.map((row) => row.player?.designation ?? null)).toEqual([
        "OUT",
        "OUT",
        null,
      ]);
      expect(rowOf(roster.starters, LILLARD).player?.designation).toBe("OUT");

      const edey = rowOf(roster.bench, EDEY).player;
      const edeyOutlook = read.players.find((each) => each.playerId === EDEY);
      expect(edey).toMatchObject({
        name: "Zach Edey",
        weekPoints: 12.5,
        nextGame: edeyOutlook?.nextGame,
        todaysGame: null,
        gameState: null,
      });

      const sharpe = rowOf(roster.bench, SHARPE).player;
      expect(sharpe?.gameState).toEqual(BKN_AT_BOS);
      expect(sharpe?.todaysGame?.scoringPeriodId).toBe(8);
    }
  );

  webDbTest(
    "counts a game once he has a line in it or it's over, and as left until then",
    async () => {
      const games = async () => [{ ...POR_AT_LAL, phase: "live" as const, period: 1 }, BKN_AT_BOS];
      scriptedWithGameStates(games, both(withLines(LILLARD, { 7: 30.5, 8: 12 })));
      const playing = boardOf(await loadTeamBoard({ teamId: 1, revealAll: true }));
      scriptedWithGameStates(async () => [{ ...POR_AT_LAL, phase: "final" }]);
      const satOut = boardOf(await loadTeamBoard({ teamId: 1, revealAll: true }));
      scripted("one-out-starter");
      const before = boardOf(await loadTeamBoard({ teamId: 1, revealAll: true }));

      const left = starter(before, LILLARD).gamesLeft;
      expect(starter(before, LILLARD).gamesPlayed).toBe(0);
      expect(starter(playing, LILLARD)).toMatchObject({ gamesPlayed: 2, gamesLeft: left - 1 });
      expect(starter(satOut, LILLARD)).toMatchObject({ gamesPlayed: 0, gamesLeft: left - 1 });
      // A live game he hasn't recorded anything in yet can still count.
      const sharpe = option(playing, SHARPE);
      expect(sharpe.gamesLeft).toBe(option(before, SHARPE).gamesLeft);
      expect(sharpe.upcomingGames).toHaveLength(sharpe.gamesLeft);
      expect(rowOf(playing.roster.starters, LILLARD).player).toMatchObject({
        gamesPlayed: 2,
        gamesLeft: left - 1,
      });
    }
  );

  webDbTest(
    "ranks a starter's options best first by season averages, one with none last, as his card says",
    async () => {
      const unrated: ReadChange = (read) => ({
        ...read,
        players: read.players.map((each) =>
          each.playerId === FEARS ? { ...each, seasonAveragePoints: null } : each
        ),
      });
      scripted("one-out-starter", both(withLine(TATUM, 7, 40.4, true), unrated));

      const tatum = starter(boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })), TATUM);

      const average = tatum.seasonAveragePoints ?? 0;
      const keeping = 40.4 + tatum.gamesLeft * average;
      expect(average).toBeGreaterThan(0);
      expect(tatum.keeping).toBeCloseTo(keeping);
      const projections = tatum.options.map(({ projected }) => projected);
      expect(projections.at(-1)).toBeNull();
      const known = projections.slice(0, -1).map(Number);
      expect(known).toEqual([...known].sort((a, b) => b - a));
    }
  );

  webDbTest(
    "projects what's left of a live game, by its quarter, whether or not he has a line in it",
    async () => {
      const liveBoard = async (change?: ReadChange) => {
        scriptedWithGameStates(async () => [{ ...BKN_AT_BOS, period: 2 }], change);
        return boardOf(await loadTeamBoard({ teamId: 1, revealAll: true }));
      };
      const noLine = option(await liveBoard(), SHARPE);
      const withLineToday = option(await liveBoard(withLine(SHARPE, 8, 12, false)), SHARPE);

      const average = noLine.seasonAveragePoints ?? 0;
      expect(average).toBeGreaterThan(0);
      expect(withLineToday.gamesLeft).toBe(noLine.gamesLeft - 1);
      const left = (withLineToday.gamesLeft + 0.625) * average;
      expect(withLineToday.projected).toBeCloseTo(left);
      expect(noLine.projected).toBeCloseTo(left);
    }
  );

  webDbTest("projects nothing for a bench player who is OUT, and says he is", async () => {
    const isOut: ReadChange = (read) => ({
      ...read,
      lineup: {
        ...read.lineup,
        bench: read.lineup.bench.map((slot) =>
          slot.player?.playerId === SHARPE
            ? { ...slot, player: { ...slot.player, designation: { status: "OUT" as const } } }
            : slot
        ),
      },
    });
    scripted("one-out-starter", isOut);

    const sharpe = option(boardOf(await loadTeamBoard({ teamId: 1, revealAll: true })), SHARPE);

    expect(sharpe.gamesLeft).toBeGreaterThan(0);
    expect(sharpe).toMatchObject({ designation: "OUT", projected: 0 });
  });

  webDbTest("adds the rest of a starter's live game to what keeping him projects to", async () => {
    scriptedWithGameStates(
      async () => [{ ...BKN_AT_BOS, period: 2 }],
      withLine(TATUM, 8, 12.4, true)
    );

    const tatum = starter(boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })), TATUM);

    const soFar = (tatum.forfeitTenths ?? 0) / 10;
    const average = tatum.seasonAveragePoints ?? 0;
    expect(soFar).toBeGreaterThanOrEqual(12.4);
    expect(tatum.keeping).toBeCloseTo(soFar + (tatum.gamesLeft + 0.625) * average);
  });

  webDbTest("gives a starter's week by day: what counted, what didn't, what's left", async () => {
    const counted = withLine(LILLARD, 7, 20.5, false);
    scripted("one-out-starter", counted);

    const { days, forfeitTenths, weekPoints } = starter(
      boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })),
      LILLARD
    );

    expect(days.map((day) => day.scoringPeriodId)).toEqual([7, 8, 9, 10, 11, 12, 13]);
    // He played day 7 on the bench.
    expect(days[0]).toEqual({
      scoringPeriodId: 7,
      date: "2026-10-26",
      countedTenths: null,
      scoredTenths: 205,
      game: null,
    });
    expect(days[1]).toMatchObject({
      countedTenths: null,
      scoredTenths: null,
      game: { opponent: "LAL" },
    });
    expect(forfeitTenths).toBe(0);
    expect(weekPoints).toBe(20.5);
  });

  webDbTest(
    "gives an OUT starter's points by day while he started, and his options counted each way",
    async () => {
      scripted("one-out-starter", both(withLines(LILLARD, { 7: 30.5, 8: 12 })));

      const lillard = starter(
        boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })),
        LILLARD
      );

      expect(lillard.startingDays).toEqual([
        { scoringPeriodId: 7, date: "2026-10-26", points: 30.5 },
        { scoringPeriodId: 8, date: "2026-10-27", points: 12 },
      ]);
      const { readyNow, notValid } = lillard.optionCounts;
      expect(readyNow + notValid).toBe(BENCH.length);
      expect(readyNow).toBe(lillard.options.filter((each) => each.status === "ready_now").length);
    }
  );

  webDbTest(
    "shows a starter's request with its amount and when it was asked",
    async ({ database }) => {
      scripted("one-out-starter");
      const filedAt = new Date("2026-10-28T01:00:00.000Z");
      await insertInventedRequest(database.connection.db, {
        projectedAdjustmentTenths: -878,
        filedAt,
      });

      const lillard = starter(
        boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })),
        LILLARD
      );

      expect(lillard.request).toMatchObject({
        replacementName: "Jeremiah Fears",
        injuredName: "Damian Lillard",
        amountTenths: -878,
        filedAt,
      });
    }
  );
});

describe("loadTeamBoard: when it can't read everything", () => {
  webDbTest("shows the last read, marked stale, when ESPN can't be reached", async () => {
    scriptedWithGameStates(async () => [BKN_AT_BOS]);
    const fresh = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));
    refusingWith("espn_unavailable");

    const stale = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));

    expect(stale.stale).toBe(true);
    expect(stale.readAt).toBe(fresh.readAt);
    expect(rowOf(stale.roster.bench, SHARPE).player?.gameState).toBeNull();
    expect(fresh.stale).toBe(false);
  });

  webDbTest("says ESPN can't be reached when it has read nothing earlier", async () => {
    forgetLastReads();
    refusingWith("espn_unavailable");

    expect(await loadTeamBoard({ teamId: 1, revealAll: false })).toEqual({
      status: "unavailable",
    });
  });

  webDbTest(
    "says the database is down, never ESPN, when the requests can't be read",
    async ({ webLog }) => {
      scripted("one-out-starter");
      globalThis.__injurysubWebDb = createWebDatabaseConnection(
        `postgres://postgres:postgres@${process.env.PGHOST}:1/injurysub`
      );

      expect(await loadTeamBoard({ teamId: 1, revealAll: false })).toEqual({
        status: "database_down",
      });
      expect(webLog.events()).toContainEqual(
        expect.objectContaining({ event: "web.board.database_failed" })
      );
    }
  );
});

describe("loadTeamBoard: before games and how Ready options go", () => {
  webDbTest("says the team has no games yet when no player has a line this week", async () => {
    scripted("one-out-starter", (read) => ({
      ...read,
      days: read.days.map((day) => ({
        ...day,
        players: day.players.map((each) => ({ ...each, line: null })),
      })),
    }));

    const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: false }));

    expect(board.week.beforeFirstGame).toBe(true);
  });

  webDbTest(
    "routes Ready options as the league's settings would: at once, once approved, or by the commissioner",
    async ({ database }) => {
      const { db } = database.connection;
      const updatedBy = await insertInventedUser(db, { role: "commissioner", teamId: 1 });
      const save = async (
        executionMode: "auto" | "approval_required",
        writeAllowlist: number[]
      ) => {
        await writeLeagueSettings(db, {
          executionMode,
          writeAllowlist,
          updatedBy,
          now: new Date(),
          shownUpdatedAt: (await readLeagueSettings(db)).updatedAt,
        });
      };
      const routeNow = async () =>
        boardOf(await loadTeamBoard({ teamId: 1, revealAll: false })).readyRoute;
      scripted("one-out-starter");

      await save("auto", [1]);
      expect(await routeNow()).toBe("now");
      await save("approval_required", [1]);
      expect(await routeNow()).toBe("approval");
      await save("auto", [2]);
      expect(await routeNow()).toBe("commissioner");
      await save("auto", []);
      expect(await routeNow()).toBe("commissioner");

      await save("auto", [1]);
      scripted("one-out-starter", withWeek({ matchupPeriodId: 19 }));
      expect(await routeNow()).toBe("commissioner");
    }
  );
});

describe("loadTeamBoard: what an option card shows", () => {
  webDbTest("gives each option his week's points and his games from today on", async () => {
    const read = await createEspnReadClient({
      mode: "scripted",
      scenario: "one-out-starter",
    }).getTeamWeek(1);
    scripted("one-out-starter", withLines(FEARS, { 7: 8.5 }, false));

    const fears = option(boardOf(await loadTeamBoard({ teamId: 1, revealAll: true })), FEARS);
    const outlook = read.players.find((each) => each.playerId === FEARS);

    expect(fears.weekPoints).toBe(8.5);
    expect(fears.upcomingGames).toEqual(
      outlook?.weekGames.filter((game) => game.scoringPeriodId >= read.week.todayScoringPeriodId)
    );
    expect(fears.upcomingGames.length).toBeGreaterThan(0);
  });
});

describe("loadTeamBoard: an option's game today", () => {
  webDbTest("gives an option today's game when his team plays today, else none", async () => {
    scriptedWithGameStates(async () => [BKN_AT_BOS]);

    const board = boardOf(await loadTeamBoard({ teamId: 1, revealAll: true }));

    expect(option(board, SHARPE).todaysGame?.scoringPeriodId).toBe(8);
    expect(option(board, EDEY).todaysGame).toBeNull();
  });
});

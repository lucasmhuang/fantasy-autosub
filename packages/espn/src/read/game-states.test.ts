import { afterEach, describe, expect, it, vi } from "vitest";
import { createReadClient } from "./client";
import { EspnError } from "./errors";
import { GAME_STATE_VIEWS, gameStatesOf, gameStatesResponseSchema } from "./game-states";
import { createLiveSource, createRecordedSource, type Recordings, requestKey } from "./source";

const DAY = 72;
const TIP = Date.parse("2026-12-31T00:30:00.000Z");
const BOS_BKN = { date: TIP, homeProTeamId: 2, awayProTeamId: 17 };
const LAL_POR = { date: TIP + 9_000_000, homeProTeamId: 13, awayProTeamId: 22 };

type Status = { detail?: unknown; inProgress?: unknown };

// ESPN lists a game under both of its teams.
function schedule(games: (typeof BOS_BKN & Status)[], day = DAY) {
  const teamIds = [...new Set(games.flatMap((game) => [game.homeProTeamId, game.awayProTeamId]))];
  return {
    settings: {
      proTeams: [
        { id: 0, abbrev: "FA" },
        ...teamIds.map((id) => ({
          id,
          proGamesByScoringPeriod: {
            [day]: games.filter((game) => [game.homeProTeamId, game.awayProTeamId].includes(id)),
          },
        })),
      ],
    },
  };
}

function statesOf(body: unknown, day = DAY) {
  return gameStatesOf(gameStatesResponseSchema.parse(body), day);
}

function stateOf(status: Status) {
  const game = statesOf(schedule([{ ...BOS_BKN, ...status }]))[0];
  return { phase: game?.phase, period: game?.period };
}

describe("gameStatesOf", () => {
  it("reads the day's games once each, by both NBA team ids", () => {
    const body = schedule([
      { ...BOS_BKN, detail: "6:49 - 3rd", inProgress: true },
      { ...LAL_POR, detail: "12/30 - 10:00 PM EST", inProgress: false },
    ]);

    expect(statesOf(body)).toEqual([
      {
        homeProTeamId: 2,
        awayProTeamId: 17,
        tip: "2026-12-31T00:30:00.000Z",
        phase: "live",
        period: 3,
      },
      {
        homeProTeamId: 13,
        awayProTeamId: 22,
        tip: "2026-12-31T03:00:00.000Z",
        phase: "scheduled",
        period: 0,
      },
    ]);
  });

  it("leaves out other days' games", () => {
    const body = schedule([{ ...BOS_BKN, detail: "Final", inProgress: false }], DAY - 1);

    expect(statesOf(body)).toEqual([]);
  });

  it.each([
    ["9:57 - 1st", 1],
    ["59.5 - 2nd", 2],
    ["Halftime", 2],
    ["End of 3rd", 3],
    ["End of 4th", 4],
    ["4:41 - OT", 5],
    ["End of OT", 5],
    ["1:02 - 2OT", 6],
  ])("reads a game in progress at %j as live in period %i", (detail, period) => {
    expect(stateOf({ detail, inProgress: true })).toEqual({ phase: "live", period });
  });

  it.each(["Final", "Final/OT", "Final/2OT"])("reads %j as final", (detail) => {
    expect(stateOf({ detail, inProgress: false }).phase).toBe("final");
  });

  // The page never calls a game live or final unless ESPN does (FM-BOARD-9).
  it.each<[string, Status]>([
    ["postponed", { detail: "Postponed", inProgress: false }],
    ["in progress in words it doesn't know", { detail: "Delayed", inProgress: true }],
    ["over in words, but still in progress", { detail: "Final", inProgress: true }],
    ["at a period, but not in progress", { detail: "6:49 - 3rd", inProgress: false }],
    ["without a readable status", { detail: null, inProgress: null }],
  ])("reads a game %s as neither live nor final", (_, status) => {
    expect(stateOf(status).phase).toBe("other");
  });
});

describe("getGameStates", () => {
  const capturedAt = "2026-12-31T01:44:28.000Z";
  const recordings = (responses: [string, unknown][]): Recordings => ({
    capturedAt,
    season: 2027,
    responses: new Map(responses),
  });
  const key = requestKey({ kind: "pro-schedule", views: GAME_STATE_VIEWS });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads a recorded day's games, labelled as recorded", async () => {
    const body = schedule([{ ...BOS_BKN, detail: "Halftime", inProgress: true }]);
    const source = createRecordedSource(async () => recordings([[key, body]]));
    const now = new Date("2026-12-31T01:45:00.000Z");

    const read = await createReadClient(source, { now: () => now }).getGameStates(DAY);

    expect(read.meta).toEqual({ source: "recorded", capturedAt, readAt: now.toISOString() });
    expect(read.scoringPeriodId).toBe(DAY);
    expect(read.games).toMatchObject([{ phase: "live", period: 2 }]);
  });

  it("fails as not recorded when the recordings hold no game states", async () => {
    const source = createRecordedSource(async () => recordings([]));

    const error = await createReadClient(source)
      .getGameStates(DAY)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(EspnError);
    expect(error).toMatchObject({ code: "not_recorded" });
  });

  // The board reads them after the team's week, so a slow answer mustn't take a whole read's time
  // again: they have their own, shorter deadline.
  it("gives up on its own deadline, shorter than a read's", async () => {
    vi.stubGlobal(
      "fetch",
      (_input: unknown, init?: RequestInit) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        })
    );
    const source = createLiveSource({
      season: 2027,
      leagueId: 4567123,
      credentials: {
        espnS2: "AEBsyntheticCookie%3D",
        swid: "{A1B2C3D4-1111-4111-8111-0000000000AA}",
      },
    });
    const reads = createReadClient(source, { timeoutMs: 10_000, gameStatesTimeoutMs: 100 });
    const started = performance.now();

    const error = await reads.getGameStates(DAY).catch((caught: unknown) => caught);

    expect(error).toMatchObject({ code: "espn_unavailable" });
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

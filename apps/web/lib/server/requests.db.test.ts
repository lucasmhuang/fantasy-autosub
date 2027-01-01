import {
  emailOutbox,
  readLeagueSettings,
  subRequestEvents,
  subRequests,
  writeLeagueSettings,
} from "@injurysub/db";
import { createEspnReadClient, type ScenarioName } from "@injurysub/espn";
import { describe, expect } from "vitest";
import { loadConfirmation } from "./requests";
import {
  insertInventedRequest,
  insertInventedUser,
  setRefusingWebEspn,
  setWebEspn,
  type TeamWeekChange,
  webDbTest,
  withLine,
} from "./test-support";

// Team 1 in the scenarios, on day 8 of matchup 2 (days 7-13): Damian Lillard (6606) is the OUT
// guard; Jeremiah Fears (5144091) a bench guard who can take his slot; Zach Edey (4600663) a bench
// center; Keegan Murray (4594327) is on IR.
const LILLARD = 6606;
const FEARS = 5144091;
const MURRAY = 4594327;
const EDEY = 4600663;

function scripted(scenario: ScenarioName, change?: TeamWeekChange): void {
  setWebEspn(createEspnReadClient({ mode: "scripted", scenario }), change);
}

const lillardOut: TeamWeekChange = (read) => ({
  ...read,
  lineup: {
    ...read.lineup,
    starters: read.lineup.starters.map((slot) =>
      slot.player?.playerId === LILLARD
        ? { ...slot, player: { ...slot.player, designation: { status: "OUT" } } }
        : slot
    ),
  },
});

const ask = { teamId: 1, injuredId: LILLARD, replacementId: FEARS };

describe("loadConfirmation", () => {
  webDbTest(
    "summarizes the swap with its projected adjustment, day by day, and a fresh key",
    async () => {
      scripted("one-out-starter", (read) =>
        withLine(FEARS, 8, 12.4, false)(withLine(LILLARD, 7, 20.5, true)(read))
      );

      const view = await loadConfirmation(ask);

      expect(view).toMatchObject({
        status: "confirm",
        starter: { playerId: LILLARD, name: "Damian Lillard", slot: "G" },
        option: { playerId: FEARS, name: "Jeremiah Fears", status: "ready_now" },
        rulesHeld: false,
        projection: {
          totalTenths: -329,
          lines: [
            { day: 7, name: "Damian Lillard", tenths: -205, why: "injured_credited_before_swap" },
            { day: 8, name: "Jeremiah Fears", tenths: -124, why: "replacement_before_request" },
          ],
        },
      });
      expect(view.status === "confirm" && view.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    }
  );

  // As the board does, so Choose and Confirm count the same games left.
  webDbTest("counts out a game he sat out once it's over", async () => {
    const espn = createEspnReadClient({ mode: "scripted", scenario: "one-out-starter" });
    const gamesLeftWith = async (phase: "scheduled" | "final") => {
      const tip = "2026-10-28T03:00:00.000Z";
      const game = { homeProTeamId: 13, awayProTeamId: 22, tip, phase, period: 4 };
      setWebEspn({
        ...espn,
        getGameStates: async (scoringPeriodId) => ({
          meta: { source: "live", readAt: "2026-10-28T06:00:00.000Z" },
          scoringPeriodId,
          games: [game],
        }),
      });
      const view = await loadConfirmation(ask);
      return view.status === "confirm" ? view.starter.gamesLeft : null;
    };

    const before = await gamesLeftWith("scheduled");

    expect(before).toBeGreaterThan(0);
    expect(await gamesLeftWith("final")).toBe((before ?? 0) - 1);
  });

  // R3: the summary only reads, so leaving it records nothing.
  webDbTest("records nothing while showing the summary", async ({ database }) => {
    const { db } = database.connection;
    scripted("one-out-starter");

    const view = await loadConfirmation(ask);

    expect(view.status).toBe("confirm");
    expect(await db.select().from(subRequests)).toEqual([]);
    expect(await db.select().from(subRequestEvents)).toEqual([]);
    expect(await db.select().from(emailOutbox)).toEqual([]);
  });

  webDbTest("projects no adjustment before anyone has scored", async () => {
    scripted("one-out-starter");

    expect(await loadConfirmation(ask)).toMatchObject({
      status: "confirm",
      projection: { totalTenths: 0, lines: [] },
    });
  });

  webDbTest("says the adjustment would be held while the league's rules differ", async () => {
    scripted("rules-mismatch", lillardOut);

    expect(await loadConfirmation(ask)).toMatchObject({ status: "confirm", rulesHeld: true });
  });

  webDbTest("offers nothing for an IR player or a Not valid bench player", async () => {
    scripted("one-out-starter", (read) => ({
      ...read,
      lineup: {
        ...read.lineup,
        bench: read.lineup.bench.map((slot) =>
          slot.player?.playerId === EDEY
            ? { ...slot, player: { ...slot.player, eligibleSlots: ["BE", "IR"] } }
            : slot
        ),
      },
    }));

    for (const replacementId of [MURRAY, EDEY]) {
      expect(await loadConfirmation({ ...ask, replacementId })).toEqual({ status: "not_offered" });
    }
  });

  webDbTest("points to the starter's request when he already has one", async ({ database }) => {
    scripted("one-out-starter");
    const requestId = await insertInventedRequest(database.connection.db);

    expect(await loadConfirmation(ask)).toEqual({ status: "already_requested", requestId });
  });

  webDbTest("says ESPN can't be reached when the worker doesn't answer", async () => {
    setRefusingWebEspn("worker_unreachable");

    expect(await loadConfirmation(ask)).toEqual({ status: "unavailable" });
  });
});

describe("loadConfirmation: what the redesigned Confirm shows", () => {
  webDbTest(
    "gives the week's days by date, the read time, and how the league would route a Ready option",
    async ({ database }) => {
      const { db } = database.connection;
      const updatedBy = await insertInventedUser(db, { role: "commissioner", teamId: 1 });
      await writeLeagueSettings(db, {
        executionMode: "approval_required",
        writeAllowlist: [1],
        updatedBy,
        now: new Date(),
        shownUpdatedAt: (await readLeagueSettings(db)).updatedAt,
      });
      scripted("one-out-starter");

      const view = await loadConfirmation({ teamId: 1, injuredId: LILLARD, replacementId: FEARS });

      expect(view.status === "confirm" && view.route).toBe("approval");
      expect(view.status === "confirm" && view.week.days.slice(0, 2)).toEqual([
        { scoringPeriodId: 7, date: "2026-10-26", games: true },
        { scoringPeriodId: 8, date: "2026-10-27", games: true },
      ]);
      expect(view.status === "confirm" && typeof view.readAt).toBe("string");
    }
  );
});

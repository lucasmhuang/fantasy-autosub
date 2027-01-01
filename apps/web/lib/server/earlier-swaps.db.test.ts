import { randomUUID } from "node:crypto";
import {
  type DatabaseExecutor,
  insertSnapshot,
  type NewSubRequest,
  subRequests,
  writeLeagueSettings,
} from "@injurysub/db";
import { computedRecord } from "@injurysub/domain";
import { createEspnReadClient } from "@injurysub/espn";
import { beforeEach, describe, expect } from "vitest";
import { loadTeamBoard } from "./board";
import { loadRequestDetail } from "./commish";
import { actOnRequest, type CommissionerAction } from "./commish-actions";
import { loadConfirmation, submitSubstitutionRequest } from "./requests";
import {
  insertInventedRequest,
  insertInventedUser,
  setWebEspn,
  webDbTest,
  withLine,
} from "./test-support";

// Team 1 on day 8 of matchup 2. Damian Lillard, the OUT guard, came in for Jayson Tatum earlier
// this week with 5.0 already scored that day, and has 20.5 on ESPN from it: he counted for 15.5.
// Jeremiah Fears has 3.0 today.
const LILLARD = 6606;
const FEARS = 5144091;
const TATUM = 4065648;
const COUNTED = 155;
const OWED = -COUNTED - 30;
const ask = { teamId: 1, injuredId: LILLARD, replacementId: FEARS };
const filedAt = (minute: number) => new Date(Date.UTC(2026, 9, 28, 0, minute));

beforeEach(() => {
  setWebEspn(createEspnReadClient({ mode: "scripted", scenario: "one-out-starter" }), (read) =>
    withLine(FEARS, 8, 3, false)(withLine(LILLARD, 7, 20.5, true)(read))
  );
});

async function insertLillardCameIn(db: DatabaseExecutor, fields: Partial<NewSubRequest> = {}) {
  const requestId = await insertInventedRequest(db, {
    status: "completed",
    reviewReason: null,
    lineupState: "verified",
    injuredPlayerId: TATUM,
    injuredName: "Jayson Tatum",
    replacementPlayerId: LILLARD,
    replacementName: "Damian Lillard",
    requestDay: 7,
    effectiveDay: 7,
    replacementPointsAtRequestTenths: 50,
    finalAdjustmentTenths: -50,
    createdAt: filedAt(0),
    ...fields,
  });
  if (fields.finalAdjustmentTenths === null) return requestId;
  const why = "replacement_before_request" as const;
  await insertSnapshot(db, requestId, "adjustment_verified", {
    snapshotId: randomUUID(),
    espnDay: 7,
    takenAt: filedAt(1),
    payload: computedRecord([{ day: 7, playerId: LILLARD, tenths: -50, why }]),
  });
  return requestId;
}

// Lillard out for Fears, filed after.
function insertLillardGoesOut(db: DatabaseExecutor, fields: Partial<NewSubRequest> = {}) {
  return insertInventedRequest(db, {
    status: "awaiting_approval",
    reviewReason: null,
    replacementPointsAtRequestTenths: 30,
    projectedAdjustmentTenths: null,
    createdAt: filedAt(30),
    ...fields,
  });
}

const heldAtItsAdjustment = {
  status: "needs_review",
  reviewReason: "adjustment_failed",
  lineupState: "verified",
  effectiveDay: 8,
  adjustmentState: "held",
} as const;

const UNSETTLED = {
  status: "needs_review",
  reviewReason: "adjustment_failed",
  finalAdjustmentTenths: null,
} as const;

async function automationOnForTeam1(db: DatabaseExecutor) {
  await writeLeagueSettings(db, {
    executionMode: "approval_required",
    writeAllowlist: [1],
    updatedBy: await insertInventedUser(db, { role: "commissioner", teamId: 2 }),
    now: filedAt(0),
    shownUpdatedAt: null,
  });
}

async function lillardsCard() {
  const board = await loadTeamBoard({ teamId: 1, revealAll: true });
  if (board.status !== "board") throw new Error(`expected a board, got ${board.status}`);
  const card = board.starters.find((starter) => starter.playerId === LILLARD);
  const row = board.roster.starters.find(({ player }) => player?.playerId === LILLARD);
  return { ...card, rowPoints: row?.player?.weekPoints };
}

async function act(
  db: DatabaseExecutor,
  action: CommissionerAction,
  requestId: string,
  fields: Record<string, string> = {}
) {
  const [row] = (await db.select().from(subRequests)).filter((r) => r.requestId === requestId);
  const form = new FormData();
  for (const [name, value] of Object.entries({ version: `${row?.version}`, ...fields })) {
    form.set(name, value);
  }
  const actorUserId = await insertInventedUser(db, { isActive: false });
  const { status } = await actOnRequest({
    actorUserId,
    actorTeamId: null,
    requestId,
    action,
    form,
    now: filedAt(50),
  });
  return status;
}

async function rowOf(db: DatabaseExecutor, requestId: string) {
  return (await db.select().from(subRequests)).find((row) => row.requestId === requestId);
}

describe("a starter who came in through an earlier swap", () => {
  webDbTest("has one amount on every page, and as it's filed and settled", async ({ database }) => {
    const { db } = database.connection;
    await automationOnForTeam1(db);
    await insertLillardCameIn(db);

    const card = await lillardsCard();
    expect(card).toMatchObject({ forfeitTenths: COUNTED, rowPoints: COUNTED / 10 });
    expect(card.days?.[0]).toMatchObject({ scoringPeriodId: 7, countedTenths: COUNTED });
    const confirmation = await loadConfirmation(ask);
    expect(confirmation).toMatchObject({
      unknownEarlier: null,
      starter: { forfeitTenths: COUNTED },
      projection: { totalTenths: OWED },
    });
    if (confirmation.status !== "confirm") throw new Error("expected a confirmation");
    const form = new FormData();
    form.set("injured", String(LILLARD));
    form.set("replacement", String(FEARS));
    form.set("idempotencyKey", confirmation.idempotencyKey);
    form.set("edit", confirmation.editShown);
    form.set("period", String(confirmation.matchupPeriodId));
    const user = {
      userId: await insertInventedUser(db, { isActive: false }),
      role: "manager" as const,
      teamId: 1,
    };
    const filed = await submitSubstitutionRequest({ user, form, now: new Date() });
    if (filed.status !== "recorded") throw new Error(`expected a request, got ${filed.status}`);
    const { requestId } = filed;
    expect(await rowOf(db, requestId)).toMatchObject({ projectedAdjustmentTenths: OWED });
    // His card still says what the request takes off, his own request not among the earlier ones.
    expect((await lillardsCard()).forfeitTenths).toBe(COUNTED);
    expect(await loadRequestDetail({ requestId })).toMatchObject({
      approval: { action: "approve", computedTenths: OWED },
      adjustment: { computedTenths: OWED },
      instructions: { heldForEarlier: null, adjustment: { deltaTenths: OWED } },
    });
    expect(await act(db, "complete", requestId, { effectiveDay: "8" })).toBe("completed_manually");
    expect(await rowOf(db, requestId)).toMatchObject({ finalAdjustmentTenths: OWED });
  });

  webDbTest(
    "has no amount anywhere while the earlier swap isn't settled, and names it",
    async ({ database }) => {
      const { db } = database.connection;
      await automationOnForTeam1(db);
      const earlierId = await insertLillardCameIn(db, UNSETTLED);
      const earlier = {
        requestId: earlierId,
        injuredName: "Jayson Tatum",
        replacementName: "Damian Lillard",
        settled: false,
      };

      expect((await lillardsCard()).forfeitTenths).toBeNull();
      expect(await loadConfirmation(ask)).toMatchObject({
        projection: null,
        unknownEarlier: earlier,
      });
      const requestId = await insertLillardGoesOut(db);
      expect(await loadRequestDetail({ requestId })).toMatchObject({
        actions: ["reject", "override", "complete"],
        approval: null,
        adjustment: { computedTenths: null },
        instructions: { heldForEarlier: earlier, adjustment: null },
      });
      expect(await act(db, "approve", requestId, { shownTenths: `${OWED}` })).toBe("not_allowed");
      expect(await act(db, "complete", requestId, { effectiveDay: "8" })).toBe("override_needed");
    }
  );

  webDbTest("computes a held one once the earlier swap settles", async ({ database }) => {
    const { db } = database.connection;
    const earlierId = await insertLillardCameIn(db, UNSETTLED);
    // Frozen at filing, and wrong by now: the amount comes from ESPN and the settled swap.
    const requestId = await insertLillardGoesOut(db, {
      ...heldAtItsAdjustment,
      projectedAdjustmentTenths: -235,
    });
    expect(await loadRequestDetail({ requestId })).toMatchObject({
      instructions: { adjustment: null },
    });

    expect(await act(db, "complete", earlierId, { effectiveDay: "7" })).toBe("completed_manually");

    expect(await loadRequestDetail({ requestId })).toMatchObject({
      instructions: { heldForEarlier: null, adjustment: { deltaTenths: OWED } },
      adjustment: { computedTenths: OWED },
    });
    expect(await act(db, "complete", requestId, { effectiveDay: "8" })).toBe("completed_manually");
    expect(await rowOf(db, requestId)).toMatchObject({ finalAdjustmentTenths: OWED });
  });

  webDbTest(
    "records the commissioner's amount, and leaves a third swap unknown too",
    async ({ database }) => {
      const { db } = database.connection;
      await insertLillardCameIn(db, UNSETTLED);
      const requestId = await insertLillardGoesOut(db, heldAtItsAdjustment);

      // Any amount set answers the question, 0.0 included: nothing is left to settle first.
      await act(db, "override", requestId, { amount: "0.0" });
      expect(await loadRequestDetail({ requestId })).toMatchObject({
        instructions: { heldForEarlier: null, adjustment: null },
      });
      await act(db, "override", requestId, { amount: "-3.0" });
      const settled = await act(db, "complete", requestId, { effectiveDay: "8" });

      expect(settled).toBe("completed_manually");
      expect(await rowOf(db, requestId)).toMatchObject({ finalAdjustmentTenths: -30 });
      const thirdId = await insertLillardGoesOut(db, {
        ...heldAtItsAdjustment,
        injuredPlayerId: FEARS,
        injuredName: "Jeremiah Fears",
        replacementPlayerId: 4601025,
        replacementName: "Pelle Larsson",
        createdAt: filedAt(40),
      });
      expect(await loadRequestDetail({ requestId: thirdId })).toMatchObject({
        instructions: { heldForEarlier: { requestId, settled: true } },
      });
    }
  );
});

describe("reversing one of two chained swaps", () => {
  webDbTest("takes the latest back first, then the one before", async ({ database }) => {
    const { db } = database.connection;
    const firstId = await insertLillardCameIn(db);
    const laterId = await insertLillardGoesOut(db, {
      status: "completed",
      lineupState: "verified",
      effectiveDay: 8,
      finalAdjustmentTenths: OWED,
    });

    expect(await loadRequestDetail({ requestId: firstId })).toMatchObject({
      actions: [],
      reverseFirst: { requestId: laterId },
    });
    expect(await act(db, "reverse", firstId)).toBe("later_swap_first");
    expect(await rowOf(db, firstId)).toMatchObject({ status: "completed" });

    expect(await loadRequestDetail({ requestId: laterId })).toMatchObject({
      actions: ["reverse"],
      reverseFirst: null,
    });
    expect(await act(db, "reverse", laterId)).toBe("reversed");
    expect(await loadRequestDetail({ requestId: firstId })).toMatchObject({
      actions: ["reverse"],
      reverseFirst: null,
    });
    expect(await act(db, "reverse", firstId)).toBe("reversed");
  });
});

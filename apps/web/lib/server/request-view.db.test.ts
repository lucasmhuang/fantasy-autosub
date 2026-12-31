import { randomUUID } from "node:crypto";
import {
  appendEvent,
  emailOutbox,
  espnWrites,
  insertSnapshot,
  recordEspnAccess,
  recordWorkerHeartbeat,
} from "@injurysub/db";
import {
  type AdjustmentLine,
  claimedEditRecord,
  computedRecord,
  type LineupMove,
  planRecord,
} from "@injurysub/domain";
import { createEspnReadClient } from "@injurysub/espn";
import { describe, expect } from "vitest";
import { loadRequestDetail } from "./commish";
import { actOnRequest } from "./commish-actions";
import { loadRequestView, loadTeamHistory } from "./request-view";
import {
  insertInventedRequest,
  insertInventedUser,
  setWebEspn,
  type TeamWeekChange,
  webDbTest,
} from "./test-support";

const filedAt = (minute: number) =>
  new Date(`2026-10-28T01:${String(minute).padStart(2, "0")}:00Z`);

describe("loadTeamHistory", () => {
  webDbTest("lists only the team's own requests, newest first", async ({ database }) => {
    const { db } = database.connection;
    const older = await insertInventedRequest(db, { status: "rejected", createdAt: filedAt(1) });
    const newer = await insertInventedRequest(db, {
      injuredPlayerId: 4065648,
      injuredName: "Jayson Tatum",
      createdAt: filedAt(5),
    });
    await insertInventedRequest(db, { teamId: 2, injuredPlayerId: 1, createdAt: filedAt(9) });

    const history = await loadTeamHistory({ teamId: 1 });

    expect(history.status === "found" && history.requests.map((each) => each.requestId)).toEqual([
      newer,
      older,
    ]);
  });

  webDbTest(
    "gives each request's week and its amount: the final, else the override, else the projection",
    async ({ database }) => {
      const { db } = database.connection;
      const amounts = [
        { projectedAdjustmentTenths: -878 },
        { projectedAdjustmentTenths: -878, finalAdjustmentTenths: -801 },
        {
          projectedAdjustmentTenths: -878,
          finalAdjustmentTenths: -801,
          overrideAdjustmentTenths: -5,
        },
        { projectedAdjustmentTenths: null },
      ];
      for (const [index, amount] of amounts.entries()) {
        await insertInventedRequest(db, {
          ...amount,
          status: "rejected",
          reviewReason: null,
          createdAt: filedAt(index),
        });
      }

      const history = await loadTeamHistory({ teamId: 1 });

      expect(
        history.status === "found" &&
          history.requests.map(({ matchupPeriodId, amountTenths }) => [
            matchupPeriodId,
            amountTenths,
          ])
      ).toEqual([
        [2, null],
        [2, -801],
        [2, -801],
        [2, -878],
      ]);
      expect(history.status === "found" && history.requests[0]).toMatchObject({
        injuredPlayerId: 6606,
        replacementPlayerId: 5144091,
      });
    }
  );
});

// Lillard (6606) credited with 20.5 on day 7.
const lillardOnDay7: TeamWeekChange = (read) => ({
  ...read,
  days: read.days.map((day) =>
    day.scoringPeriodId !== 7
      ? day
      : {
          ...day,
          players: day.players.map((player) =>
            player.playerId !== 6606
              ? player
              : {
                  ...player,
                  active: true,
                  line: {
                    fantasyPoints: 20.5,
                    points: 0,
                    rebounds: 0,
                    assists: 0,
                    steals: 0,
                    blocks: 0,
                    turnovers: 0,
                  },
                }
          ),
        }
  ),
});

const sumOf = (lines: { tenths: number }[]) => lines.reduce((sum, line) => sum + line.tenths, 0);

describe("a request completed by hand", () => {
  // A1: the lines shown are the ones computed for its effective day, and add up to its amount.
  webDbTest(
    "shows the lines computed for its effective day, to the manager and the commissioner",
    async ({ database }) => {
      const { db } = database.connection;
      setWebEspn(
        createEspnReadClient({ mode: "scripted", scenario: "one-out-starter" }),
        lillardOnDay7
      );
      const requestId = await insertInventedRequest(
        db,
        { requestDay: 7, projectedAdjustmentTenths: 0 },
        { projection: { totalTenths: 0, lines: [] } }
      );
      const form = new FormData();
      form.set("version", "0");
      form.set("effectiveDay", "8");
      const actorUserId = await insertInventedUser(db, { role: "commissioner", teamId: null });
      const completed = await actOnRequest({
        actorUserId,
        actorTeamId: null,
        requestId,
        action: "complete",
        form,
        now: new Date(),
      });

      const view = await loadRequestView({ teamId: 1, requestId });
      const detail = await loadRequestDetail({ requestId });

      expect(completed.status).toBe("completed_manually");
      if (view.status !== "found" || detail.status !== "found") throw new Error("not found");
      expect(view.request.adjustmentTenths).toBe(-205);
      expect(sumOf(view.breakdown)).toBe(-205);
      expect(sumOf(detail.breakdown)).toBe(-205);
    }
  );
});

describe("a request the worker completed", () => {
  // A1: the lines shown are the ones the worker computed once ESPN showed the swap, not Confirm's.
  webDbTest(
    "shows the lines behind the amount the worker wrote, to the manager and the commissioner",
    async ({ database }) => {
      const { db } = database.connection;
      setWebEspn(createEspnReadClient({ mode: "scripted", scenario: "one-out-starter" }));
      const requestId = await insertInventedRequest(
        db,
        {
          status: "completed",
          reviewReason: null,
          requestDay: 7,
          lineupState: "verified",
          effectiveDay: 8,
          adjustmentState: "verified",
          finalAdjustmentTenths: -191,
        },
        { projection: { totalTenths: 0, lines: [] } }
      );
      const lines: AdjustmentLine[] = [
        { day: 7, playerId: 6606, tenths: -404, why: "injured_credited_before_swap" },
        { day: 7, playerId: 5144091, tenths: 213, why: "replacement_after_request" },
      ];
      await insertSnapshot(db, requestId, "adjustment_verified", {
        snapshotId: randomUUID(),
        espnDay: 8,
        takenAt: filedAt(30),
        payload: { matchup: { matchupId: 7 }, ...computedRecord(lines) },
      });

      const view = await loadRequestView({ teamId: 1, requestId });
      const detail = await loadRequestDetail({ requestId });

      if (view.status !== "found" || detail.status !== "found") throw new Error("not found");
      const shown = [
        { day: 7, name: "Damian Lillard", tenths: -404, why: "injured_credited_before_swap" },
        { day: 7, name: "Jeremiah Fears", tenths: 213, why: "replacement_after_request" },
      ];
      expect(view.request.adjustmentTenths).toBe(-191);
      expect(view.breakdown).toEqual(shown);
      expect(detail.breakdown).toEqual(shown);
    }
  );
});

describe("loadRequestView", () => {
  webDbTest("shows the team's request with its adjustment, day by day", async ({ database }) => {
    const { db } = database.connection;
    const requestId = await insertInventedRequest(
      db,
      { projectedAdjustmentTenths: -329 },
      {
        projection: {
          totalTenths: -329,
          lines: [
            { day: 7, playerId: 6606, tenths: -205, why: "injured_credited_before_swap" },
            { day: 8, playerId: 5144091, tenths: -124, why: "replacement_before_request" },
          ],
        },
      }
    );

    const view = await loadRequestView({ teamId: 1, requestId });

    expect(view).toMatchObject({
      status: "found",
      request: {
        requestId,
        status: "needs_review",
        injuredName: "Damian Lillard",
        replacementName: "Jeremiah Fears",
        adjustmentTenths: -329,
        adjustmentIsFinal: false,
        effectiveDay: null,
      },
      breakdown: [
        { day: 7, name: "Damian Lillard", tenths: -205, why: "injured_credited_before_swap" },
        { day: 8, name: "Jeremiah Fears", tenths: -124, why: "replacement_before_request" },
      ],
      canWithdraw: true,
    });
  });

  // S20: a proving request shows only on the proving page, so the team's page is told to send
  // its reader there, never given it as a substitution.
  webDbTest(
    "answers a proving request as proving, never as the team's request",
    async ({ database }) => {
      const { db } = database.connection;
      const requestId = await insertInventedRequest(db, { kind: "proving" });

      expect(await loadRequestView({ teamId: 1, requestId })).toEqual({ status: "proving" });
    }
  );

  webDbTest(
    "shows a request in line as delayed while ESPN can't be read, and only then",
    async ({ database }) => {
      const { db } = database.connection;
      const queued = await insertInventedRequest(db, { status: "queued", reviewReason: null });
      const approval = await insertInventedRequest(db, {
        status: "awaiting_approval",
        reviewReason: null,
        injuredPlayerId: 3,
      });
      const checkedAt = new Date("2026-11-13T18:00:00.000Z");

      await recordEspnAccess(db, { state: "working", code: null, checkedAt });
      expect(await loadRequestView({ teamId: 1, requestId: queued })).toMatchObject({
        delayed: false,
      });
      await recordEspnAccess(db, { state: "unreachable", code: "espn_unavailable", checkedAt });
      expect(await loadRequestView({ teamId: 1, requestId: queued })).toMatchObject({
        delayed: true,
      });
      expect(await loadRequestView({ teamId: 1, requestId: approval })).toMatchObject({
        delayed: false,
      });
    }
  );

  // Dec-D31c, O13: nothing has been sent while the worker is down, so it never reads in progress.
  webDbTest(
    "shows a request in line as not started while the worker's beat is stale, and again once a beat lands",
    async ({ database }) => {
      const { db } = database.connection;
      const queued = await insertInventedRequest(db, { status: "queued", reviewReason: null });
      const approval = await insertInventedRequest(db, {
        status: "awaiting_approval",
        reviewReason: null,
        injuredPlayerId: 3,
      });
      const startedAt = new Date(Date.now() - 600_000);

      await recordWorkerHeartbeat(db, {
        workerId: "worker-a",
        startedAt,
        beatAt: new Date(Date.now() - 181_000),
      });
      expect(await loadRequestView({ teamId: 1, requestId: queued })).toMatchObject({
        notStarted: true,
      });
      expect(await loadRequestView({ teamId: 1, requestId: approval })).toMatchObject({
        notStarted: false,
      });
      await recordWorkerHeartbeat(db, { workerId: "worker-a", startedAt, beatAt: new Date() });
      expect(await loadRequestView({ teamId: 1, requestId: queued })).toMatchObject({
        notStarted: false,
      });
    }
  );

  // A request back in line at its adjustment has its swap on ESPN: only the adjustment waits.
  webDbTest(
    "says only the adjustment waits, never not started, while the worker is down after the swap is on ESPN",
    async ({ database }) => {
      const { db } = database.connection;
      const requestId = await insertInventedRequest(db, {
        status: "queued",
        reviewReason: null,
        lineupState: "verified",
        effectiveDay: 8,
      });
      const startedAt = new Date(Date.now() - 600_000);

      await recordWorkerHeartbeat(db, {
        workerId: "worker-a",
        startedAt,
        beatAt: new Date(Date.now() - 181_000),
      });
      expect(await loadRequestView({ teamId: 1, requestId })).toMatchObject({
        notStarted: false,
        adjustmentNotSent: true,
      });
      await recordWorkerHeartbeat(db, { workerId: "worker-a", startedAt, beatAt: new Date() });
      expect(await loadRequestView({ teamId: 1, requestId })).toMatchObject({
        notStarted: false,
        adjustmentNotSent: false,
      });
    }
  );

  webDbTest("offers no withdraw or undo on a processed substitution", async ({ database }) => {
    const { db } = database.connection;
    const requestId = await insertInventedRequest(db, {
      status: "completed",
      reviewReason: null,
      lineupState: "verified",
    });

    expect(await loadRequestView({ teamId: 1, requestId })).toMatchObject({ canWithdraw: false });
  });

  webDbTest("gives the commissioner's reason for a rejection", async ({ database }) => {
    const { db } = database.connection;
    const requestId = await insertInventedRequest(db, { status: "rejected", reviewReason: null });
    await appendEvent(db, requestId, {
      eventId: randomUUID(),
      actorType: "commissioner",
      actorUserId: null,
      eventType: "rejected",
      payload: { reason: "He was active that night." },
      createdAt: filedAt(30),
    });

    expect(await loadRequestView({ teamId: 1, requestId })).toMatchObject({
      commissionerReason: "He was active that night.",
    });
  });

  webDbTest(
    "shows the edit sent once claimed, saying when it differs from the one confirmed",
    async ({ database }) => {
      const { db } = database.connection;
      const read = await createEspnReadClient({
        mode: "scripted",
        scenario: "one-out-starter",
      }).getTeamWeek(1);
      const utilGuard = read.lineup.starters.find(({ player }) => player?.playerId === 4900671);
      const utilForward = read.lineup.starters.find(({ player }) => player?.playerId === 4278562);
      // Confirmed with the UTIL forward moving to G; sent with the UTIL guard moving instead.
      const confirmed: LineupMove[] = [
        { playerId: 6606, fromSlot: "G", toSlot: "BE" },
        { playerId: 4278562, fromSlot: "UTIL", toSlot: "G" },
        { playerId: 4600663, fromSlot: "BE", toSlot: "UTIL" },
      ];
      const sent: LineupMove[] = [
        confirmed[0]!,
        { ...confirmed[1]!, playerId: 4900671 },
        confirmed[2]!,
      ];
      const requestId = await insertInventedRequest(
        db,
        {
          status: "executing",
          reviewReason: null,
          lineupState: "sent",
          replacementPlayerId: 4600663,
          replacementName: "Zach Edey",
        },
        { lineup: read.lineup, ...planRecord({ items: confirmed, movedStarters: 1 }) }
      );
      const before = await loadRequestView({ teamId: 1, requestId });
      await appendEvent(db, requestId, {
        eventId: randomUUID(),
        actorType: "system",
        actorUserId: null,
        eventType: "claimed",
        payload: {
          resumeAt: "lineup",
          espnDay: 8,
          ...claimedEditRecord({ items: sent, movedStarters: 1 }, confirmed),
        },
        createdAt: filedAt(30),
      });

      const after = await loadRequestView({ teamId: 1, requestId });

      expect(before).toMatchObject({
        status: "found",
        sentEdit: null,
        moves: [
          { playerId: 6606, fromSlot: "G", toSlot: "BE" },
          { playerId: 4278562, name: utilForward?.player?.name, toSlot: "G" },
          { playerId: 4600663, name: "Zach Edey", toSlot: "UTIL" },
        ],
      });
      expect(after).toMatchObject({
        status: "found",
        sentEdit: {
          items: [
            { playerId: 6606, name: "Damian Lillard", fromSlot: "G", toSlot: "BE" },
            { playerId: 4900671, name: utilGuard?.player?.name, fromSlot: "UTIL", toSlot: "G" },
            { playerId: 4600663, name: "Zach Edey", fromSlot: "BE", toSlot: "UTIL" },
          ],
          differsFromConfirmed: true,
          // FS-REQUEST-17: the move confirmed, named, beside the one sent.
          confirmed: [
            { playerId: 6606, name: "Damian Lillard", fromSlot: "G", toSlot: "BE" },
            { playerId: 4278562, name: utilForward?.player?.name, fromSlot: "UTIL", toSlot: "G" },
            { playerId: 4600663, name: "Zach Edey", fromSlot: "BE", toSlot: "UTIL" },
          ],
        },
      });
    }
  );

  // The notice says who moved, so it waits for ESPN to have taken the edit.
  webDbTest.for([
    { lineupState: "failed", isRehearsal: false, shown: false },
    { lineupState: "ambiguous", isRehearsal: false, shown: false },
    { lineupState: "pending", isRehearsal: true, shown: false },
    { lineupState: "verified", isRehearsal: false, shown: true },
  ] as const)(
    "gives the edit sent for a lineup that is $lineupState, rehearsal $isRehearsal: $shown",
    async ({ lineupState, isRehearsal, shown }, { database }) => {
      const { db } = database.connection;
      const confirmed: LineupMove[] = [
        { playerId: 6606, fromSlot: "G", toSlot: "BE" },
        { playerId: 5144091, fromSlot: "BE", toSlot: "G" },
      ];
      const sent: LineupMove[] = [
        confirmed[0]!,
        { playerId: 4900671, fromSlot: "UTIL", toSlot: "G" },
        { playerId: 5144091, fromSlot: "BE", toSlot: "UTIL" },
      ];
      const requestId = await insertInventedRequest(db, {
        status: "needs_review",
        reviewReason: "lineup_failed",
        lineupState,
        isRehearsal,
      });
      await appendEvent(db, requestId, {
        eventId: randomUUID(),
        actorType: "system",
        actorUserId: null,
        eventType: "claimed",
        payload: claimedEditRecord({ items: sent, movedStarters: 1 }, confirmed),
        createdAt: filedAt(30),
      });

      const view = await loadRequestView({ teamId: 1, requestId });

      expect(view.status === "found" && view.sentEdit !== null).toBe(shown);
    }
  );

  // S11: a request reads as a rehearsal from its own run's record, whatever the worker's send
  // mode is by the time its page is opened.
  webDbTest.for([
    { isRehearsal: true, sendModeNow: "live" },
    { isRehearsal: false, sendModeNow: "never" },
  ] as const)(
    "reads rehearsal $isRehearsal from the request while the worker reports $sendModeNow",
    async ({ isRehearsal, sendModeNow }, { database }) => {
      const { db } = database.connection;
      setWebEspn(
        createEspnReadClient({ mode: "scripted", scenario: "one-out-starter" }),
        undefined,
        sendModeNow
      );
      const requestId = await insertInventedRequest(db, {
        status: "completed",
        reviewReason: null,
        isRehearsal,
        finalAdjustmentTenths: -404,
      });

      const view = await loadRequestView({ teamId: 1, requestId });

      expect(view.status === "found" && view.request.rehearsal).toBe(isRehearsal);
    }
  );

  webDbTest("doesn't show another team's request", async ({ database }) => {
    const { db } = database.connection;
    const requestId = await insertInventedRequest(db, { teamId: 2 });

    expect(await loadRequestView({ teamId: 1, requestId })).toEqual({ status: "not_found" });
    expect(await loadRequestView({ teamId: 1, requestId: "not-a-uuid" })).toEqual({
      status: "not_found",
    });
  });
});

describe("loadRequestView: what the redesigned request page shows", () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 9, 28, 1, minute));
  const event = (eventType: string, minute: number, actorType = "system") => ({
    eventId: randomUUID(),
    actorType: actorType as "system" | "manager" | "commissioner",
    actorUserId: null,
    eventType: eventType as "claimed",
    payload: {},
    createdAt: at(minute),
  });
  const found = (view: Awaited<ReturnType<typeof loadRequestView>>) => {
    if (view.status !== "found") throw new Error(`expected a request, got ${view.status}`);
    return view;
  };

  webDbTest("gives the tracker's times from the request's own events", async ({ database }) => {
    const { db } = database.connection;
    const requestId = await insertInventedRequest(db, { status: "executing", reviewReason: null });
    const items: LineupMove[] = [
      { playerId: 6606, fromSlot: "G", toSlot: "BE" },
      { playerId: 5144091, fromSlot: "BE", toSlot: "G" },
    ];
    // The worker's claim is recorded once its checks pass; a held adjustment's later one, which
    // carries no edit, isn't a check of the swap.
    for (const [type, minute, payload] of [
      ["claimed", 2, claimedEditRecord({ items, movedStarters: 0 }, items)],
      ["lineup_sent", 3, {}],
      ["lineup_verified", 4, {}],
      ["claimed", 5, { resumeAt: "adjustment" }],
      ["adjustment_sent", 6, {}],
    ] as const) {
      await appendEvent(db, requestId, { ...event(type, minute), payload });
    }

    expect(found(await loadRequestView({ teamId: 1, requestId })).tracker).toEqual({
      checkedAt: at(2),
      lineupSentAt: at(3),
      lineupVerifiedAt: at(4),
      adjustmentSentAt: at(6),
      adjustmentVerifiedAt: null,
      completedAt: null,
    });
  });

  webDbTest(
    "names the team's own earlier request it waits behind, else says another team's goes first",
    async ({ database }) => {
      const { db } = database.connection;
      await insertInventedRequest(db, {
        status: "queued",
        reviewReason: null,
        injuredPlayerId: 4065648,
        injuredName: "Jayson Tatum",
        createdAt: filedAt(1),
        filedAt: filedAt(1),
      });
      const behindOwn = await insertInventedRequest(db, {
        status: "queued",
        reviewReason: null,
        createdAt: filedAt(2),
        filedAt: filedAt(2),
      });
      const otherTeam = await insertInventedRequest(db, {
        status: "queued",
        reviewReason: null,
        teamId: 2,
        injuredPlayerId: 1,
        createdAt: filedAt(3),
        filedAt: filedAt(3),
      });
      const behindOther = await insertInventedRequest(db, {
        status: "queued",
        reviewReason: null,
        teamId: 3,
        injuredPlayerId: 2,
        createdAt: filedAt(4),
        filedAt: filedAt(4),
      });

      expect(found(await loadRequestView({ teamId: 1, requestId: behindOwn })).ahead).toEqual({
        kind: "own",
        title: "Fears in for Tatum",
      });
      expect(found(await loadRequestView({ teamId: 3, requestId: behindOther })).ahead).toEqual({
        kind: "other",
      });
      expect(found(await loadRequestView({ teamId: 2, requestId: otherTeam })).ahead).toEqual({
        kind: "other",
      });
    }
  );

  webDbTest(
    "says when the commissioner was emailed about a request waiting on them",
    async ({ database }) => {
      const { db } = database.connection;
      const requestId = await insertInventedRequest(db, {
        status: "awaiting_approval",
        reviewReason: null,
      });
      await db.insert(emailOutbox).values({
        emailId: randomUUID(),
        dedupeKey: `${requestId}:0`,
        toAddress: "commissioner@example.test",
        subject: "Invented",
        body: "Invented",
        requestId,
        sentAt: at(9),
      });

      expect(found(await loadRequestView({ teamId: 1, requestId })).alertEmail).toEqual({
        state: "sent",
        at: at(9),
      });
    }
  );

  webDbTest(
    "gives the header's slot and week, and the record's events in order",
    async ({ database }) => {
      const { db } = database.connection;
      const requestId = await insertInventedRequest(db, { status: "rejected", reviewReason: null });
      await appendEvent(db, requestId, event("rejected", 30, "commissioner"));

      const view = found(await loadRequestView({ teamId: 1, requestId }));

      expect(view.request).toMatchObject({ injuredSlot: "G", matchupPeriodId: 2 });
      expect(view.events.map((each) => [each.type, each.actor])).toEqual([
        ["request_filed", "manager"],
        ["rejected", "commissioner"],
      ]);
    }
  );

  // IF-DETAIL-4: the team's own record marks the commissioner approving their own request.
  webDbTest("marks an approval the commissioner gave their own team", async ({ database }) => {
    const { db } = database.connection;
    const requestId = await insertInventedRequest(db, { status: "queued", reviewReason: null });
    await appendEvent(db, requestId, {
      ...event("approved", 30, "commissioner"),
      payload: { selfApproval: true },
    });

    const view = found(await loadRequestView({ teamId: 1, requestId }));

    expect(view.events.find((each) => each.type === "approved")).toMatchObject({
      selfApproval: true,
    });
  });
});

// FS-REQUEST-14: an "Earlier credit given back" line comes with the earlier swap it gives back.
describe("loadRequestView: an earlier credit given back", () => {
  webDbTest("names the starter the injured player replaced that week", async ({ database }) => {
    const { db } = database.connection;
    await insertInventedRequest(db, {
      status: "completed",
      reviewReason: null,
      injuredPlayerId: 3,
      injuredName: "Tyrese Maxey",
      replacementPlayerId: 6606,
      replacementName: "Damian Lillard",
      createdAt: filedAt(1),
    });
    await insertInventedRequest(db, {
      status: "completed",
      reviewReason: null,
      teamId: 2,
      injuredPlayerId: 4,
      injuredName: "Another Team's Starter",
      replacementPlayerId: 6606,
      replacementName: "Damian Lillard",
      createdAt: filedAt(2),
    });
    const requestId = await insertInventedRequest(
      db,
      { projectedAdjustmentTenths: -63, createdAt: filedAt(3) },
      {
        projection: {
          totalTenths: -63,
          lines: [{ day: 7, playerId: 6606, tenths: -63, why: "earlier_credit_forfeited" }],
        },
      }
    );
    const plain = await insertInventedRequest(db, { injuredPlayerId: 5, createdAt: filedAt(4) });

    const view = await loadRequestView({ teamId: 1, requestId });

    expect(view).toMatchObject({ status: "found", creditGivenBackFor: "Tyrese Maxey" });
    expect(await loadRequestView({ teamId: 1, requestId: plain })).toMatchObject({
      creditGivenBackFor: null,
    });
  });
});

describe("loadRequestView: what InjurySub knows of ESPN", () => {
  webDbTest("gives the lineup and whether an adjustment may be there", async ({ database }) => {
    const { db } = database.connection;
    const requestId = await insertInventedRequest(db, { lineupState: "verified" });
    const known = async () => {
      const view = await loadRequestView({ teamId: 1, requestId });
      return view.status === "found" ? [view.lineup, view.adjustmentMayBeOnEspn] : view.status;
    };

    expect(await known()).toEqual(["done", false]);
    await db.insert(espnWrites).values({
      writeId: randomUUID(),
      requestId,
      kind: "adjustment",
      teamId: 1,
      body: {},
      fencingToken: 1,
      status: "answered",
    });
    expect(await known()).toEqual(["done", true]);
  });
});

describe("loadRequestView: who set the amount", () => {
  webDbTest.for([
    { override: null, overridden: false },
    { override: -45, overridden: true },
    { override: 0, overridden: true },
  ])("says whether the commissioner did (override $override)", async (each, { database }) => {
    const { db } = database.connection;
    const fields = { overrideAdjustmentTenths: each.override };
    const requestId = await insertInventedRequest(db, fields);

    expect(await loadRequestView({ teamId: 1, requestId })).toMatchObject({
      request: { overridden: each.overridden },
    });
  });
});

// IF-CONFIRM-7, FM-CONFIRM-1 to -4: a refusal at Confirm is kept as a request, and its page says
// what ESPN showed when the manager confirmed.
describe("loadRequestView: a request refused at Confirm", () => {
  const refusedEvent = (refusal: Record<string, unknown>) => ({
    eventId: randomUUID(),
    actorType: "manager" as const,
    actorUserId: null,
    eventType: "request_refused" as const,
    payload: { refusal: { outcome: "refused", ...refusal } },
    createdAt: filedAt(5),
  });
  const slot = (name: string, playerId: number, playerName: string) => ({
    slot: name,
    player: { playerId, name: playerName },
  });
  const found = (view: Awaited<ReturnType<typeof loadRequestView>>) => {
    if (view.status !== "found") throw new Error(`expected a request, got ${view.status}`);
    return view;
  };

  webDbTest("gives the starter's designation ESPN showed", async ({ database }) => {
    const { db } = database.connection;
    const requestId = await insertInventedRequest(db, {
      status: "refused",
      reviewReason: null,
      refusalReason: "not_out",
      designationAtRequest: "DAY_TO_DAY",
    });
    await appendEvent(db, requestId, refusedEvent({ reason: "not_out" }));

    expect(found(await loadRequestView({ teamId: 1, requestId })).refusal).toEqual({
      designation: "DAY_TO_DAY",
      replacementSlot: null,
      activeRequest: null,
    });
  });

  webDbTest("gives where ESPN had the replacement", async ({ database }) => {
    const { db } = database.connection;
    const requestId = await insertInventedRequest(
      db,
      {
        status: "refused",
        reviewReason: null,
        refusalReason: "replacement_not_on_bench",
      },
      {
        lineup: {
          starters: [slot("G", 6606, "Damian Lillard"), slot("UTIL", 5144091, "Jeremiah Fears")],
          bench: [],
          injuredReserve: [],
        },
      }
    );
    await appendEvent(db, requestId, refusedEvent({ reason: "replacement_not_on_bench" }));

    expect(found(await loadRequestView({ teamId: 1, requestId })).refusal).toMatchObject({
      replacementSlot: "UTIL",
    });
  });

  webDbTest(
    "names the starter's request it collided with, the team's own only",
    async ({ database }) => {
      const { db } = database.connection;
      const active = await insertInventedRequest(db, {
        status: "executing",
        reviewReason: null,
        replacementPlayerId: 4600663,
        replacementName: "Zach Edey",
      });
      const otherTeams = await insertInventedRequest(db, { teamId: 2, injuredPlayerId: 1 });
      const refusedHere = async (activeRequestId: string) => {
        const requestId = await insertInventedRequest(db, {
          status: "refused",
          reviewReason: null,
          refusalReason: "active_request_exists",
        });
        await appendEvent(
          db,
          requestId,
          refusedEvent({ reason: "active_request_exists", activeRequestId })
        );
        return found(await loadRequestView({ teamId: 1, requestId })).refusal;
      };

      expect(await refusedHere(active)).toMatchObject({
        activeRequest: { requestId: active, title: "Edey in for Lillard", status: "executing" },
      });
      expect(await refusedHere(otherTeams)).toMatchObject({ activeRequest: null });
    }
  );

  webDbTest("gives no refusal on a request that wasn't refused", async ({ database }) => {
    const { db } = database.connection;
    const requestId = await insertInventedRequest(db);

    expect(found(await loadRequestView({ teamId: 1, requestId })).refusal).toBeNull();
  });
});

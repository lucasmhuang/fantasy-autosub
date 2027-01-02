import {
  countsForEspnDay,
  espnDayLabel,
  formatRecentMoment,
  shortNames,
  surname,
  swapName,
} from "@injurysub/domain";
import {
  AdjustmentPanel,
  Button,
  CardStage,
  LineupChanges,
  Notice,
  ReadBack,
  type ReadBackLine,
  RecordList,
  StatusPanel,
  Tracker,
} from "@injurysub/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { faceImageProps } from "../../lib/server/images";
import { pacificCalendarDate } from "../../lib/server/pacific-time";
import type { RequestView, SentEditMove } from "../../lib/server/request-view";
import { commissionerWord, signedPoints } from "./board-copy";
import { addUpTo, adjustmentKind } from "./confirm-copy";
import { arrivalMotion } from "./live-request-state";
import {
  changedLineupSentence,
  recordText,
  requestStatusPanel,
  trackerSteps,
} from "./request-copy";
import { teamHref } from "./starter-pick-state";

type Found = Extract<RequestView, { status: "found" }>;

export type RequestPageViewProps = {
  view: Found;
  zone: string;
  now: Date;
  commissionerName: string | null;
  notice?: ReactNode;
  // The open page's own check for changes, under the status (IF-REQUEST-1).
  live?: ReactNode;
  // Arrived from Confirm: the swap plays once.
  arrived?: boolean;
  // Came straight from Confirm (this load only): a refusal offers the way back to the options.
  fromConfirm?: boolean;
  // What a change seen while the page is open plays, for the stylesheet.
  motion?: string;
  // The page is watching it change, so the status stays a live region once it settles and the
  // change is read out (IF-REQUEST-8).
  announce?: boolean;
};

type Reading = { zone: string; now: Date; commissioner: string };

const MOVING = ["queued", "executing"];
const STOPPED = ["rejected", "withdrawn", "refused"];
const IN_FLIGHT = ["queued", "executing", "awaiting_approval", "needs_review"];

// One of the manager's requests: the swap, where it stands, what ESPN shows, the adjustment, the
// record, and withdraw while it can still be.
export function RequestPageView({
  view,
  zone,
  now,
  commissionerName,
  notice,
  live,
  arrived = false,
  fromConfirm = false,
  motion,
  announce = false,
}: RequestPageViewProps) {
  const reading: Reading = { zone, now, commissioner: commissionerWord(commissionerName) };
  const { request } = view;
  const panel = requestStatusPanel(view, reading);
  const title = swapName(request);
  const changed = changedLineupSentence(view);
  const tracked =
    MOVING.includes(request.status) || (request.status === "completed" && !view.delayed);
  return (
    <div
      className="page flow"
      data-arrival={(arrived && arrivalMotion(request.status)) || undefined}
      data-motion={motion}
    >
      <nav className="backbar">
        <Button asChild variant="ghost" back>
          {fromConfirm && request.status === "refused" ? (
            <Link href={teamHref(request.injuredPlayerId)}>Replacements</Link>
          ) : (
            <Link href="/app/requests">Requests</Link>
          )}
        </Button>
      </nav>
      {notice}
      <div className="cols even">
        <div className="col">
          <SwapTop view={view} />
          <header className="reqhead">
            <h1 className="t-title">{title}</h1>
            <div className="reqhead-subtitle">{headerLine(view, reading)}</div>
          </header>
          {changed !== null && <Notice tone="info">{changed}</Notice>}
          <StatusPanel
            tone={panel.tone}
            word={panel.word}
            who={panel.who}
            sentence={panel.sentence}
            live={announce || MOVING.includes(request.status)}
          >
            {tracked && (
              <Tracker
                steps={trackerSteps(request.status, view.tracker, {
                  owed: request.adjustmentTenths !== 0,
                  zone,
                })}
              />
            )}
          </StatusPanel>
          <RefusedActions view={view} fromConfirm={fromConfirm} />
          {live}
        </div>
        <div className="col">
          <WhatEspnShows view={view} reading={reading} />
          <EspnSilent view={view} reading={reading} />
          <Withdraw view={view} />
          <Adjustment view={view} commissioner={reading.commissioner} />
          <RecordList
            collapsed
            events={view.events.map((event) => ({
              time: formatRecentMoment(event.at, zone, now),
              text: recordText(event.type, title, reading.commissioner, {
                reversal: event.type === "reversed" ? reversalAmount(request) : undefined,
                selfApproval: event.selfApproval,
              }),
            }))}
          />
        </div>
      </div>
    </div>
  );
}

// "Asked Wed 6:41 PM PT · G slot · week 4", and the ESPN day it counts for where the device's
// date isn't ESPN's (IF-TIME-2).
function headerLine(view: Found, reading: Reading): string {
  const { request } = view;
  const asked = `Asked ${formatRecentMoment(request.requestMoment, reading.zone, reading.now)}`;
  const counts = countsForEspnDay(
    request.requestMoment,
    reading.zone,
    pacificCalendarDate(request.requestMoment)
  );
  const day = counts === null ? "" : ` · counts for ${counts}`;
  return `${asked} · ${request.injuredSlot} slot · week ${request.matchupPeriodId}${day}`;
}

// The slot the replacement takes, which a rearrangement makes another than the starter's, and the
// other starters who move.
function landingSlot(view: Found): string {
  return view.moves?.at(-1)?.toSlot ?? view.request.injuredSlot;
}

function otherMoves(view: Found): SentEditMove[] {
  return view.moves?.slice(1, -1) ?? [];
}

// The card stage while it's in line, running or done; two lines once it waits or stopped (E6).
function SwapTop({ view }: { view: Found }) {
  const { request } = view;
  const waiting = !MOVING.includes(request.status) && request.status !== "completed";
  if (waiting) {
    const [coming, going, moving] = STOPPED.includes(request.status)
      ? ["Would come off the bench.", "Would go to the bench.", "Would move"]
      : request.status === "reversed"
        ? ["Came off the bench.", "Went to the bench.", "Moved"]
        : ["Will come off the bench.", "Will go to the bench.", "Will move"];
    return (
      <LineupChanges
        title="The swap asked for"
        changes={[
          {
            slot: landingSlot(view),
            name: request.replacementName,
            text: coming,
            face: faceImageProps(String(request.replacementPlayerId), 54),
          },
          ...otherMoves(view).map((move) => ({
            slot: move.toSlot,
            name: move.name,
            text: `${moving} from ${move.fromSlot}.`,
            face: faceImageProps(String(move.playerId), 54),
          })),
          {
            slot: "BN",
            bench: true,
            out: true,
            name: request.injuredName,
            text: going,
            face: faceImageProps(String(request.injuredPlayerId), 54),
          },
        ]}
      />
    );
  }
  return (
    <CardStage
      done={request.status === "completed" && !request.rehearsal}
      sheen="cued"
      incoming={{
        name: request.replacementName,
        surname: surname(request.replacementName),
        slot: landingSlot(view),
        average: "",
        face: faceImageProps(String(request.replacementPlayerId), 170, { eager: true }),
      }}
      outgoing={{
        name: request.injuredName,
        surname: surname(request.injuredName),
        face: faceImageProps(String(request.injuredPlayerId), 150, { eager: true }),
      }}
    />
  );
}

// Refused at Confirm: the starter's standing request, and the way back to Team (IF-CONFIRM-7).
function RefusedActions({ view, fromConfirm }: { view: Found; fromConfirm: boolean }) {
  if (view.request.status !== "refused") return null;
  const standing = view.refusal?.activeRequest ?? null;
  return (
    <>
      {standing !== null && (
        <Button asChild variant="ghost" className="w-full">
          <Link href={`/app/requests/${standing.requestId}`}>See that request</Link>
        </Button>
      )}
      {fromConfirm && (
        <Button asChild variant="primary" className="w-full">
          <Link href="/app">Back to Team</Link>
        </Button>
      )}
    </>
  );
}

// One final line, dated by the reversal, cancelling the adjustment; none when nothing was owed.
function ReversalAdjustment({ view }: { view: Found }) {
  const { request } = view;
  const amount = reversalAmount(request);
  const reversal = view.events.findLast((event) => event.type === "reversed");
  if (amount === undefined || reversal === undefined) {
    return <AdjustmentPanel total={null} state="Final" lines={[]} />;
  }
  const day = espnDayLabel(pacificCalendarDate(reversal.at));
  return (
    <AdjustmentPanel
      total={amount}
      state="Final"
      lines={[
        {
          who: `Reversal · ${day}`,
          amount,
          note: `Cancels the ${signedPoints(request.adjustmentTenths)} adjustment`,
        },
      ]}
    />
  );
}

// In progress while ESPN stopped answering after the lineup change: what was sent, and the
// silence since (FM-REQUEST-2).
function EspnSilent({ view, reading }: { view: Found; reading: Reading }) {
  const sentAt = view.tracker.lineupSentAt;
  if (view.request.status !== "executing" || !view.delayed || sentAt === null) return null;
  return (
    <ReadBack
      title="ESPN"
      lines={[
        {
          kind: "waiting",
          text: `Lineup change sent ${formatRecentMoment(sentAt, reading.zone, reading.now)}`,
          when: "ESPN hasn't answered since.",
        },
      ]}
    />
  );
}

// Done: what ESPN shows now. A rehearsal: what it would have sent.
function WhatEspnShows({ view, reading }: { view: Found; reading: Reading }) {
  const { request, tracker } = view;
  if (request.status !== "completed") return null;
  const moved = otherMoves(view);
  const short = shortNames([
    ...[request.replacementName, request.injuredName],
    ...moved.map((move) => move.name),
  ]);
  const coming = short(request.replacementName);
  const going = short(request.injuredName);
  const amount = signedPoints(request.adjustmentTenths);
  if (request.rehearsal) {
    const lines: ReadBackLine[] = [
      {
        kind: "pending",
        text: `Lineup: ${coming} BN → ${landingSlot(view)}, ${moved.map((move) => `${short(move.name)} ${move.fromSlot} → ${move.toSlot}, `).join("")}${going} ${request.injuredSlot} → BN`,
        when: "Not sent",
      },
    ];
    if (request.adjustmentTenths !== 0)
      lines.push({ kind: "pending", text: `Adjustment ${amount}`, when: "Not sent" });
    return <ReadBack title="Would have sent" lines={lines} />;
  }
  const on = (at: Date | null) =>
    at === null ? "" : `On ESPN ${formatRecentMoment(at, reading.zone, reading.now)}`;
  const lines: ReadBackLine[] = [
    {
      kind: "ok",
      text: `${[
        `${coming} at ${landingSlot(view)}`,
        ...moved.map((move) => `${short(move.name)} at ${move.toSlot}`),
      ].join(", ")}, ${going} on the bench`,
      when: on(tracker.lineupVerifiedAt),
    },
  ];
  if (request.adjustmentTenths !== 0) {
    lines.push({
      kind: "ok",
      text: `${amount} adjustment, week ${request.matchupPeriodId}`,
      when: on(tracker.adjustmentVerifiedAt),
    });
  }
  return <ReadBack title="What ESPN shows now" lines={lines} />;
}

// Withdraw behind a disclosure that asks to be sure; "Too late" once the lineup went to ESPN.
function Withdraw({ view }: { view: Found }) {
  const { request } = view;
  const going = surname(request.injuredName);
  if (!view.canWithdraw) {
    // Still under way, but its lineup change went (or is going) to ESPN (FM-REQUEST-4).
    return IN_FLIGHT.includes(request.status) ? (
      <p className="text-[12px] text-text-meta">Too late to withdraw.</p>
    ) : null;
  }
  return (
    <details className="withdraw">
      <summary className="btn-sec">Withdraw request</summary>
      <section className="panel stack-12 mt-(--space-8)" aria-labelledby="h-withdraw">
        <h2 id="h-withdraw" className="t-label">
          Withdraw this request?
        </h2>
        <p className="text-[14px] text-text-2">
          {`${going} is free for a new request, which would count from its own time.`}
        </p>
        <form action={`/requests/${request.requestId}/withdraw`} method="post">
          <Button type="submit" variant="primary" className="w-full">
            Withdraw request
          </Button>
        </form>
        {/* Reloads the page with the question closed (IF-REQUEST-4), with no script: a Link to the
            same page would keep the disclosure open. */}
        <form action={`/app/requests/${request.requestId}`} method="get">
          <Button type="submit" variant="quiet" className="w-full">
            Keep it
          </Button>
        </form>
      </section>
    </details>
  );
}

// A reversal cancels the request's adjustment: the opposite amount (FS-REQUEST-15).
function reversalAmount(request: Found["request"]): string | undefined {
  const cancelled = request.adjustmentTenths;
  return cancelled === null || cancelled === 0 ? undefined : signedPoints(-cancelled);
}

function Adjustment({ view, commissioner }: { view: Found; commissioner: string }) {
  const { request } = view;
  if (STOPPED.includes(request.status)) return null;
  if (request.status === "reversed") return <ReversalAdjustment view={view} />;
  const state = request.adjustmentIsFinal ? "Final" : "Projected";
  const { adjustmentTenths } = request;
  const total = adjustmentTenths === 0 ? null : signedPoints(adjustmentTenths);
  if (!addUpTo(view.breakdown, adjustmentTenths)) {
    const who = adjustmentTenths === null ? `${commissioner} sets this one.` : null;
    const set = request.overridden ? `Set by ${commissioner}.` : null;
    const foot = [who ?? set, ...tookEffect(view)].filter((note) => note !== null).join(" ");
    return <AdjustmentPanel total={total} state={state} lines={[]} foot={foot || undefined} />;
  }
  const dateOf = (day: number) => dateOfDay(view, day);
  return (
    <AdjustmentPanel
      total={total}
      state={state}
      lines={view.breakdown.map((line) => ({
        who: `${surname(line.name)} · ${dateOf(line.day)}`,
        amount: signedPoints(line.tenths),
        kind: adjustmentKind(line),
      }))}
      foot={adjustmentFoot(view)}
    />
  );
}

// An ESPN day as a date, counted from the day the request was asked.
function dateOfDay({ request }: Found, day: number): string {
  const askedDate = pacificCalendarDate(request.requestMoment);
  const shifted = new Date(
    Date.parse(`${askedDate}T00:00:00Z`) + (day - request.requestDay) * 86_400_000
  );
  return espnDayLabel(shifted.toISOString().slice(0, 10));
}

// The day ESPN took the swap, once final, when it wasn't the day it was asked (SC-REQUEST-2).
function tookEffect(view: Found): string[] {
  const { adjustmentIsFinal, effectiveDay, requestDay } = view.request;
  if (!adjustmentIsFinal || effectiveDay === null || effectiveDay === requestDay) return [];
  return [`Took effect ${dateOfDay(view, effectiveDay)}.`];
}

// Why an earlier swap's lines are here (FS-REQUEST-14), then, until final, that it can change.
function adjustmentFoot(view: Found): string | undefined {
  const notes = [
    view.creditGivenBackFor === null
      ? null
      : `${surname(view.request.injuredName)} came in for ${surname(view.creditGivenBackFor)} earlier this week, so only the points that counted for him come off.`,
    view.request.adjustmentIsFinal ? null : "Can change until the swap shows on ESPN.",
    ...tookEffect(view),
  ].filter((note) => note !== null);
  return notes.length === 0 ? undefined : notes.join(" ");
}

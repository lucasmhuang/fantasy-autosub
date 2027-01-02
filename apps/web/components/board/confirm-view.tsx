import {
  countsForEspnDay,
  espnDayChangeTime,
  espnDayLabel,
  formatMoment,
  surname,
  swapName,
} from "@injurysub/domain";
import {
  AdjustmentPanel,
  Button,
  Foil,
  Icon,
  LineupChanges,
  Notice,
  PlayerCard,
  SectionHeader,
  WeekStrip,
} from "@injurysub/ui";
import type { ReactNode } from "react";
import { faceImageProps, logoImageProps } from "../../lib/server/images";
import { pacificCalendarDate } from "../../lib/server/pacific-time";
import type { ConfirmationView } from "../../lib/server/requests";
import { FreshTime } from "../shell/fresh-time";
import { commissionerWord, forfeitText, points, signedPoints } from "./board-copy";
import {
  adjustmentKind,
  afterYouConfirm,
  confirmButtonLabel,
  confirmSubtitle,
  lineupChangeRows,
  unknownAdjustment,
  weekStrip,
} from "./confirm-copy";
import { ConfirmSubmit } from "./confirm-submit";
import { gamesLeftText } from "./option-copy";
import { teamHref } from "./starter-pick-state";

export type Confirmable = Extract<ConfirmationView, { status: "confirm" }>;

export type ConfirmViewProps = {
  view: Confirmable;
  zone: string;
  now: Date;
  commissionerName: string | null;
  // The answer to a Confirm that recorded nothing (the edit or week changed, ESPN unreachable).
  notice?: ReactNode;
};

const PUBLIC =
  "Can change until the swap shows on ESPN. It posts publicly on ESPN's activity feed.";

// Confirm: the swap, the adjustment it would post, what happens next, and the one action.
export function ConfirmView({ view, zone, now, commissionerName, notice }: ConfirmViewProps) {
  const commissioner = commissionerWord(commissionerName);
  const { route } = view;
  const edit = view.option.edit ?? { items: [], movedStarters: 0 };
  const amount = signedPoints(view.projection?.totalTenths ?? 0);
  const unknown = view.unknownEarlier !== null;
  const owed = (view.projection?.totalTenths ?? 0) !== 0;
  const chooseHref = teamHref(view.starter.playerId);
  const changes = lineupChangeRows(edit);
  return (
    <div className="page flow">
      {view.changedFrom === null ? (
        notice
      ) : (
        <Notice tone="wait">
          {`Your ESPN lineup changed: ${surname(view.changedFrom.now)} moves now, not ${surname(view.changedFrom.before)}. Nothing was recorded.`}
        </Notice>
      )}
      <nav className="backbar">
        <Button asChild variant="ghost" back>
          <a href={chooseHref}>Replacements</a>
        </Button>
      </nav>
      <header className="titleblock">
        <h1 className="t-title">
          {swapName({ injuredName: view.starter.name, replacementName: view.option.name })}
        </h1>
        <div className="titleblock-subtitle">{confirmSubtitle(route, edit, commissioner)}</div>
      </header>
      <SwapPair view={view} />
      <EspnDayNotice view={view} zone={zone} now={now} />
      <StillPlays starter={view.starter} />
      <BeforeRequestPoints view={view} zone={zone} />
      {changes.length > 0 && (
        <LineupChanges
          aside={edit.items.length === 2 ? "No one else moves" : undefined}
          changes={changes.map((change) => ({
            ...change,
            face: faceImageProps(String(change.playerId), 54),
            out: change.bench,
          }))}
        />
      )}
      <PointsToday view={view} />
      <Adjustment view={view} commissioner={commissioner} />
      <section className="after" aria-labelledby="h-after">
        <SectionHeader id="h-after">After you confirm</SectionHeader>
        <p>
          {afterYouConfirm(
            { route, edit, amount, owed, rulesHeld: view.rulesHeld === true, unknown },
            commissioner
          )}
        </p>
      </section>
      <form className="confirm-bar" action="/requests" method="post">
        <input type="hidden" name="injured" value={view.starter.playerId} />
        <input type="hidden" name="replacement" value={view.option.playerId} />
        <input type="hidden" name="idempotencyKey" value={view.idempotencyKey} />
        <input type="hidden" name="edit" value={view.editShown} />
        <input type="hidden" name="period" value={view.matchupPeriodId} />
        <ConfirmSubmit
          label={confirmButtonLabel(
            route,
            unknown ? null : owed ? amount : "0.0",
            commissioner,
            view.changedFrom !== null
          )}
        />
        <Button asChild variant="quiet">
          <a href={chooseHref}>Back to replacements</a>
        </Button>
      </form>
    </div>
  );
}

const FINISHES: Partial<Record<Confirmable["starter"]["designation"], "out" | "suspended">> = {
  OUT: "out",
  SUSPENSION: "suspended",
};

function SwapPair({ view }: { view: Confirmable }) {
  const { starter, option } = view;
  const finish = FINISHES[starter.designation];
  const into = option.edit?.items.at(-1)?.toSlot ?? starter.slot;
  // A corner shows the team's logo; the band names the team only where there's none, or a stamp.
  const incomingLogo = logoImageProps(option.proTeam, 26);
  const outgoingLogo = finish === undefined ? logoImageProps(starter.proTeam, 26) : null;
  return (
    <section className="swap-pair" aria-label="The swap">
      <div>
        <div className="t-eyebrow label">To the bench</div>
        <PlayerCard
          size="m"
          surname={surname(starter.name)}
          team={starter.proTeam}
          face={faceImageProps(String(starter.playerId), 170, { eager: true })}
          number={forfeitText(starter.forfeitTenths)}
          numberLabel="Forfeits"
          fact={`${starter.slot}${outgoingLogo === null ? ` · ${starter.proTeam}` : ""}`}
          logo={outgoingLogo}
          finish={finish}
        />
      </div>
      <div className="arrow" aria-hidden="true">
        <Icon name="move" size={20} />
      </div>
      <div>
        <div className="t-eyebrow label into">Into the lineup</div>
        <Foil confirmed>
          <PlayerCard
            size="m"
            surname={surname(option.name)}
            team={option.proTeam}
            logo={incomingLogo}
            face={faceImageProps(String(option.playerId), 170, { eager: true })}
            number={
              option.seasonAveragePoints === null ? "—" : option.seasonAveragePoints.toFixed(1)
            }
            numberLabel="Season avg"
            fact={`${into}${incomingLogo === null ? ` · ${option.proTeam}` : ""} · ${gamesLeftText(option)}`}
          />
        </Foil>
      </div>
    </section>
  );
}

// After midnight east of Pacific, before ESPN's day changes, the swap still counts for ESPN's day
// (IF-CONFIRM-9); the time comes from domain, never written as copy.
function EspnDayNotice({ view, zone, now }: { view: Confirmable; zone: string; now: Date }) {
  const today = view.week.days.find((day) => day.scoringPeriodId === view.week.today)?.date;
  // Only while ESPN's day is the clock's Pacific date: a stale or recorded day says nothing.
  const current = today !== undefined && today === pacificCalendarDate(now);
  const label = current && today ? countsForEspnDay(now, zone, today) : null;
  if (label === null) return null;
  return (
    <Notice tone="info">
      {`This swap counts for ${label}: ESPN's day doesn't change until ${espnDayChangeTime(now, zone)}. ${surname(view.option.name)}'s points from earlier that day won't count.`}
    </Notice>
  );
}

// A starter who isn't OUT or suspended can still play this week: said before the tap.
function StillPlays({ starter }: Pick<Confirmable, "starter">) {
  if (FINISHES[starter.designation] !== undefined) return null;
  if (starter.gamesLeft === 0 && starter.gameState?.phase !== "live") return null;
  return (
    <Notice tone="taken">
      {`${surname(starter.name)} can still play this week, and those points won't count.`}
    </Notice>
  );
}

// ESPN takes a starter's points from today off with the lineup change, so the adjustment leaves
// them out and comes to less than he forfeits.
function PointsToday({ view }: { view: Confirmable }) {
  const { starter, week } = view;
  const today = starter.startingDays.find((day) => day.scoringPeriodId === week.today);
  if (view.unknownEarlier !== null || today === undefined || today.points === 0) return null;
  return (
    <Notice tone="info">
      {`${surname(starter.name)}'s ${points(today.points)} today comes off with the lineup change, so it isn't in the adjustment.`}
    </Notice>
  );
}

// Points the replacement scored before the request don't count (D12): said before the tap.
function BeforeRequestPoints({ view, zone }: { view: Confirmable; zone: string }) {
  const { option } = view;
  if (!option.warnings.includes("already_scored")) return null;
  const name = surname(option.name);
  const so = points(option.weekPoints);
  const lead =
    option.gameState?.phase === "live"
      ? `${name} is playing now: ${so} pts so far (`
      : `${name} has ${so} pts this week (`;
  return (
    <Notice tone="taken">
      {lead}
      <FreshTime at={view.readAt} time={formatMoment(new Date(view.readAt), zone, "time")} />
      {"). Whatever he has when you confirm won't count; everything after will."}
    </Notice>
  );
}

function Adjustment({ view, commissioner }: { view: Confirmable; commissioner: string }) {
  if (view.unknownEarlier !== null) {
    return <Notice tone="wait">{unknownAdjustment(view.unknownEarlier, commissioner)}</Notice>;
  }
  const lines = view.projection?.lines ?? [];
  const dates = new Map(view.week.days.map((day) => [day.scoringPeriodId, day.date]));
  const total = view.projection?.totalTenths ?? 0;
  const held = view.rulesHeld === true && total !== 0 && (
    <Notice tone="wait">
      {`${commissioner} posts this adjustment by hand: the league's ESPN settings differ from InjurySub's.`}
    </Notice>
  );
  if (lines.length === 0) {
    return <AdjustmentPanel total={null} state="Projected" lines={[]} />;
  }
  const netByDay = new Map<number, number>();
  for (const line of lines) {
    const net = (netByDay.get(line.day) ?? 0) + line.tenths;
    if (net === 0) netByDay.delete(line.day);
    else netByDay.set(line.day, net);
  }
  return (
    <AdjustmentPanel
      total={total === 0 ? null : signedPoints(total)}
      state="Projected"
      notice={held || undefined}
      lines={lines.map((line) => {
        const date = dates.get(line.day);
        return {
          who: `${surname(line.name)}${date ? ` · ${espnDayLabel(date)}` : ""}`,
          amount: signedPoints(line.tenths),
          kind: adjustmentKind(line),
        };
      })}
      strip={<WeekStrip {...weekStrip(view.week.days, netByDay)} />}
      foot={total === 0 ? "Can change until the swap shows on ESPN." : PUBLIC}
    />
  );
}

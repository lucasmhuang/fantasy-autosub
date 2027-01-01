import { cn } from "../lib/cn";
import { Icon } from "./icon";
import { type FaceImage, PlayerFace } from "./player-face";
import { StatusPill } from "./status-pill";
import { teamStyle } from "./team";

export type BoardRowProps = {
  slot: string;
  name: string;
  team?: string | null;
  // The team's logo, faint behind the slot label; none for a free agent.
  logo?: string | null;
  face?: FaceImage | null;
  // Team · next game or game state ("GS · 7:00 PM PT vs SAC", "Live, Q3 @ CHA").
  meta: string;
  // Only while ESPN says the game is on.
  live?: boolean;
  dayToDay?: boolean;
  // A bench player designated OUT or suspended, said in his meta line.
  pill?: "out" | "suspended";
  bench?: boolean;
  // His points this week, or a dash while they're unknown.
  weekPoints: string;
  gamesPlayed: number;
  gamesLeft: number;
  // It opens his card in its place.
  opens?: boolean;
};

// His games this week as dots: filled for played, hollow for left.
function GamePips({ played, left }: { played: number; left: number }) {
  const total = played + left;
  if (total === 0) return null;
  return (
    <div className="pips" role="img" aria-label={`${played} of ${total} games played`}>
      {Array.from({ length: total }, (_, index) => (
        <span key={index} className={cn("pip", index < played && "is-played")} />
      ))}
    </div>
  );
}

function RowMeta({
  meta,
  live,
  dayToDay,
  pill,
}: Pick<BoardRowProps, "meta" | "live" | "dayToDay" | "pill">) {
  return (
    <div className="row-meta">
      {pill === "out" && (
        <StatusPill kind="out" small>
          OUT
        </StatusPill>
      )}
      {pill === "suspended" && (
        <StatusPill kind="suspended" small>
          Suspended
        </StatusPill>
      )}
      {live && <span className="live" aria-label="Live" />}
      <span>{dayToDay ? `Day-to-day · ${meta}` : meta}</span>
    </div>
  );
}

// One player in the board's list, in ESPN's slot order.
export function BoardRow({
  slot,
  name,
  team,
  logo,
  face,
  bench = false,
  weekPoints,
  gamesPlayed,
  gamesLeft,
  opens = false,
  ...meta
}: BoardRowProps) {
  return (
    <div className={cn("row", bench && "is-bench")} style={teamStyle(team)}>
      <div className="row-slot">
        {logo && <img className="row-logo" src={logo} alt="" />}
        {slot}
      </div>
      <div className="row-face">
        <PlayerFace image={face} />
      </div>
      <div className="min-w-0">
        <div className="row-name ellipsis">{name}</div>
        <RowMeta {...meta} />
      </div>
      <div>
        <div className="row-pts">{weekPoints}</div>
        <div className="row-under">
          <GamePips played={gamesPlayed} left={gamesLeft} />
          {opens && <Icon name="chevron-down" size={14} className="opens" />}
        </div>
      </div>
    </div>
  );
}

export type BoardRowGapProps = {
  slot: string;
  name: string;
  weekPoints: string;
  suspended?: boolean;
  // No one is in the slot.
  empty?: boolean;
};

// The OUT (or suspended) starter's place in the list, while his card sits above it; or a slot with
// no one in it.
export function BoardRowGap({
  slot,
  name,
  weekPoints,
  suspended = false,
  empty = false,
}: BoardRowGapProps) {
  return (
    <div className={cn("row-gap", suspended && "is-susp")}>
      <div className="row-slot">{slot}</div>
      <div className="min-w-0">
        <div className="row-name ellipsis">{name}</div>
        {!empty && <div className="row-meta">{suspended ? "Suspended" : "OUT"}</div>}
      </div>
      <div className="row-pts">{weekPoints}</div>
    </div>
  );
}

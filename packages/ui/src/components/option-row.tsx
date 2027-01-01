import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { type FaceImage, PlayerFace } from "./player-face";
import { teamStyle } from "./team";

// What he's worth as a bar, with a mark where keeping the starter stands; shares of one scale.
export type WorthBar = { share: number; keeping: number | null };

export type OptionRowProps = {
  name: string;
  team?: string | null;
  face?: FaceImage | null;
  // Team · positions · season average ("MIN · PF/C · avg 27.8").
  meta: string;
  bar?: WorthBar | null;
  // "3 games left · Fri, Sat, Sun", after his game's state while it's on.
  games: string;
  live?: boolean;
  // Against keeping the starter ("+12"), and whether it's better.
  gain?: { text: string; better: boolean } | null;
  // Other starters who move, points that won't count, or why he isn't valid.
  notes?: ReactNode;
  // Confirm; none for a player who isn't valid.
  href?: string;
  // The spoken label: the full name, the route and what he's worth.
  label: string;
};

const percent = (share: number) => `${Math.min(100, Math.max(0, share * 100))}%`;

function Worth({ share, keeping }: WorthBar) {
  return (
    <div className="worth" aria-hidden="true">
      <span className="worth-fill" style={{ width: percent(share) }} />
      {keeping !== null && (
        <span className="worth-mark" style={{ left: `min(${percent(keeping)}, 100% - 2px)` }} />
      )}
    </div>
  );
}

// One bench player on Choose, a row: who he is, what he's worth, and what picking him changes.
export function OptionRow(props: OptionRowProps) {
  const { name, team, face, meta, bar, games, live = false, gain, notes, href, label } = props;
  const body = (
    <>
      <div className="orow-face">
        <PlayerFace image={face} className="hs" />
      </div>
      <div className="orow-body">
        <div className="orow-name">{name}</div>
        <div className="orow-meta">{meta}</div>
        {bar && <Worth {...bar} />}
        <div className="orow-meta">
          {live && <span className="live mr-[5px] align-[1px]" />}
          {games}
        </div>
      </div>
      {gain && (
        <div className={cn("orow-gain", gain.better && "is-better")}>
          <b>{gain.text}</b>
          <span>vs keeping</span>
        </div>
      )}
      {notes && <div className="orow-notes">{notes}</div>}
    </>
  );
  if (!href) {
    return (
      <div className="orow is-not-valid" style={teamStyle(team)}>
        {body}
      </div>
    );
  }
  return (
    <a className="orow" style={teamStyle(team)} href={href} aria-label={label}>
      {body}
    </a>
  );
}

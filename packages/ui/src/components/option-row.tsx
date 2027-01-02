import type { ReactNode } from "react";
import { type FaceImage, PlayerFace } from "./player-face";
import { teamStyle } from "./team";

export type OptionRowProps = {
  name: string;
  team?: string | null;
  face?: FaceImage | null;
  // Team · positions · season average ("MIN · PF/C · avg 27.8").
  meta: string;
  // "3 games left · Fri, Sat, Sun", after his game's state while it's on.
  games: string;
  live?: boolean;
  // His points this week that a swap leaves out ("38.7 already scored won't count").
  alreadyScored?: string | null;
  // What he's projected to score from here on, in whole points ("34").
  projected?: string | null;
  // Other starters who move, or why he isn't valid.
  notes?: ReactNode;
  // Confirm; none for a player who isn't valid.
  href?: string;
  // The spoken label: the full name, the route and what he projects to.
  label: string;
};

// One bench player on Choose, a row: who he is, what he projects to, and what picking him changes.
export function OptionRow(props: OptionRowProps) {
  const { name, team, face, meta, games, live = false, alreadyScored, projected } = props;
  const { notes, href, label } = props;
  const body = (
    <>
      <div className="orow-face">
        <PlayerFace image={face} className="hs" />
      </div>
      <div className="orow-body">
        <div className="orow-name">{name}</div>
        <div className="orow-meta">{meta}</div>
        <div className="orow-meta">
          {live && <span className="live mr-[5px] align-[1px]" />}
          {games}
        </div>
        {alreadyScored && <div className="orow-meta">{alreadyScored}</div>}
      </div>
      {projected && (
        <div className="orow-projected">
          <b>{projected}</b>
          <span>projected</span>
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

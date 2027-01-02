import type { ReactNode } from "react";
import { type FaceImage, PlayerFace } from "./player-face";
import { teamStyle } from "./team";

export type OptionStats = {
  seasonAverage: string;
  // His games left, and their days ("Fri, Sat, Sun").
  gamesLeft: string;
  gameDays: string;
  // His points this week, which a swap leaves out; null with none.
  wontCount: string | null;
  // What he projects to from here on, in whole points; null when it can't be told.
  projected: string | null;
};

export type OptionRowProps = {
  name: string;
  team?: string | null;
  face?: FaceImage | null;
  // Team · positions, and his status when he may not play ("MIN · PF/C").
  meta: string;
  // His game while it's on ("Live, Q3 @ HOU").
  live?: string | null;
  // None for a player who isn't valid.
  stats?: OptionStats;
  // Other starters who move, or why he isn't valid.
  notes?: ReactNode;
  // Confirm; none for a player who isn't valid.
  href?: string;
  // The spoken label: the full name, the route and what he projects to.
  label: string;
};

function Stats({ seasonAverage, gamesLeft, gameDays, wontCount }: OptionStats) {
  return (
    <dl className="orow-stats">
      <div>
        <dt>Season avg</dt>
        <dd>{seasonAverage}</dd>
      </div>
      <div>
        <dt>Games left</dt>
        <dd>
          {gamesLeft} {gameDays && <em>{gameDays}</em>}
        </dd>
      </div>
      <div>
        <dt>Won't count</dt>
        <dd className="orow-lost">{wontCount === null ? "—" : <s>{wontCount}</s>}</dd>
      </div>
    </dl>
  );
}

// One player who could come in, a row: who he is, his numbers in columns, and what picking him
// projects to and changes.
export function OptionRow(props: OptionRowProps) {
  const { name, team, face, meta, live, stats, notes, href, label } = props;
  const body = (
    <>
      <div className="orow-face">
        <PlayerFace image={face} className="hs" />
      </div>
      <div className="orow-body">
        <div className="orow-name">{name}</div>
        <div className="orow-meta">{meta}</div>
        {live && (
          <div className="orow-meta">
            <span className="live mr-[5px] align-[1px]" />
            {live}
          </div>
        )}
      </div>
      {stats && <Stats {...stats} />}
      {stats && (
        <div className="projected">
          <b>{stats.projected ?? "—"}</b>
          <span>if you swap</span>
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

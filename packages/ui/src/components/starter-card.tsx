import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { type FaceImage, PlayerFace } from "./player-face";
import { type PlayerStatus, PlayerStatusPill } from "./status-pill";
import { teamStyle } from "./team";

// A day of his week: the points it counted for ("8.2"), his opponent still to come ("@GS"), or why
// there's neither.
export type StarterCardDay = {
  day: string;
  text: string;
  kind: "counted" | "to-come" | "none";
  today?: boolean;
};

const DAY_CLASSES = { counted: "is-counted", "to-come": "is-to-come", none: null } as const;

export type StarterCardProps = {
  name: string;
  slot: string;
  team?: string | null;
  face?: FaceImage | null;
  // Team · positions ("SAC · PF/C").
  teamLine: string;
  status?: PlayerStatus;
  // His points this week, as a swap would forfeit them.
  forfeit: string;
  days: StarterCardDay[];
  // Why his points are fewer than he scored, or unknown.
  note?: string | null;
  // What keeping him projects to this week, and what it's made of; none when it can't be told.
  keep?: { name: string; from: string; projected: string } | null;
  // His request, or why no one fits.
  children?: ReactNode;
};

function StarterArt(props: StarterCardProps) {
  const { name, slot, team, face, teamLine, status, forfeit } = props;
  return (
    <div className="starter-art" style={teamStyle(team)}>
      <PlayerFace image={face} className="hs" />
      <div className="copy">
        <div className="flex items-center gap-(--space-8)">
          <span className="out-slot">{slot}</span>
          {status && <PlayerStatusPill status={status} />}
        </div>
        <h2 className="starter-name">{name}</h2>
        <div className="starter-meta">{teamLine}</div>
        <div className="t-eyebrow starter-label">A swap forfeits</div>
        <div className="starter-points">{forfeit}</div>
      </div>
    </div>
  );
}

// The starter picked from the roster: what a swap forfeits, his week by day, and what keeping him
// projects to, over the column his replacements' projections stand in.
export function StarterCard(props: StarterCardProps) {
  const { status, days, note, keep, children } = props;
  return (
    <div
      className={cn(
        "starter",
        status === "out" && "is-out",
        status === "suspended" && "is-suspended"
      )}
    >
      <StarterArt {...props} />
      <div className="starter-body">
        <div className="starter-week" role="group" aria-label="His week by day">
          {days.map((each, index) => (
            <div
              key={`${each.day}-${index}`}
              className={cn(DAY_CLASSES[each.kind], each.today && "is-today")}
              aria-current={each.today ? "date" : undefined}
            >
              <span>{each.day}</span>
              <b>{each.text}</b>
            </div>
          ))}
        </div>
        {note && <p className="starter-note">{note}</p>}
        {children}
      </div>
      {keep && (
        <div className="starter-keep">
          <div className="min-w-0">
            <div className="starter-keep-name">{`Keep ${keep.name}`}</div>
            <div className="starter-meta">{keep.from}</div>
          </div>
          <div className="projected">
            <b>{keep.projected}</b>
            <span>if you keep</span>
          </div>
        </div>
      )}
    </div>
  );
}

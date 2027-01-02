import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { BoardRow, type BoardRowProps } from "./board-row";
import { Icon } from "./icon";
import { type FaceImage, PlayerFace } from "./player-face";
import { StatusPill } from "./status-pill";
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

export type StarterFact = { label: string; value: string; unit: string };

export type StarterCardProps = {
  // The row that opens his card.
  row: BoardRowProps;
  face?: FaceImage | null;
  // Team · positions ("SAC · PF/C").
  teamLine: string;
  // His points this week, as a swap would forfeit them.
  points: string;
  pointsLabel: string;
  days: StarterCardDay[];
  // Why his points are fewer than he scored.
  note?: string | null;
  // This week and the season, both per game, and his games left.
  facts: StarterFact[];
  // The action and what it costs, his request, or why no one fits; none when nothing can be asked.
  children?: ReactNode;
};

function StarterArt({ row, face, teamLine, points, pointsLabel }: StarterCardProps) {
  return (
    <div className="starter-art" style={teamStyle(row.team)}>
      <PlayerFace image={face} className="hs" />
      <Icon name="chevron-down" size={18} className="closes" />
      <div className="copy">
        <div className="flex items-center gap-(--space-8)">
          <span className="out-slot">{row.slot}</span>
          {row.dayToDay && <StatusPill kind="day-to-day">Day-to-day</StatusPill>}
        </div>
        <div className="starter-name">{row.name}</div>
        <div className="starter-meta">{teamLine}</div>
        <div className="starter-points">{points}</div>
        <div className="starter-unit">{pointsLabel}</div>
      </div>
    </div>
  );
}

// A starter who isn't OUT or suspended: his row, which opens his card in its place. A native
// disclosure, so it works without script; the card's top closes it again.
export function StarterCard(props: StarterCardProps) {
  const { row, days, note, facts, children } = props;
  return (
    <details className="starter">
      <summary>
        <div className="starter-fold is-row">
          <div className="starter-inner">
            <BoardRow {...row} opens />
          </div>
        </div>
        <div className="starter-fold is-art">
          <div className="starter-inner">
            <StarterArt {...props} />
          </div>
        </div>
      </summary>
      <div className="starter-inner">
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
          <dl className="starter-facts">
            {facts.map(({ label, value, unit }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <b>{value}</b> {unit}
                </dd>
              </div>
            ))}
          </dl>
          {children}
        </div>
      </div>
    </details>
  );
}

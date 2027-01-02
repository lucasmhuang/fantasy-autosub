import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { Icon, type IconName } from "./icon";

// A request's or a player's status as a word in a pill. The consumer gives the word; its kind
// sets the colour and the glyph, so colour never carries the meaning alone.
const PILLS = {
  waiting: { className: "pill-wait", glyph: "clock" },
  "in-line": { className: "pill-queued", glyph: "dots" },
  "in-progress": { className: "pill-busy", glyph: "ring" },
  done: { className: "pill-ok", glyph: "check" },
  stopped: { className: "pill-neutral", glyph: "cross" },
  undone: { className: "pill-neutral", glyph: "back" },
  out: { className: "pill-out", glyph: null },
  suspended: { className: "pill-wait", glyph: null },
  "day-to-day": { className: "pill-neutral", glyph: null },
  label: { className: "pill-outline", glyph: null },
} satisfies Record<string, { className: string; glyph: IconName | null }>;

export type PillKind = keyof typeof PILLS;

export type StatusPillProps = {
  kind: PillKind;
  // The card size.
  small?: boolean;
  children: ReactNode;
};

export function StatusPill({ kind, small = false, children }: StatusPillProps) {
  const { className, glyph } = PILLS[kind];
  return (
    <span className={cn("pill", className, small && "pill-s")}>
      {glyph && <Icon name={glyph} size={12} strokeWidth={2.4} />}
      {children}
    </span>
  );
}

// Why a player may not play, as ESPN lists him.
export type PlayerStatus = "out" | "suspended" | "day-to-day";

const STATUS_WORDS: Record<PlayerStatus, { word: string; short: string }> = {
  out: { word: "OUT", short: "OUT" },
  suspended: { word: "Suspended", short: "SUSP" },
  "day-to-day": { word: "Day-to-day", short: "DTD" },
};

// His status as a pill; short beside his name in a row, where the full word would crowd it out.
export function PlayerStatusPill({ status, short }: { status: PlayerStatus; short?: boolean }) {
  const words = STATUS_WORDS[status];
  if (!short) return <StatusPill kind={status}>{words.word}</StatusPill>;
  return (
    <StatusPill kind={status} small>
      <span aria-hidden="true">{words.short}</span>
      <span className="sr-only">{words.word}</span>
    </StatusPill>
  );
}

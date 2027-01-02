"use client";

import { cn, FreshnessNote } from "@injurysub/ui";
import {
  createContext,
  type MouseEvent,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { isPlainClick, pickedStarter, teamHref } from "./starter-pick-state";

type Pick = {
  // The starter the reader picked, which the address names.
  picked: number | null;
  // Who is beside the roster on a wide screen: the one picked, else the OUT starter.
  shown: number | null;
  pick: (starterId: number | null) => void;
};

const PickContext = createContext<Pick>({ picked: null, shown: null, pick: () => {} });

// The stylesheet's breakpoint: below it a picked starter fills the screen.
const WIDE = "(min-width: 1024px)";

// Every starter's view is already on the page, so picking one only switches which shows, with the
// address following for Back, a refresh and sign-in.
export function StarterPick(props: {
  starterIds: readonly number[];
  initial: number | null;
  fallback: number | null;
  children: ReactNode;
}) {
  const { starterIds, fallback, children } = props;
  const [picked, setPicked] = useState(props.initial);
  const rosterScroll = useRef(0);

  useEffect(() => {
    const follow = () => setPicked(pickedStarter(window.location.search, starterIds));
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, [starterIds]);

  const settled = useRef(picked);
  useLayoutEffect(() => {
    if (settled.current === picked) return;
    settled.current = picked;
    if (window.matchMedia(WIDE).matches) return;
    window.scrollTo(0, picked === null ? rosterScroll.current : 0);
  }, [picked]);

  const pick = (starterId: number | null) => {
    if (starterId === picked) return;
    if (picked === null) rosterScroll.current = window.scrollY;
    window.history.pushState(null, "", teamHref(starterId));
    setPicked(starterId);
  };
  const shown = picked ?? fallback;
  return (
    <PickContext.Provider value={{ picked, shown, pick }}>
      <div className={cn("team-page", picked !== null && "is-picked", shown === null && "is-none")}>
        {children}
      </div>
    </PickContext.Provider>
  );
}

// A starter's row in the roster, or the way back to it (no starter).
export function PickLink(props: {
  starterId: number | null;
  className?: string;
  children: ReactNode;
}) {
  const { starterId, className, children } = props;
  const { shown, pick } = useContext(PickContext);
  const onClick = (event: MouseEvent) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    pick(starterId);
  };
  const current = starterId !== null && starterId === shown;
  return (
    <a
      className={className}
      href={teamHref(starterId)}
      aria-current={current ? "true" : undefined}
      onClick={onClick}
    >
      {children}
    </a>
  );
}

// One starter's view, or with no starter, what stands there until one is picked.
export function PickPanel(props: {
  starterId: number | null;
  label?: string;
  children: ReactNode;
}) {
  const { shown } = useContext(PickContext);
  return (
    <section className="pick-panel" aria-label={props.label} hidden={shown !== props.starterId}>
      {props.children}
    </section>
  );
}

// When ESPN was read; Refresh keeps the starter picked.
export function PickFreshness({ readAt }: { readAt: ReactNode }) {
  const { picked } = useContext(PickContext);
  return <FreshnessNote readAt={readAt} refreshHref={teamHref(picked)} />;
}

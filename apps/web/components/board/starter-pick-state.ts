// Which starter the Team page's address names, and the address that names one.

export function teamHref(starterId: number | null): string {
  return starterId === null ? "/app" : `/app?starter=${starterId}`;
}

// The starter an address's query picks; null when it names none, or someone not starting now.
export function pickedStarter(search: string, starterIds: readonly number[]): number | null {
  const asked = new URLSearchParams(search).get("starter");
  return starterIds.find((id) => String(id) === asked) ?? null;
}

// A click that only switches the view: not one meant for a new tab or window.
export function isPlainClick(
  event: Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">
): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

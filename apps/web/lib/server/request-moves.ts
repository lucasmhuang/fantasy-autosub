import { confirmedPlanOf, type LineupMove, type LineupState, sentEditOf } from "@injurysub/domain";

type RequestRecord = {
  request: { lineupState: LineupState; isRehearsal: boolean };
  snapshots: readonly { phase: string; payload: unknown }[];
  events: readonly { eventType: string; payload: unknown }[];
};

const WENT_TO_ESPN: readonly LineupState[] = ["sent", "verified", "ambiguous"];

// The latest claim that carried an edit, recorded once the worker's checks passed. A held
// adjustment's later claim resumes after the lineup and carries none.
export function lastLineupClaim<E extends { eventType: string; payload: unknown }>(
  events: readonly E[]
): E | null {
  const carriesEdit = (event: E) =>
    event.eventType === "claimed" && sentEditOf(event.payload) !== null;
  return events.findLast(carriesEdit) ?? null;
}

// The edit it sent, with the confirmed one where they differed.
export function lastSentEdit(events: RequestRecord["events"]): ReturnType<typeof sentEditOf> {
  return sentEditOf(lastLineupClaim(events)?.payload);
}

// The lineup change a request makes: the one that went to ESPN, or would have in a rehearsal, and
// before that the one confirmed. Null for a request that recorded none, as one refused at Confirm.
export function requestMoves({ request, snapshots, events }: RequestRecord): LineupMove[] | null {
  if (WENT_TO_ESPN.includes(request.lineupState) || request.isRehearsal) {
    const sent = lastSentEdit(events);
    if (sent !== null) return sent.items;
  }
  return confirmedPlanOf(snapshots.find((snapshot) => snapshot.phase === "request")?.payload);
}

import { describe, expect, it } from "vitest";
import type { BoardEdit } from "../../lib/server/board";
import {
  adjustmentKind,
  afterYouConfirm,
  confirmButtonLabel,
  confirmRoute,
  confirmSubtitle,
  lineupChangeRows,
  weekStrip,
} from "./confirm-copy";

const edit = (items: [string, string, string][]): BoardEdit => ({
  items: items.map(([name, fromSlot, toSlot], index) => ({
    playerId: index,
    name,
    fromSlot,
    toSlot,
  })),
  movedStarters: Math.max(0, items.length - 2),
});

const DIRECT = edit([
  ["Joel Embiid", "C", "BE"],
  ["Naz Reid", "BE", "C"],
]);
const ONE_MOVE = edit([
  ["Joel Embiid", "C", "BE"],
  ["Bam Adebayo", "F/C", "C"],
  ["Keegan Murray", "BE", "F/C"],
]);
const OPEN_ELSEWHERE = edit([
  ["Devin Booker", "G", "BE"],
  ["Keegan Murray", "BE", "UTIL"],
]);
const TWO_MOVES = edit([
  ["Joel Embiid", "C", "BE"],
  ["Bam Adebayo", "F/C", "C"],
  ["Lauri Markkanen", "UTIL", "F/C"],
  ["Coby White", "BE", "UTIL"],
]);

describe("confirmRoute", () => {
  it("goes as the league routes a Ready option, and to the commissioner otherwise", () => {
    expect(confirmRoute("ready_now", "now")).toBe("now");
    expect(confirmRoute("ready_now", "approval")).toBe("approval");
    expect(confirmRoute("ready_now", "commissioner")).toBe("off");
    expect(confirmRoute("review_required", "now")).toBe("review");
    // With automation off for the team, or in a playoff week, a suspension can't be approved either.
    expect(confirmRoute("review_required", "commissioner")).toBe("off");
  });
});

describe("confirmSubtitle", () => {
  it("says how it goes and what kind of swap it is", () => {
    expect(confirmSubtitle("now", DIRECT, "Sam")).toBe("Ready now · a straight swap into C");
    expect(confirmSubtitle("now", ONE_MOVE, "Sam")).toBe(
      "Ready now · Bam Adebayo moves to C to make room"
    );
    expect(confirmSubtitle("now", OPEN_ELSEWHERE, "Sam")).toBe("Ready now · takes the open UTIL");
    expect(confirmSubtitle("approval", DIRECT, "Sam")).toBe(
      "Ready once Sam approves · a straight swap into C"
    );
    expect(confirmSubtitle("off", DIRECT, "Sam")).toBe("Sam makes it · a straight swap into C");
    expect(confirmSubtitle("now", TWO_MOVES, "Sam")).toBe(
      "Ready now · Bam Adebayo moves to C and Lauri Markkanen to F/C to make room"
    );
    expect(confirmSubtitle("review", DIRECT, "Sam")).toBe("Sam decides · a straight swap into C");
  });
});

describe("confirmButtonLabel", () => {
  it("names the action and the amount", () => {
    expect(confirmButtonLabel("now", "−87.8", "Sam")).toBe("Confirm swap · −87.8");
    expect(confirmButtonLabel("approval", "−87.8", "Sam")).toBe("Send for approval · −87.8");
    expect(confirmButtonLabel("off", "−87.8", "Sam")).toBe("Send to Sam · −87.8");
    expect(confirmButtonLabel("review", "−103.1", "Sam")).toBe("Send to Sam · −103.1");
  });
});

describe("afterYouConfirm", () => {
  const base = { amount: "−87.8", owed: true, rulesHeld: false, unknown: false };

  it("says what happens on ESPN for each route and swap", () => {
    // Copy table 2, B: the lineup rows above show every move, so the line doesn't repeat them.
    expect(afterYouConfirm({ ...base, route: "now", edit: DIRECT }, "Sam")).toBe(
      "The swap goes to ESPN now. −87.8 posts on ESPN."
    );
    expect(afterYouConfirm({ ...base, amount: "−82.1", route: "now", edit: ONE_MOVE }, "Sam")).toBe(
      "The swap goes to ESPN now. −82.1 posts on ESPN."
    );
    expect(afterYouConfirm({ ...base, route: "approval", edit: DIRECT }, "Sam")).toBe(
      "Nothing changes on ESPN until Sam approves. Reid's points count from now either way."
    );
    expect(afterYouConfirm({ ...base, route: "off", edit: DIRECT }, "Sam")).toBe(
      "Sam settles it by hand. Reid's points count from now."
    );
    // Review is a suspension now, which runs once approved.
    expect(afterYouConfirm({ ...base, route: "review", edit: TWO_MOVES }, "Sam")).toBe(
      "Nothing changes on ESPN until Sam approves. White's points count from now either way."
    );
  });

  it("leaves the adjustment to the commissioner when an earlier swap leaves it unknown", () => {
    const unknown = { ...base, unknown: true, edit: DIRECT };
    expect(afterYouConfirm({ ...unknown, route: "now" }, "Sam")).toBe(
      "The swap goes to ESPN now. Sam sets the adjustment."
    );
    expect(afterYouConfirm({ ...unknown, owed: false, route: "now" }, "Sam")).toBe(
      "The swap goes to ESPN now. Sam sets the adjustment."
    );
    expect(confirmButtonLabel("now", null, "Sam")).toBe("Confirm swap");
    expect(confirmButtonLabel("approval", null, "Sam")).toBe("Send for approval");
    expect(confirmButtonLabel("review", null, "Sam")).toBe("Send to Sam");
  });

  it("says less when nothing is owed or the adjustment waits on the rules", () => {
    expect(afterYouConfirm({ ...base, owed: false, route: "now", edit: DIRECT }, "Sam")).toBe(
      "The swap goes to ESPN now."
    );
    expect(afterYouConfirm({ ...base, rulesHeld: true, route: "now", edit: DIRECT }, "Sam")).toBe(
      "The swap runs now."
    );
  });
});

describe("lineupChangeRows", () => {
  it("lists a rearrangement's moves, the replacement, then the starter to the bench", () => {
    expect(lineupChangeRows(ONE_MOVE, false)).toEqual([
      {
        playerId: 1,
        slot: "C",
        name: "Bam Adebayo",
        text: "Moves from F/C. His points count either way.",
        bench: false,
      },
      {
        playerId: 2,
        slot: "F/C",
        name: "Keegan Murray",
        text: "Comes off the bench.",
        bench: false,
      },
      { playerId: 0, slot: "BN", name: "Joel Embiid", text: "Goes to the bench.", bench: true },
    ]);
    expect(lineupChangeRows(OPEN_ELSEWHERE, false)[0]?.text).toBe(
      "Comes off the bench into the open UTIL."
    );
    expect(lineupChangeRows(TWO_MOVES, true)[0]?.text).toBe("Moves from F/C.");
  });

  it("lists none for a straight swap", () => {
    expect(lineupChangeRows(DIRECT, false)).toEqual([]);
  });
});

describe("weekStrip", () => {
  // Week 18: two weeks from Mon Feb 15 2027, no game from Fri Feb 19 to Wed Feb 24.
  const allStar = Array.from({ length: 14 }, (_, index) => ({
    scoringPeriodId: 119 + index,
    date: new Date(Date.UTC(2027, 1, 15 + index)).toISOString().slice(0, 10),
    games: index < 4 || index > 9,
  }));

  it("sets a two-week matchup in rows of seven, the All-Star break one cell a row", () => {
    const { columns, cells } = weekStrip(allStar, new Map([[119, -528]]));

    expect(columns).toBe(7);
    expect(cells).toHaveLength(10);
    expect(cells[0]).toEqual({ day: "Mon", date: "15", net: "−52.8" });
    expect(cells[4]).toEqual({ title: "All-Star break", dates: "Fri 19 – Sun 21", span: 3 });
    expect(cells[5]).toEqual({ title: "All-Star break", dates: "Mon 22 – Wed 24", span: 3 });
    expect(cells[6]).toMatchObject({ day: "Thu", date: "25" });
  });

  it("keeps an ordinary week in one row, its day without games a plain day", () => {
    const week = allStar.slice(0, 7).map((day, index) => ({ ...day, games: index !== 3 }));

    const { columns, cells } = weekStrip(week, new Map());

    expect(columns).toBe(7);
    expect(cells.map((cell) => ("day" in cell ? cell.day : cell.title))).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]);
    expect(weekStrip(week.slice(0, 6), new Map()).columns).toBe(6);
  });
});

describe("adjustmentKind", () => {
  it.each([
    ["injured_credited_before_swap", -205, "start"],
    ["earlier_credit_forfeited", -63, "credit"],
    ["earlier_credit_forfeited", 57, "returned"],
    ["replacement_after_request", 177, "after"],
    ["replacement_on_bench", 90, "bench"],
    ["replacement_before_request", -30, "before"],
  ] as const)("gives a %s line of %i the panel's kind %s", (why, tenths, kind) => {
    expect(adjustmentKind({ why, tenths })).toBe(kind);
  });
});

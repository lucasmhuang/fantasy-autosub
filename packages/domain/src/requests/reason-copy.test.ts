import { describe, expect, it } from "vitest";
import { reviewReasons } from "./lifecycle";
import {
  commissionerReasonFact,
  espnAnswerOf,
  lineupKnownOf,
  managerReasonSentence,
  REASON_PILLS,
  type ReasonFacts,
  ruleMismatchWords,
} from "./reason-copy";

const facts: ReasonFacts = { starter: "Lillard", week: 4 };

describe("REASON_PILLS", () => {
  it("names every reason, ticked teams and the adjustment in the glossary's words", () => {
    expect(Object.keys(REASON_PILLS).sort()).toEqual([...reviewReasons].sort());
    expect(REASON_PILLS.not_allowlisted).toBe("Not ticked");
    expect(REASON_PILLS.adjustment_changed).toBe("Adjustment changed");
    expect(REASON_PILLS.next_week_full).toBe("Next week full");
  });
});

describe("commissionerReasonFact", () => {
  it("leaves the reasons whose pill says it all without a sentence", () => {
    for (const reason of ["automation_off", "not_allowlisted", "playoffs"] as const) {
      expect(commissionerReasonFact(reason, facts)).toBeNull();
    }
  });

  it("names the suspended starter", () => {
    expect(commissionerReasonFact("suspension", facts)).toContain("Lillard is suspended");
  });

  it("counts and lists the other starters a rearrangement moves, the bench as BN", () => {
    const sentence = commissionerReasonFact("rearrangement", {
      ...facts,
      moves: [
        { name: "Reid", slot: "C" },
        { name: "Toppin", slot: "BE" },
      ],
    });
    expect(sentence).toMatch(/^Two other starters/);
    expect(sentence).toContain("Reid to C, Toppin to BN");
    expect(
      commissionerReasonFact("rearrangement", { ...facts, moves: [{ name: "Reid", slot: "C" }] })
    ).toBe("One other starter would move: Reid to C.");
  });

  it("names who comes off IR next week, and that week, when next week's roster is full", () => {
    const fact = commissionerReasonFact("next_week_full", { ...facts, offIr: ["Kuminga"] });

    expect(fact).toContain("Kuminga is on IR from week 5");
    expect(fact).toContain("roster is full");
    expect(commissionerReasonFact("next_week_full", facts)).toContain("Lillard is on IR");
    expect(
      commissionerReasonFact("next_week_full", { ...facts, offIr: ["Kuminga", "Yaxel"] })
    ).toContain("Kuminga and Yaxel are on IR");
  });

  describe("a request InjurySub couldn't finish", () => {
    const said = (reason: "ambiguous" | "adjustment_failed", known: Partial<ReasonFacts>) => {
      const words = { commissioner: "Sam", starter: "Lillard", week: 4, ...known };
      return [
        commissionerReasonFact(reason, { ...facts, ...known }),
        managerReasonSentence(reason, words),
      ].join(" ");
    };

    it.each([
      "ambiguous",
      "adjustment_failed",
    ] as const)("says an adjustment may be on ESPN, never that it isn't or was refused (%s)", (reason) => {
      const known = { lineup: "done", adjustmentMayBeOnEspn: true, sent: "−40.4" } as const;

      expect(said(reason, known)).toContain("may already be on ESPN");
      expect(said(reason, known)).not.toMatch(/refused|no adjustment|isn't posted/);
    });

    it("says none was posted once the lineup is done and nothing else was sent", () => {
      const known = { lineup: "done", adjustmentMayBeOnEspn: false } as const;

      expect(said("ambiguous", known)).toContain("no adjustment was posted");
      expect(said("ambiguous", known)).not.toMatch(/may|didn't match/);
    });

    it("says nothing was sent when it failed before ESPN's lineup was touched", () => {
      expect(said("ambiguous", { lineup: "untouched" })).toContain("nothing was sent");
      expect(said("ambiguous", { lineup: "untouched" })).not.toContain("didn't match");
    });

    it("says the lineup change may be there once one left", () => {
      expect(said("ambiguous", { lineup: "unclear" })).toContain("lineup change may be on ESPN");
      expect(said("ambiguous", { lineup: "unclear" })).not.toContain("nothing was sent");
    });

    it("says only that a test run stopped, whose page has the rest", () => {
      const known = { proving: true, adjustmentMayBeOnEspn: true, sent: "+0.1" };

      for (const reason of ["ambiguous", "adjustment_failed"] as const) {
        expect(commissionerReasonFact(reason, { ...facts, ...known })).toBe(
          "The test run stopped partway."
        );
      }
    });
  });

  it("says nothing was sent for a changed lineup only when nothing was", () => {
    const words = { commissioner: "Sam", starter: "Lillard", week: 4 };
    const said = (lineup: "untouched" | "unclear") => [
      commissionerReasonFact("stale", { ...facts, lineup }),
      managerReasonSentence("stale", { ...words, lineup }),
    ];

    for (const each of said("untouched")) expect(each).toContain("nothing was sent");
    for (const each of said("unclear")) expect(each).not.toContain("nothing was sent");
  });

  describe("lineupKnownOf", () => {
    const lineup = { kind: "lineup", status: "failed" } as const;

    it.each([
      ["verified", [lineup], "done"],
      ["pending", [], "untouched"],
      ["pending", [{ ...lineup, status: "recorded_only" }], "untouched"],
      // Sent, never answered, read back untouched and put back in line: it can still land.
      ["pending", [lineup], "unclear"],
      ["ambiguous", [lineup], "unclear"],
    ] as const)("knows a %s lineup after writes %j as %s", (state, writes, known) => {
      expect(lineupKnownOf(state, writes)).toBe(known);
    });
  });

  it("says a full next week is approvable only once a spot opens", () => {
    expect(commissionerReasonFact("next_week_full", facts)).toContain("Approve once a spot opens.");
  });

  it("gives the time ESPN refused the lineup change, when it's known", () => {
    expect(commissionerReasonFact("lineup_failed", { ...facts, at: "9:14 PM PT" })).toContain(
      "at 9:14 PM PT"
    );
    expect(commissionerReasonFact("lineup_failed", facts)).not.toContain(" at ");
  });

  it("gives ESPN's own answer to a refused lineup change, when it's kept", () => {
    const fact = commissionerReasonFact("lineup_failed", {
      ...facts,
      at: "9:14 PM PT",
      espnAnswer: "HTTP 409 TRAN_ROSTER_LIMIT_EXCEEDED_ONE",
    });
    expect(fact).toContain("HTTP 409 TRAN_ROSTER_LIMIT_EXCEEDED_ONE");
    expect(fact).toContain("9:14 PM PT");
    expect(commissionerReasonFact("lineup_failed", facts)).not.toContain("HTTP");
  });

  it("names the refused adjustment and both amounts of a changed one", () => {
    expect(commissionerReasonFact("adjustment_failed", { ...facts, sent: "−22.6" })).toContain(
      "−22.6"
    );
    // Held or unsent, ESPN was never asked: only a refused write says it refused.
    expect(commissionerReasonFact("adjustment_failed", facts)).not.toContain("refused");
    const changed = commissionerReasonFact("adjustment_changed", {
      ...facts,
      approved: "−18.0",
      held: "−22.6",
    });
    expect(changed).toContain("−18.0");
    expect(changed).toContain("−22.6");
  });

  it("gives the first differing rule and how many more", () => {
    const held = commissionerReasonFact("adjustment_held_rules", {
      ...facts,
      mismatch: { first: "Lineup lock is daily on ESPN; InjurySub expects weekly", more: 2 },
    });
    expect(held).toContain("Lineup lock is daily on ESPN");
    expect(held).toContain("and 2 more");
  });

  it("gives the hours waited, the filing time and the week that ended", () => {
    const expired = commissionerReasonFact("expired", { ...facts, hours: 12, filed: "Mon 9 PM" });
    expect(expired).toContain("12 hours");
    expect(expired).toContain("Mon 9 PM");
    expect(commissionerReasonFact("week_ended", facts)).toContain("Week 4");
  });

  it("explains nothing InjurySub does next and lists no buttons", () => {
    for (const reason of reviewReasons) {
      // A full next week's one catch (copy table 3): approving before a spot opens bounces it.
      const fact = (commissionerReasonFact(reason, facts) ?? "").replace(
        " Approve once a spot opens.",
        ""
      );
      expect(fact).not.toMatch(/approv|re-check|by hand|come to you|post the adjustment/i);
    }
  });
});

describe("managerReasonSentence", () => {
  const words = { commissioner: "Sam", starter: "Lillard", week: 4 };

  it("says the commissioner settles it, by first name, in the glossary's words", () => {
    for (const reason of ["automation_off", "not_allowlisted", "rearrangement"] as const) {
      expect(managerReasonSentence(reason, words)).toContain("Sam settles");
    }
    expect(managerReasonSentence("playoffs", words)).toContain("Sam settles every request");
  });

  it("never claims a number of starters it doesn't know", () => {
    expect(managerReasonSentence("rearrangement", words)).not.toMatch(/\b(Two|Three)\b/);
  });

  it("tells the manager next week is full and that the commissioner approves once a spot opens", () => {
    const sentence = managerReasonSentence("next_week_full", words);

    expect(sentence).toContain("Lillard is on IR from next week");
    expect(sentence).toContain("roster is full");
    expect(sentence).toContain("Sam approves");
  });

  it("names the suspended starter and the week that ended", () => {
    expect(managerReasonSentence("suspension", words)).toContain("Lillard is suspended");
    expect(managerReasonSentence("week_ended", words)).toContain("Week 4");
  });

  it("leaves who acts next to the panel's other slots", () => {
    for (const reason of ["stale", "ambiguous", "lineup_failed", "adjustment_failed"] as const) {
      expect(managerReasonSentence(reason, words)).not.toContain("Sam");
    }
  });
});

describe("ruleMismatchWords", () => {
  it("words a setting and a day's points one way everywhere", () => {
    expect(
      ruleMismatchWords({
        kind: "setting",
        setting: "Lineup lock",
        espn: "daily",
        expected: "weekly",
      })
    ).toBe("Lineup lock is daily on ESPN; InjurySub expects weekly");
    expect(
      ruleMismatchWords({ kind: "day-points", name: "Tatum", espnPoints: 41, formulaPoints: 40.5 })
    ).toBe("Tatum scored 41 on ESPN; InjurySub's formula gives 40.5");
  });
});

describe("espnAnswerOf", () => {
  it("keeps ESPN's status and error type from a write's answer, and nothing else", () => {
    expect(espnAnswerOf({ espnAnswer: "HTTP 409 TRAN_ROSTER_SAME_SLOT" })).toBe(
      "HTTP 409 TRAN_ROSTER_SAME_SLOT"
    );
    expect(espnAnswerOf({ espnAnswer: "HTTP 500" })).toBe("HTTP 500");
    expect(espnAnswerOf({ espnAnswer: "unexpected token < in JSON at position 0" })).toBeNull();
    expect(espnAnswerOf({})).toBeNull();
    expect(espnAnswerOf(null)).toBeNull();
  });
});

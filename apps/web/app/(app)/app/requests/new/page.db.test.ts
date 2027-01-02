import { createEspnReadClient } from "@injurysub/espn";
import { describe, expect } from "vitest";
import { linksIn, renderedMarkup, textOf } from "../../../../../components/test-support";
import { forgetLastReads } from "../../../../../lib/server/board";
import {
  callPage,
  insertInventedUser,
  insertSession,
  setRefusingWebEspn,
  setWebEspn,
  webDbTest,
  withEligibleSlots,
} from "../../../../../lib/server/test-support";
import ConfirmRequestPage from "./page";

// ESPN refuses every read, so a page that got past its guard renders its unavailable state
// rather than reaching for the network.
function open(token: string | null) {
  setRefusingWebEspn("not_connected");
  return callPage(token, () =>
    ConfirmRequestPage({
      searchParams: Promise.resolve({ injured: "6606", replacement: "5144091" }),
    })
  );
}

// RS-SHELL-3: each page guards itself, so each page's guard has its own test.
describe("the Confirm page's guard", () => {
  // KF1, IF-SIGNIN-4: back to this Confirm, the same two players, after the code.
  webDbTest(
    "sends a browser without a session to sign in, coming back to this Confirm",
    async () => {
      expect(await open(null)).toEqual({
        redirect: `/login?redirect=${encodeURIComponent("/app/requests/new?injured=6606&replacement=5144091")}`,
      });
    }
  );

  webDbTest.for([["manager"], ["commissioner"]] as const)(
    "sends a %s without a team to the team page",
    async ([role], { database }) => {
      const { db } = database.connection;
      const userId = await insertInventedUser(db, { role });

      expect(await open(await insertSession(db, userId, new Date()))).toEqual({
        redirect: "/app",
      });
    }
  );
});

async function renderedOrRedirect(outcome: Awaited<ReturnType<typeof callPage>>) {
  if ("redirect" in outcome) return outcome;
  return {
    markup: (await renderedMarkup(outcome)).replaceAll("&#x27;", "'").replaceAll("<!-- -->", ""),
  };
}

async function managerOfTeam1(db: Parameters<typeof insertInventedUser>[0]) {
  return insertSession(db, await insertInventedUser(db, { teamId: 1 }), new Date());
}

// FM-CONFIRM-7: a Confirm that couldn't check ESPN, or failed on our side, offers to try again,
// which reads ESPN afresh with a new key; one ESPN refused offers no retry.
describe("Confirm after nothing was recorded", () => {
  webDbTest.for([["espn_unreachable"], ["unavailable"]] as const)(
    "offers Try again after %s",
    async ([status], { database }) => {
      setWebEspn(createEspnReadClient({ mode: "scripted", scenario: "one-out-starter" }));
      const token = await managerOfTeam1(database.connection.db);

      const result = await renderedOrRedirect(
        await callPage(token, () =>
          ConfirmRequestPage({
            searchParams: Promise.resolve({ injured: "6606", replacement: "5144091", status }),
          })
        )
      );
      const markup = "markup" in result ? result.markup : "";

      expect(linksIn(markup)).toContainEqual({
        href: "/app/requests/new?injured=6606&replacement=5144091",
        text: "Try again",
      });
    }
  );

  webDbTest("offers no Try again when the lineup changed", async ({ database }) => {
    setWebEspn(createEspnReadClient({ mode: "scripted", scenario: "one-out-starter" }));
    const token = await managerOfTeam1(database.connection.db);

    const result = await renderedOrRedirect(
      await callPage(token, () =>
        ConfirmRequestPage({
          searchParams: Promise.resolve({
            injured: "6606",
            replacement: "5144091",
            status: "edit_changed",
          }),
        })
      )
    );
    const markup = "markup" in result ? result.markup : "";

    expect(textOf(markup)).toContain("Your ESPN lineup changed");
    expect(linksIn(markup).map((link) => link.text)).not.toContain("Try again");
  });
});

describe("Confirm without a swap to show", () => {
  const confirm = async (token: string, params: Record<string, string>) =>
    renderedOrRedirect(
      await callPage(token, () =>
        ConfirmRequestPage({ searchParams: Promise.resolve({ injured: "6606", ...params }) })
      )
    );

  webDbTest("sends an address with no replacement to the starter's view", async ({ database }) => {
    const token = await managerOfTeam1(database.connection.db);

    expect(await confirm(token, {})).toEqual({ redirect: "/app?starter=6606" });
  });

  webDbTest(
    "sends a replacement who can't come in back to the starter's view",
    async ({ database }) => {
      setWebEspn(
        createEspnReadClient({ mode: "scripted", scenario: "one-out-starter" }),
        withEligibleSlots(4600663, ["BE", "IR"])
      );
      const token = await managerOfTeam1(database.connection.db);

      expect(await confirm(token, { replacement: "4600663" })).toEqual({
        redirect: "/app?starter=6606",
      });
    }
  );

  webDbTest("says ESPN can't be reached, with the fallback and Try again", async ({ database }) => {
    forgetLastReads();
    setRefusingWebEspn("espn_unavailable");
    const token = await managerOfTeam1(database.connection.db);

    const result = await confirm(token, { replacement: "5144091" });
    const markup = "markup" in result ? result.markup : "";

    expect(textOf(markup)).toContain("Can't reach ESPN right now, so this swap can't be checked.");
    expect(linksIn(markup)).toContainEqual(
      expect.objectContaining({
        href: "/app/requests/new?injured=6606&replacement=5144091",
        text: "Try again",
      })
    );
  });
});

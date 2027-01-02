import { describe, expect, it } from "vitest";
import { isPlainClick, pickedStarter, teamHref } from "./starter-pick-state";

describe("the picked starter's address", () => {
  it("names him, and is the team page's own with no one picked", () => {
    expect(teamHref(6606)).toBe("/app?starter=6606");
    expect(teamHref(null)).toBe("/app");
  });

  it("reads back who it names, and no one who isn't starting", () => {
    expect(pickedStarter("?starter=6606", [111, 6606])).toBe(6606);
    expect(pickedStarter("?status=revoked&starter=111", [111, 6606])).toBe(111);
    for (const search of ["", "?starter=222", "?starter=", "?starter=6606x"]) {
      expect(pickedStarter(search, [111, 6606])).toBeNull();
    }
  });
});

describe("isPlainClick", () => {
  const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

  it("leaves a click meant for a new tab or window to the browser", () => {
    expect(isPlainClick(click)).toBe(true);
    const meant = [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }];
    for (const fields of meant) expect(isPlainClick({ ...click, ...fields })).toBe(false);
  });
});

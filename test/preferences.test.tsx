import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { activate, deactivate } from "../src/index";
import { React } from "../src/rt";
import { EDITOR, fakeApi, fakeLocks, type Options } from "./support/fake-api";

beforeEach(fakeLocks);
afterEach(() => {
  cleanup();
  deactivate();
});

function started(options?: Options) {
  const r = fakeApi(options);
  activate(r.api);
  const Section = r.sections[0].component!;
  const items = (ids: string[]) =>
    [...r.menu.values()].sort((a, b) => a.order! - b.order!).map((c) => (typeof c.label === "function" ? c.label(ids) : c.label));
  return { ...r, items, show: () => render(<Section />) };
}

describe("the Library's right-click menu", () => {
  it("offers to add an app while there is none", () => {
    const r = started({ settings: { editors: [] } });
    expect(r.items(["a"])).toEqual(["Edit in another app…"]);
    [...r.menu.values()][0].onClick(["a"]);
    expect(r.state.preferences).toEqual(["external-editor"]);
  });

  it("has an item for each app, and one more for an app offered both ways", () => {
    const both = { ...EDITOR, id: "e2", name: "Painter", send: "both" };
    const r = started({ settings: { editors: [EDITOR, both] } });
    expect(r.items(["a", "b"])).toEqual(["Edit in Retoucher (2)", "Edit in Painter (2)", "Edit original in Painter (2)"]);
  });

  it("sends the photos it was opened on, and is greyed for one whose original is missing", async () => {
    const r = started();
    const photo = r.addPhoto("a.nef");
    const gone = r.addPhoto("b.nef", { missing: true });
    const [item] = r.menu.values();
    expect(item.enabled!([gone.id])).toBe(false);
    expect(item.enabled!([gone.id, photo.id])).toBe(true);
    item.onClick([photo.id]);
    await waitFor(() => expect(r.opened).toHaveLength(1));
  });

  it("follows the list in Preferences, in any window", () => {
    const r = started();
    r.api.settings.set("editors", [{ ...EDITOR, name: "Renamed" }]);
    expect(r.items(["a"])).toEqual(["Edit in Renamed"]);
    r.api.settings.set("editors", []);
    expect(r.items(["a"])).toEqual(["Edit in another app…"]);
  });

  it("has a shortcut for the first app, on the photos a command acts on", async () => {
    const r = started();
    r.addPhoto("a.nef");
    r.keys[0].handler();
    await waitFor(() => expect(r.opened).toHaveLength(1));
  });
});

describe("Preferences", () => {
  it("adds the app the person picks, under its own name", async () => {
    const r = started({ settings: { editors: [] }, pickedProgram: { token: "t9", path: "/Applications/Painter.app", name: "Painter.app" } });
    r.show();
    fireEvent.click(screen.getByRole("button", { name: "Add an app…" }));
    await screen.findByDisplayValue("Painter");
    expect(r.values.editors).toMatchObject([{ name: "Painter", token: "t9", path: "/Applications/Painter.app", send: "edited" }]);
  });

  it("adds nothing when the person cancels or refuses", async () => {
    const r = started({ settings: { editors: [] } });
    r.show();
    fireEvent.click(screen.getByRole("button", { name: "Add an app…" }));
    await Promise.resolve();
    expect(r.values.editors).toEqual([]);
  });

  it("stops allowing an app once its last entry is removed", async () => {
    const r = started({ settings: { editors: [EDITOR, { ...EDITOR, id: "e2", name: "Again" }] } });
    r.show();
    fireEvent.click(screen.getByRole("button", { name: "Remove Again" }));
    expect(r.state.forgotten).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Remove Retoucher" }));
    await waitFor(() => expect(r.state.forgotten).toEqual(["t1"]));
    expect(r.values.editors).toEqual([]);
  });

  it("keeps the choices made", () => {
    const r = started();
    r.show();
    const pick = (label: string, value: string) => fireEvent.change(screen.getByRole("combobox", { name: label }), { target: { value } });
    pick("What Retoucher is sent", "both");
    pick("Colour space", "srgb");
    expect(screen.queryByRole("textbox", { name: "Subfolder" })).toBeNull();
    pick("Save it", "subfolder");
    fireEvent.change(screen.getByRole("textbox", { name: "Subfolder" }), { target: { value: "Out" } });
    pick("On top of the stack", "original");
    fireEvent.click(screen.getByRole("checkbox", { name: "Stack it with the original" }));
    const back = screen.getByRole("region", { name: "Back in the Library" });
    expect(within(back).queryByRole("combobox")).toBeNull();
    expect(r.values).toMatchObject({ editors: [{ send: "both" }], colorSpace: "srgb", place: "subfolder", subfolder: "Out", cover: "original", stack: false });
  });
});

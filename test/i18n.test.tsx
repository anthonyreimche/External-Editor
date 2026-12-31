// Every locale file translates every key the extension can show: those its
// source asks api.i18n for, and the ones Safelight translates itself, its name
// and its shortcut's label.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { activate, deactivate } from "../src/index";
import { React } from "../src/rt";
import { fakeApi, fakeLocks } from "./support/fake-api";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(ROOT, "safelight.json"), "utf8")) as { name: string; languages: { available: string[] } };
const locale = (code: string): Record<string, string> => JSON.parse(readFileSync(join(ROOT, "locales", `${code}.json`), "utf8"));
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

beforeEach(fakeLocks);
afterEach(() => {
  cleanup();
  deactivate();
});

/** The keys written in the source: t("…"), and the menu's, handed to `send`. */
function keysInSource(): string[] {
  const files = readdirSync(join(ROOT, "src")).filter((f) => /\.tsx?$/.test(f) && f !== "safelight.d.ts");
  const text = files.map((f) => readFileSync(join(ROOT, "src", f), "utf8")).join("\n");
  const calls = [...text.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  return [...new Set([...calls, "Edit in {app}", "Edit original in {app}"])];
}

describe("External Editor in other languages", () => {
  it("ships the languages it declares", () => {
    expect([...manifest.languages.available].sort()).toEqual(readdirSync(join(ROOT, "locales")).map((f) => f.replace(/\.json$/, "")).sort());
  });

  it("translates exactly the keys it shows, placeholders and all", () => {
    const rig = fakeApi();
    activate(rig.api);
    const keys = [manifest.name, ...rig.keys.map((k) => k.label), ...keysInSource()].sort();
    for (const code of manifest.languages.available) {
      const texts = locale(code);
      expect(Object.keys(texts).sort(), code).toEqual(keys);
      for (const [key, text] of Object.entries(texts)) expect(placeholders(text), `${code}: ${key}`).toEqual(placeholders(key));
    }
  });

  it("asks for nothing the source check misses", () => {
    const rig = fakeApi({ settings: { place: "subfolder", fallbackFolder: { token: "f", path: "/x" } } });
    activate(rig.api);
    const Section = rig.sections[0].component!;
    render(<Section />);
    for (const item of rig.menu.values()) if (typeof item.label === "function") item.label(["a"]);
    const known = keysInSource();
    for (const key of rig.asked) expect(known).toContain(key);
  });

  it("shows its Preferences in the language in use", () => {
    const rig = fakeApi({ messages: locale("fr") });
    activate(rig.api);
    const Section = rig.sections[0].component!;
    render(<Section />);
    expect(screen.getByRole("combobox", { name: "Espace colorimétrique" })).toBeTruthy();
  });
});

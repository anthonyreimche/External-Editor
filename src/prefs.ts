// What the person chose in Preferences. Everything is read through here, so a
// value an older version or a hand edit left behind falls back to the default.

import type { ColorSpaceId, SafelightAPI } from "./safelight";

export type Settings = SafelightAPI["settings"];

/** What an app is sent: the photo as edited, as it came from the camera, or a
 *  menu item for each. */
export type SendMode = "edited" | "original" | "both";
export type Place = "beside" | "subfolder";
export type Cover = "result" | "original";

export interface Editor {
  id: string;
  name: string;
  /** The program the person allowed (api.programs). */
  token: string;
  /** Its full path, for showing. */
  path: string;
  send: SendMode;
}

/** A folder the person picked for photos whose own can't be written to. */
export interface KeptFolder {
  token: string;
  path: string;
}

export interface Prefs {
  editors: Editor[];
  colorSpace: ColorSpaceId;
  place: Place;
  subfolder: string;
  suffix: string;
  stack: boolean;
  cover: Cover;
  fallbackFolder: KeptFolder | null;
}

export const DEFAULTS: Prefs = {
  editors: [],
  colorSpace: "srgb",
  place: "beside",
  subfolder: "Edits",
  suffix: "-Edit",
  stack: true,
  cover: "result",
  fallbackFolder: null,
};

const SPACES: readonly ColorSpaceId[] = ["srgb", "display-p3", "adobe-rgb", "prophoto-rgb"];
const MODES: readonly SendMode[] = ["edited", "original", "both"];

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;

const text = (value: unknown): string => (typeof value === "string" ? value : "");

function editorOf(value: unknown): Editor | null {
  const v = record(value);
  if (!v || !text(v.id) || !text(v.token)) return null;
  return {
    id: text(v.id),
    name: text(v.name) || text(v.path),
    token: text(v.token),
    path: text(v.path),
    send: MODES.find((m) => m === v.send) ?? "edited",
  };
}

const PARSE: { [K in keyof Prefs]: (value: unknown) => Prefs[K] } = {
  editors: (v) => (Array.isArray(v) ? v.map(editorOf).filter((e): e is Editor => e !== null) : []),
  colorSpace: (v) => SPACES.find((s) => s === v) ?? DEFAULTS.colorSpace,
  place: (v) => (v === "subfolder" ? "subfolder" : "beside"),
  subfolder: (v) => text(v),
  suffix: (v) => text(v),
  stack: (v) => v !== false,
  cover: (v) => (v === "original" ? "original" : "result"),
  fallbackFolder: (v) => {
    const kept = record(v);
    return kept && text(kept.token) ? { token: text(kept.token), path: text(kept.path) } : null;
  },
};

export function readPref<K extends keyof Prefs>(settings: Settings, key: K): Prefs[K] {
  return PARSE[key](settings.get<unknown>(key, DEFAULTS[key]));
}

export function writePref<K extends keyof Prefs>(settings: Settings, key: K, value: Prefs[K]): void {
  settings.set(key, value);
}

/** The name an app is listed under until the person renames it: its file's,
 *  without the ending a program has. */
export function editorName(fileName: string): string {
  return fileName.replace(/\.(exe|com|app)$/i, "") || fileName;
}

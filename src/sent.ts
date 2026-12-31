// The files out with another app. Kept in the extension's settings, so a file
// saved while Safelight is closed is still known when it opens again.

import type { Settings } from "./prefs";

export type Where =
  /** A folder of the project, relative to its root. */
  | { kind: "project"; folder: string }
  /** The folder picked for photos whose own can't be written to. */
  | { kind: "kept"; token: string; path: string };

export interface SentFile {
  id: string;
  /** The project's path on disk. */
  project: string;
  /** The photo it was made from. */
  photoId: string;
  where: Where;
  name: string;
  /** The file as it was last dealt with: as sent, then as last brought back. */
  size: number;
  modified: number;
  /** The time the file had when it was sent, by the clock of the disk it is on. */
  since: number;
  /** When it was sent or last brought back. */
  at: number;
  /** Set once it has come back: the photo it became in the Library, or "" for
   *  one in a folder outside the project. */
  resultId?: string;
}

const KEY = "sent";
const DAY = 24 * 60 * 60 * 1000;
/** A file nobody has saved for this long is no longer followed. */
const KEPT_FOR = 30 * DAY;
const MOST_KEPT = 300;

function whereOf(value: unknown): Where | null {
  if (typeof value !== "object" || value === null) return null;
  const { kind, folder, token, path } = value as Record<string, unknown>;
  if (kind === "project" && typeof folder === "string") return { kind, folder };
  if (kind === "kept" && typeof token === "string" && typeof path === "string") return { kind, token, path };
  return null;
}

function sentOf(value: unknown): SentFile | null {
  if (typeof value !== "object" || value === null) return null;
  const { id, project, photoId, where, name, size, modified, since, at, resultId } = value as Record<string, unknown>;
  const place = whereOf(where);
  if (!place || typeof id !== "string" || typeof project !== "string" || typeof photoId !== "string") return null;
  if (typeof name !== "string" || typeof size !== "number" || typeof modified !== "number") return null;
  if (typeof since !== "number" || typeof at !== "number") return null;
  return { id, project, photoId, where: place, name, size, modified, since, at, ...(typeof resultId === "string" ? { resultId } : {}) };
}

export interface SentFiles {
  list(): SentFile[];
  add(file: Omit<SentFile, "id" | "at">): SentFile;
  update(id: string, change: Partial<SentFile>): void;
  remove(ids: readonly string[]): void;
}

export function sentFiles(settings: Settings, now: () => number = Date.now): SentFiles {
  const list = () => {
    const kept = settings.get<unknown>(KEY, []);
    return Array.isArray(kept) ? kept.map(sentOf).filter((f): f is SentFile => f !== null) : [];
  };
  const store = (files: SentFile[]) =>
    settings.set(KEY, files.filter((f) => now() - f.at < KEPT_FOR).slice(-MOST_KEPT));
  return {
    list,
    add(file) {
      const added = { ...file, id: crypto.randomUUID(), at: now() };
      store([...list(), added]);
      return added;
    },
    update: (id, change) => store(list().map((f) => (f.id === id ? { ...f, ...change } : f))),
    remove: (ids) => store(list().filter((f) => !ids.includes(f.id))),
  };
}

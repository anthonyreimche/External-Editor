// A stand-in Safelight over folders held in memory and a real React and
// zustand: the project's files, the catalogue with its stacks, the settings and
// the programs the person allowed. `save` plays the other app. Text comes from
// `messages`, the locale file core would read, else the English.

import * as React from "react";
import { create } from "zustand";
import type {
  CatalogPhoto,
  ExportResult,
  ExportSettings,
  GridMenuItemContribution,
  KeyActionContribution,
  NoticeOptions,
  SafelightAPI,
  SettingsContribution,
} from "../../src/safelight";

interface FakeFile {
  data: Blob;
  modified: number;
}

export class FakeDir {
  readonly files = new Map<string, FakeFile>();
  readonly dirs = new Map<string, FakeDir>();
  readOnly = false;
  constructor(
    readonly name: string,
    readonly path: string,
  ) {}
  private find(name: string) {
    return [...this.files.keys()].find((n) => n.toLowerCase() === name.toLowerCase());
  }
  dir(name: string): FakeDir {
    const found = this.dirs.get(name) ?? new FakeDir(name, `${this.path}/${name}`);
    this.dirs.set(name, found);
    return found;
  }
  async getDirectoryHandle(name: string, options?: { create?: boolean }) {
    const found = this.dirs.get(name);
    if (!found && !options?.create) throw new DOMException(name, "NotFoundError");
    return found ?? this.dir(name);
  }
  async getFileHandle(name: string, options?: { create?: boolean }) {
    if (!this.find(name) && !options?.create) throw new DOMException(name, "NotFoundError");
    return {
      name,
      createWritable: async () => {
        const parts: Blob[] = [];
        return {
          write: async (data: Blob) => void parts.push(data),
          close: async () => {
            if (this.readOnly) throw new Error("EACCES");
            this.files.set(name, { data: new Blob(parts), modified: Date.now() });
          },
        };
      },
    };
  }
  async removeEntry(name: string) {
    this.files.delete(name);
  }
  async *keys() {
    yield* [...this.dirs.keys(), ...this.files.keys()];
  }
}

/** navigator.locks, which jsdom has none of: one holder per name. */
export function fakeLocks(): void {
  const held = new Map<string, Promise<unknown>>();
  const request = async (name: string, a: unknown, b?: (lock: object | null) => Promise<unknown>) => {
    const work = (b ?? a) as (lock: object | null) => Promise<unknown>;
    if (b && held.has(name)) return work(null);
    const run = (held.get(name) ?? Promise.resolve()).catch(() => {}).then(() => work({}));
    held.set(name, run);
    try {
      return await run;
    } finally {
      if (held.get(name) === run) held.delete(name);
    }
  };
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request } });
}

export interface Notice extends NoticeOptions {
  closed: boolean;
}

export interface Options {
  settings?: Record<string, unknown>;
  messages?: Record<string, string>;
  /** What the person picks when asked for a folder. */
  pickedFolder?: FakeDir | null;
  /** What they pick when asked for an app. */
  pickedProgram?: { token: string; path: string; name: string } | null;
}

export const EDITOR = { id: "e1", name: "Retoucher", token: "t1", path: "C:\\Apps\\Retoucher.exe", send: "edited" };

export function fakeApi(options: Options = {}) {
  const root = new FakeDir("Photos", "D:/Photos");
  const values: Record<string, unknown> = { editors: [EDITOR], ...options.settings };
  const listeners = new Set<(key: string, value: unknown) => void>();
  const asked = new Set<string>();
  const notices: Notice[] = [];
  const opened: { token: string; files: string[] }[] = [];
  const rendered: { photo: CatalogPhoto; settings: Partial<ExportSettings> }[] = [];
  const imported: string[] = [];
  const menu = new Map<string, GridMenuItemContribution>();
  const keys: KeyActionContribution[] = [];
  const sections: SettingsContribution[] = [];
  const kept = new Map<string, FakeDir>();
  const state = { openFails: false, unreadable: false, busy: new Set<string>(), forgotten: [] as string[], preferences: [] as (string | undefined)[] };

  const catalog = create<{ photos: CatalogPhoto[] }>(() => ({ photos: [] }));
  const project = create(() => ({ root: root as FakeDir | null, tree: {} as object | null, opening: false, importTotal: 0 }));

  const t = (key: string, vars: Record<string, string | number> = {}) => {
    asked.add(key);
    return (options.messages?.[key] ?? key).replace(/\{(\w+)\}/g, (all, name: string) => String(vars[name] ?? all));
  };
  const folderAt = (rel: string) => rel.split("/").filter(Boolean).reduce((dir, name) => dir.dir(name), root);
  const stackOf = (id: string) => {
    const stackId = catalog.getState().photos.find((p) => p.id === id)?.stackId;
    const members = catalog.getState().photos.filter((p) => stackId !== undefined && p.stackId === stackId);
    if (!stackId || members.length < 2) return null;
    return { stackId, ids: members.map((p) => p.id), cover: (members.find((p) => p.stackCover) ?? members[0]).id };
  };

  const el = React.createElement;
  type Children = { children?: React.ReactNode };
  const ui = {
    Stack: ({ children }: Children) => el("div", null, children),
    Row: ({ children }: Children) => el("div", null, children),
    Text: ({ children }: Children) => el("span", null, children),
    Section: ({ title, children }: Children & { title: string }) => el("section", { "aria-label": title }, el("h3", null, title), children),
    Field: ({ label, title, children }: Children & { label: string; title?: string }) => el("div", { title }, el("span", null, label), children),
    Button: ({ variant: _v, size: _s, ...props }: { variant?: string; size?: string }) => el("button", props),
    TextInput: ({ onChange, ...props }: { onChange(v: string): void }) =>
      el("input", { ...props, onChange: (e: { target: { value: string } }) => onChange(e.target.value) }),
    Toggle: ({ checked, label, onChange }: { checked: boolean; label: string; onChange(v: boolean): void }) =>
      el("input", { type: "checkbox", checked, "aria-label": label, onChange: () => onChange(!checked) }),
    Select: (p: { value: string; options: { value: string; label: string }[]; ariaLabel: string; title?: string; onChange(v: string): void }) =>
      el(
        "select",
        { value: p.value, "aria-label": p.ariaLabel, title: p.title, onChange: (e: { target: { value: string } }) => p.onChange(e.target.value) },
        p.options.map((o) => el("option", { key: o.value, value: o.value }, o.label)),
      ),
    notify: (notice: NoticeOptions) => {
      const shown: Notice = { ...notice, closed: false };
      notices.push(shown);
      return { update: (next: Partial<NoticeOptions>) => void Object.assign(shown, next), close: () => void (shown.closed = true) };
    },
  };

  const api = {
    react: React,
    ui,
    i18n: { t, useT: () => t },
    settings: {
      get: (key: string, fallback: unknown) => (key in values ? values[key] : fallback),
      set: (key: string, value: unknown) => {
        values[key] = value;
        for (const listener of listeners) listener(key, value);
      },
      onChange: (listener: (key: string, value: unknown) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    stores: { useCatalogStore: catalog, useProjectStore: project },
    preferences: { open: (id?: string) => void state.preferences.push(id) },
    registerGridMenuItem: (c: GridMenuItemContribution) => void menu.set(c.id, c),
    unregisterGridMenuItem: (id: string) => void menu.delete(id),
    registerKeybinding: (c: KeyActionContribution) => void keys.push(c),
    registerSettings: (c: SettingsContribution) => void sections.push(c),
    commands: { canSaveBeside: async (photo: CatalogPhoto) => (folderAt(photo.folder).readOnly ? "read-only" : null) },
    programs: {
      pick: async () => options.pickedProgram ?? null,
      forget: async (token: string) => void state.forgotten.push(token),
      open: async (token: string, files: string[]) => {
        if (state.openFails) throw new Error("The program is gone");
        opened.push({ token, files });
      },
    },
    export: {
      renderPhotos: async (list: CatalogPhoto[], settings: Partial<ExportSettings>) => {
        rendered.push(...list.map((photo) => ({ photo, settings })));
        return list.map((photo) => ({ photo, blob: photo.decodeError ? null : new Blob(["tiff"]), width: 1, height: 1 }));
      },
      describeResult: ({ exported, standIns }: ExportResult) =>
        `Exported ${exported}. ${(standIns ?? []).map((s) => `${s.filename}: ${s.used}`).join(", ")}.`,
    },
    project: {
      pathOf: (dir: FakeDir) => dir.path,
      holds: async (dir: FakeDir, name: string) => [...dir.files.keys(), ...dir.dirs.keys()].some((n) => n.toLowerCase() === name.toLowerCase()),
      fileInfo: async (dir: FakeDir, name: string) => {
        if (state.busy.has(name)) throw new Error("EBUSY");
        const file = dir.files.get(name);
        return file ? { size: file.data.size, modified: file.modified } : null;
      },
      reveal: async () => true,
      pickKeptDirectory: async () => {
        if (!options.pickedFolder) return null;
        kept.set("folder-1", options.pickedFolder);
        return { token: "folder-1", folder: options.pickedFolder };
      },
      openKeptDirectory: async (token: string) => (kept.has(token) ? { folder: kept.get(token) } : { problem: "gone" }),
      forgetKeptDirectory: async (token: string) => void kept.delete(token),
    },
    library: {
      isSupportedName: (name: string) => /\.(tif|tiff|jpg|png|nef)$/i.test(name),
      readMetadata: async (handle: { name: string }) => ({ exif: exifOf.get(handle.name) ?? {} }),
      importInPlace: async (paths: string[]) =>
        paths.map((path) => {
          imported.push(path);
          if (state.unreadable) return { path, error: "No decoder could read this file." };
          const known = catalog.getState().photos.find((p) => p.relPath === path);
          return known ? { path, id: known.id, updated: true } : { path, id: addPhoto(path).id };
        }),
    },
    catalog: {
      photoDisplayName: (p: CatalogPhoto) => (p.copyName ? p.filename.replace(/(\.\w+)$/, `_${p.copyName}$1`) : p.filename),
      targetIds: () => catalog.getState().photos.slice(0, 1).map((p) => p.id),
      stackOf,
      setStack: async (ids: string[], opts?: { cover?: string }) => {
        const stackId = `stack-${ids.join()}`;
        catalog.setState((s) => ({
          photos: s.photos.map((p) => {
            if (!ids.includes(p.id)) return p;
            const { stackCover: _, ...rest } = p;
            return p.id === opts?.cover ? { ...rest, stackId, stackCover: true } : { ...rest, stackId };
          }),
        }));
      },
    },
  };

  const exifOf = new Map<string, CatalogPhoto["exif"]>();

  /** A photo of the catalogue whose file is in its folder. */
  function addPhoto(relPath: string, over: Partial<CatalogPhoto> = {}): CatalogPhoto {
    const slash = relPath.lastIndexOf("/");
    const [folder, filename] = [relPath.slice(0, Math.max(slash, 0)), relPath.slice(slash + 1)];
    const photo = { id: `id:${relPath}`, filename, relPath, folder, exif: exifOf.get(filename) ?? {}, dateImported: Date.now(), ...over } as CatalogPhoto;
    const dir = folderAt(folder);
    if (!dir.files.has(filename)) dir.files.set(filename, { data: new Blob(["raw"]), modified: Date.now() });
    catalog.setState((s) => ({ photos: [...s.photos, photo] }));
    return photo;
  }

  return {
    // The parts of the API the extension uses; anything else it reached for would throw.
    api: api as unknown as SafelightAPI,
    root,
    values,
    notices,
    opened,
    rendered,
    imported,
    menu,
    keys,
    sections,
    asked,
    state,
    catalog,
    project,
    stackOf,
    addPhoto,
    folderAt,
    /** Another app writes `name` into `folder`. */
    save(folder: string | FakeDir, name: string, content: string, exif?: CatalogPhoto["exif"]) {
      const dir = typeof folder === "string" ? folderAt(folder) : folder;
      if (exif) exifOf.set(name, exif);
      dir.files.set(name, { data: new Blob([content]), modified: Date.now() });
    },
    names: (folder = "") => [...folderAt(folder).files.keys()].sort(),
  };
}

export type Rig = ReturnType<typeof fakeApi>;

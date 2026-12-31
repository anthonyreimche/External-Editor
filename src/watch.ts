// Files coming back. While files are out with another app, their size and time
// are looked at every couple of seconds; one that was saved, and has stopped
// changing, is brought into the Library, or read again when it is there
// already. The folders they are in are looked through as well, for a file saved
// under another name.

import { alone, ifAlone } from "./lock";
import { folderOf, openProject, pathIn, photoAt, photos, relPathOf, stackWith, type OpenProject } from "./library";
import { joinRel, sameBase, savedFrom } from "./names";
import { readPref } from "./prefs";
import type { CatalogPhoto, ExifData, SafelightAPI } from "./safelight";
import type { SentFile, SentFiles, Where } from "./sent";

const EVERY_MS = 2000;
/** The folders are read through on one check in this many. */
const FOLDERS_EVERY = 3;
/** Checks a file may be missing for before it is taken for deleted: some apps
 *  save by putting a new file in its place. */
const MISSES_ALLOWED = 5;
const TRIES = 4;

interface FileState {
  size: number;
  modified: number;
}

const differs = (a: FileState, b: FileState) => a.size !== b.size || a.modified !== b.modified;

/** Whether two photos' metadata says they are the same shot: its time, to the
 *  part of a second where both have one, and its camera. */
function sameShot(a: ExifData, b: ExifData): boolean {
  if (!a.dateTimeOriginal || a.dateTimeOriginal !== b.dateTimeOriginal) return false;
  if (a.subSecTimeOriginal && b.subSecTimeOriginal && a.subSecTimeOriginal !== b.subSecTimeOriginal) return false;
  return a.cameraModel === b.cameraModel;
}

export interface Watcher {
  /** Look at every file now. */
  check(): Promise<void>;
  stop(): void;
}

export function watchFiles(api: SafelightAPI, sent: SentFiles): Watcher {
  const t = api.i18n.t;
  const misses = new Map<string, number>();
  const failures = new Map<string, number>();
  /** Files seen changed, as they were then: brought back once a second look
   *  finds them the same. By path. */
  const settling = new Map<string, FileState>();
  /** Files in the folders that belong to none of ours, with the time they had. */
  const strangers = new Map<string, number>();
  let round = 0;
  let folderBusy = false;

  const originalOf = (file: SentFile) => photos(api).find((p) => p.id === file.photoId);

  /** Whether the file at `path` is as it was when last looked at. */
  function settled(path: string, now: FileState): boolean {
    const before = settling.get(path);
    if (before && !differs(before, now)) {
      settling.delete(path);
      return true;
    }
    settling.set(path, now);
    return false;
  }

  function sayBack(file: SentFile, stacked: boolean): void {
    const original = originalOf(file);
    api.ui.notify({
      tone: "success",
      project: true,
      message:
        stacked && original
          ? t("{name} is in the Library, stacked with {original}.", { name: file.name, original: api.catalog.photoDisplayName(original) })
          : t("{name} is in the Library.", { name: file.name }),
    });
  }

  /** Put the photo `resultId` with its original, the first time it is seen. */
  async function takeIn(file: SentFile, resultId: string, now: FileState): Promise<void> {
    const first = !file.resultId;
    const stacked = first && readPref(api.settings, "stack") && (await stackWith(api, file.photoId, resultId));
    sent.update(file.id, { ...now, resultId, at: Date.now() });
    if (first) sayBack(file, stacked);
  }

  /** Bring a file saved in the project into the Library. */
  async function bringBack(file: SentFile, relPath: string, now: FileState): Promise<void> {
    const [result] = await api.library.importInPlace([relPath]);
    if (result && "id" in result) {
      failures.delete(relPath);
      return takeIn(file, result.id, now);
    }
    const tries = (failures.get(relPath) ?? 0) + 1;
    failures.set(relPath, tries);
    if (tries < TRIES) return;
    failures.delete(relPath);
    sent.update(file.id, now);
    console.warn(`[external-editor] ${relPath}: ${result?.error ?? "no answer"}`);
    api.ui.notify({ tone: "error", project: true, message: t("{name} was saved, but Safelight can't read it.", { name: file.name }) });
  }

  function sayKept(file: SentFile, dir: FileSystemDirectoryHandle): void {
    const folder = api.project.pathOf(dir) ?? dir.name;
    api.ui.notify({
      tone: "success",
      message: t("{name} was saved in {folder}, outside the open folder, so it isn't in the Library.", { name: file.name, folder }),
      action: { label: t("Show in folder"), run: () => void api.project.reveal(pathIn(api, dir, file.name)) },
    });
  }

  async function checkFile(project: OpenProject, file: SentFile): Promise<void> {
    const dir = await folderOf(api, project, file.where);
    let now: FileState | null;
    try {
      now = dir && (await api.project.fileInfo(dir, file.name));
    } catch {
      return; // The app is writing it.
    }
    if (!dir || !now) {
      const missed = (misses.get(file.id) ?? 0) + 1;
      misses.set(file.id, missed);
      if (dir && missed >= MISSES_ALLOWED) sent.remove([file.id]);
      return;
    }
    misses.delete(file.id);
    const state = now;
    const relPath = relPathOf(file.where, file.name);
    if (!differs(file, state)) {
      // The folder's own scan took it while Safelight was closed.
      const scanned = relPath !== null && file.resultId === undefined ? photoAt(api, relPath) : undefined;
      if (scanned) await takeIn(file, scanned.id, state);
      return;
    }
    if (!settled(pathIn(api, dir, file.name), state)) return;
    if (relPath !== null) return bringBack(file, relPath, state);
    if (file.resultId === undefined) sayKept(file, dir);
    sent.update(file.id, { ...state, resultId: "", at: Date.now() });
  }

  /** The file of ours that `name`, new in their folder, was saved from: by its
   *  name, else by the shot its metadata names, unless several photos could be
   *  meant. */
  function sourceOf(name: string, exif: ExifData | null, files: SentFile[]): SentFile | undefined {
    const named = files.filter((f) => savedFrom(name, f.name)).sort((a, b) => b.name.length - a.name.length || b.at - a.at);
    if (named[0] || !exif) return named[0];
    const matching = files.filter((f) => {
      const original = originalOf(f);
      // A file named as the original is an export or the camera's own JPEG.
      return original && !sameBase(name, original.filename) && sameShot(exif, original.exif);
    });
    const shots = new Set(matching.map((f) => originalOf(f)?.relPath));
    return shots.size === 1 ? matching.sort((a, b) => b.at - a.at)[0] : undefined;
  }

  /** Look for files saved under another name in `folder`, where `files` are.
   *  True while one of them is still being written. */
  async function checkFolder(project: OpenProject, folder: string, files: SentFile[]): Promise<boolean> {
    const where: Where = { kind: "project", folder };
    const dir = await folderOf(api, project, where);
    if (!dir) return false;
    const ours = new Set(files.map((f) => f.name.toLowerCase()));
    const known = new Map<string, CatalogPhoto>();
    for (const p of photos(api)) if (p.folder === folder && !p.copyOf) known.set(p.filename.toLowerCase(), p);
    const since = Math.min(...files.map((f) => f.since));
    let waiting = false;

    for await (const name of dir.keys()) {
      if (ours.has(name.toLowerCase()) || name.startsWith(".") || !api.library.isSupportedName(name)) continue;
      const relPath = joinRel(folder, name);
      // The folder's own scan may have taken it while Safelight was closed.
      const photo = known.get(name.toLowerCase());
      if (photo && (api.catalog.stackOf(photo.id) || !sourceOf(name, photo.exif, files))) continue;
      let now: FileState | null;
      try {
        now = await api.project.fileInfo(dir, name);
      } catch {
        waiting = true;
        continue;
      }
      if (!now || strangers.get(relPath) === now.modified) continue;
      if (now.modified < since) {
        strangers.set(relPath, now.modified);
        continue;
      }
      if (!settled(relPath, now)) {
        waiting = true;
        continue;
      }
      const exif = photo?.exif ?? (await api.library.readMetadata(await dir.getFileHandle(name)))?.exif ?? null;
      const source = sourceOf(name, exif, files);
      if (!source) {
        strangers.set(relPath, now.modified);
        continue;
      }
      // Known from here on, at no size yet: a file that can't be read this time is tried again.
      const file = sent.add({ project: project.path, photoId: source.photoId, where, name, size: -1, modified: 0, since: source.since });
      if (photo) await takeIn(file, photo.id, now);
      else await bringBack(file, relPath, now);
    }
    return waiting;
  }

  async function look(everything: boolean): Promise<void> {
    const project = openProject(api);
    if (!project) return;
    const mine = () => sent.list().filter((f) => f.project === project.path);
    if (mine().length === 0) return;
    const work = async () => {
      for (const file of mine()) await checkFile(project, file);
      if (!everything && round++ % FOLDERS_EVERY !== 0 && !folderBusy) return;
      folderBusy = false;
      const folders = new Map<string, SentFile[]>();
      for (const file of mine()) {
        if (file.where.kind !== "project") continue;
        const { folder } = file.where;
        folders.set(folder, [...(folders.get(folder) ?? []), file]);
      }
      for (const [folder, files] of folders) folderBusy = (await checkFolder(project, folder, files)) || folderBusy;
    };
    await (everything ? alone(project.path, work) : ifAlone(project.path, work));
  }

  const quietly = (everything: boolean) =>
    look(everything).catch((error: unknown) => console.warn("[external-editor] looking for saved files failed:", error));
  const timer = setInterval(() => void quietly(false), EVERY_MS);
  const onFocus = () => void quietly(false);
  window.addEventListener("focus", onFocus);

  return {
    check: () => look(true),
    stop() {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    },
  };
}

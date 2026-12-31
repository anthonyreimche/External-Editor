// Photos going out: each drawn at full size as a 16-bit TIFF, written beside
// its original, then all of them opened in the app at once.

import { alone } from "./lock";
import { folderOf, openProject, pathIn, photoAt, photos, relPathOf, type OpenProject } from "./library";
import { cleanFolder, cleanSuffix, joinRel, numbered, pathWithin, sentBase } from "./names";
import { DEFAULTS, readPref, writePref, type Editor } from "./prefs";
import type { CatalogPhoto, ExportResult, ExportSettings, NoticeOptions, RenderedPhoto, SafelightAPI } from "./safelight";
import type { SentFile, SentFiles, Where } from "./sent";

export const EXTENSION_ID = "external-editor";

/** CatalogPhoto.fileReading of a file read at its own bit depth and through its profile. */
const READ_IN_FULL = 2;

/** The photo's own folder takes no files, and no other has been picked. */
class NoFolder extends Error {}

export type SendAs = "edited" | "original";

/** Ask for the folder that photos whose own can't be written to go into. */
export async function pickFallbackFolder(api: SafelightAPI): Promise<boolean> {
  const before = readPref(api.settings, "fallbackFolder");
  const picked = await api.project.pickKeptDirectory(EXTENSION_ID, before?.token ?? null);
  if (!picked) return false;
  writePref(api.settings, "fallbackFolder", { token: picked.token, path: api.project.pathOf(picked.folder) ?? picked.folder.name });
  if (before && before.token !== picked.token) await api.project.forgetKeptDirectory(before.token);
  return true;
}

export interface Sender {
  send(editor: Editor, ids: readonly string[], as: SendAs): Promise<void>;
  stop(): void;
}

export function createSender(api: SafelightAPI, sent: SentFiles): Sender {
  const t = api.i18n.t;
  const stopped = new AbortController();
  const tell = (notice: NoticeOptions) => api.ui.notify(notice);

  /** Where the file for `photo` goes: beside it, in the subfolder, or in the
   *  folder picked for photos whose own can't be written to. */
  async function placeFor(project: OpenProject, photo: CatalogPhoto): Promise<{ where: Where; dir: FileSystemDirectoryHandle }> {
    if ((await api.commands.canSaveBeside(photo)) === null) {
      let folder = photo.folder;
      if (readPref(api.settings, "place") === "subfolder") {
        const subfolder = cleanFolder(readPref(api.settings, "subfolder"), DEFAULTS.subfolder);
        if (folder.split("/").pop()?.toLowerCase() !== subfolder.toLowerCase()) {
          const beside = await folderOf(api, project, { kind: "project", folder });
          await beside?.getDirectoryHandle(subfolder, { create: true });
          folder = joinRel(folder, subfolder);
        }
      }
      const where: Where = { kind: "project", folder };
      const dir = await folderOf(api, project, where);
      if (dir) return { where, dir };
    }
    const picked = readPref(api.settings, "fallbackFolder");
    const kept = picked && (await api.project.openKeptDirectory(picked.token));
    if (!picked || !kept || !("folder" in kept)) throw new NoFolder();
    const path = api.project.pathOf(kept.folder) ?? picked.path;
    const inside = pathWithin(project.path, path);
    const where: Where = inside === null ? { kind: "kept", token: picked.token, path } : { kind: "project", folder: inside };
    return { where, dir: kept.folder };
  }

  async function freeName(where: Where, dir: FileSystemDirectoryHandle, photo: CatalogPhoto): Promise<string> {
    const base = sentBase(api.catalog.photoDisplayName(photo), cleanSuffix(readPref(api.settings, "suffix"), DEFAULTS.suffix));
    for (let n = 1; ; n++) {
      const name = `${numbered(base, n)}.tif`;
      const relPath = relPathOf(where, name);
      const catalogued = relPath !== null && photoAt(api, relPath) !== undefined;
      if (!catalogued && !(await api.project.holds(dir, name, { caseInsensitive: true }))) return name;
    }
  }

  async function draw(photo: CatalogPhoto, as: SendAs, signal: AbortSignal): Promise<RenderedPhoto | undefined> {
    const settings: Partial<ExportSettings> = {
      format: "image/tiff",
      tiffBitDepth: 16,
      colorSpace: readPref(api.settings, "colorSpace"),
      longEdge: null,
      sharpenAmount: 0,
      includeMetadata: true,
      includeLocation: true,
    };
    // An edit is kept under the photo's id: under one that has none, the photo
    // is drawn as it would open for the first time. The older reading a TIFF or
    // PNG can be held to belongs to its edit too.
    const source = as === "original" ? { ...photo, id: `${EXTENSION_ID}:${photo.id}`, fileReading: READ_IN_FULL } : photo;
    const [drawn] = await api.export.renderPhotos([source], settings, undefined, { processors: false, signal });
    return drawn;
  }

  /** Write the file and note it, with no window looking for new files between. */
  function write(project: OpenProject, photo: CatalogPhoto, blob: Blob, place: { where: Where; dir: FileSystemDirectoryHandle }) {
    return alone(project.path, async (): Promise<{ file: SentFile; path: string }> => {
      const { where, dir } = place;
      const name = await freeName(where, dir, photo);
      const handle = await dir.getFileHandle(name, { create: true });
      try {
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        const info = await api.project.fileInfo(dir, name);
        if (!info) throw new Error(`${name} isn't there after it was written.`);
        const file = sent.add({ project: project.path, photoId: photo.id, where, name, ...info, since: info.modified });
        return { file, path: pathIn(api, dir, name) };
      } catch (error) {
        await dir.removeEntry(name).catch(() => {});
        throw error;
      }
    });
  }

  /** Take back files the app never got. */
  async function takeBack(project: OpenProject, files: readonly SentFile[]): Promise<void> {
    sent.remove(files.map((f) => f.id));
    for (const file of files) await (await folderOf(api, project, file.where))?.removeEntry(file.name).catch(() => {});
  }

  async function run(editor: Editor, ids: readonly string[], as: SendAs): Promise<void> {
    const project = openProject(api);
    const wanted = photos(api).filter((p) => ids.includes(p.id) && !p.missing);
    if (!project) {
      tell({ tone: "warning", message: t("The folder is still being read. Try again once it has loaded.") });
      return;
    }
    if (wanted.length === 0) return;

    const cancel = new AbortController();
    const signal = AbortSignal.any([cancel.signal, stopped.signal]);
    const progress = tell({
      message: t("Preparing photos for {app}…", { app: editor.name }),
      progress: 0,
      project: true,
      action: { label: t("Cancel"), run: () => cancel.abort() },
    });
    const written: { file: SentFile; path: string }[] = [];
    const failed: string[] = [];
    const reasons = new Set<string>();
    const standIns: NonNullable<ExportResult["standIns"]> = [];
    let unplaced = false;
    try {
      for (const [i, photo] of wanted.entries()) {
        const name = api.catalog.photoDisplayName(photo);
        try {
          const place = await placeFor(project, photo);
          const drawn = await draw(photo, as, signal);
          if (signal.aborted) break;
          if (drawn?.blob) {
            written.push(await write(project, photo, drawn.blob, place));
            if (drawn.standIn) standIns.push({ filename: name, used: drawn.standIn });
          } else {
            failed.push(name);
            if (drawn?.failure) reasons.add(drawn.failure);
          }
        } catch (error) {
          if (error instanceof NoFolder) {
            unplaced = true;
            break;
          }
          console.warn(`[external-editor] ${name} couldn't be sent:`, error);
          failed.push(name);
        }
        progress.update({ progress: (i + 1) / wanted.length });
      }
    } finally {
      progress.close();
    }

    const files = written.map((w) => w.file);
    if (signal.aborted || unplaced) await takeBack(project, files);
    if (signal.aborted) return;
    if (unplaced) {
      tell({
        tone: "warning",
        project: true,
        message: t("The photo's folder can't be written to. Choose a folder for the files {app} edits.", { app: editor.name }),
        action: {
          label: t("Choose folder…"),
          run: () => void pickFallbackFolder(api).then((picked) => (picked ? send(editor, ids, as) : undefined)),
        },
      });
      return;
    }
    if (failed.length > 0) {
      const message = t("{names} couldn't be prepared for {app}.", { names: failed.join(", "), app: editor.name });
      tell({ tone: "error", message: [message, ...reasons].join(" ") });
    }
    if (files.length === 0) return;
    try {
      await api.programs.open(editor.token, written.map((w) => w.path));
    } catch (error) {
      console.warn(`[external-editor] ${editor.path} couldn't be opened:`, error);
      await takeBack(project, files);
      tell({
        tone: "error",
        message: t("{app} couldn't be opened. If it was moved or updated, add it again in Preferences.", { app: editor.name }),
        action: { label: t("Open Preferences"), run: () => api.preferences.open(EXTENSION_ID) },
      });
      return;
    }
    if (standIns.length > 0) {
      const exported = { exported: files.length, failed: [], degradedTo8Bit: 0, reducedPrecision: 0, standIns };
      tell({ tone: "warning", message: api.export.describeResult(exported) });
    }
  }

  let queue: Promise<void> = Promise.resolve();
  function send(editor: Editor, ids: readonly string[], as: SendAs): Promise<void> {
    queue = queue
      .then(() => run(editor, ids, as))
      .catch((error: unknown) => console.warn("[external-editor] sending photos failed:", error));
    return queue;
  }

  return { send, stop: () => stopped.abort() };
}

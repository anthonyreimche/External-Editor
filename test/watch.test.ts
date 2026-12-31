import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sentFiles } from "../src/sent";
import { createSender } from "../src/send";
import { readPref } from "../src/prefs";
import { watchFiles, type Watcher } from "../src/watch";
import { FakeDir, fakeApi, fakeLocks, type Options } from "./support/fake-api";

let watcher: Watcher | null = null;
beforeEach(() => {
  fakeLocks();
  vi.useFakeTimers({ now: new Date("2026-12-30T10:00:00Z") });
});
afterEach(() => {
  watcher?.stop();
  watcher = null;
  vi.useRealTimers();
});

const SHOT = { dateTimeOriginal: "2026:12:01 09:00:00", cameraModel: "X-1" };

/** One photo out with an app, and Safelight watching. */
async function sentPhoto(options?: Options) {
  const r = fakeApi(options);
  const sent = sentFiles(r.api.settings);
  const photo = r.addPhoto("2026/IMG_1.nef", { exif: SHOT });
  await createSender(r.api, sent).send(readPref(r.api.settings, "editors")[0], [photo.id], "edited");
  watcher = watchFiles(r.api, sent);
  return { ...r, sent, photo };
}
/** Long enough for a saved file to be seen, looked at again and brought back. */
const wait = (ms = 15_000) => vi.advanceTimersByTimeAsync(ms);
const result = "id:2026/IMG_1-Edit.tif";

describe("a file saved in the app", () => {
  it("does nothing until it is saved", async () => {
    const r = await sentPhoto();
    await wait(60_000);
    expect(r.imported).toEqual([]);
  });

  it("comes into the Library on top of a stack with its original", async () => {
    const r = await sentPhoto();
    await wait();
    r.save("2026", "IMG_1-Edit.tif", "retouched");
    await wait();
    expect(r.imported).toEqual(["2026/IMG_1-Edit.tif"]);
    expect(r.stackOf(r.photo.id)).toMatchObject({ ids: [r.photo.id, result], cover: result });
    expect(r.notices.filter((n) => !n.closed)).toMatchObject([{ tone: "success", message: "IMG_1-Edit.tif is in the Library, stacked with IMG_1.nef." }]);
  });

  it("is read again on each later save, without restacking or another notice", async () => {
    const r = await sentPhoto();
    await wait();
    r.save("2026", "IMG_1-Edit.tif", "one");
    await wait();
    r.catalog.setState((s) => ({ photos: s.photos.map((p) => ({ ...p, stackId: undefined })) }));
    r.save("2026", "IMG_1-Edit.tif", "two, longer");
    await wait();
    r.save("2026", "IMG_1-Edit.tif", "three, longer still");
    await wait();
    expect(r.imported).toHaveLength(3);
    expect(r.stackOf(r.photo.id)).toBeNull();
    expect(r.notices.filter((n) => !n.closed)).toHaveLength(1);
  });

  it("waits until the app has finished writing it", async () => {
    const r = await sentPhoto();
    for (let i = 1; i <= 8; i++) {
      r.save("2026", "IMG_1-Edit.tif", "x".repeat(i * 10));
      await wait(1900);
    }
    expect(r.imported).toEqual([]);
    r.state.busy.add("IMG_1-Edit.tif");
    await wait();
    expect(r.imported).toEqual([]);
    r.state.busy.clear();
    await wait();
    expect(r.imported).toEqual(["2026/IMG_1-Edit.tif"]);
  });

  it("joins the stack its original is in, under the cover Preferences names", async () => {
    const r = await sentPhoto({ settings: { cover: "original" } });
    const twin = r.addPhoto("2026/IMG_2.nef");
    await r.api.catalog.setStack([r.photo.id, twin.id], { cover: twin.id });
    r.save("2026", "IMG_1-Edit.tif", "retouched");
    await wait();
    expect(r.stackOf(r.photo.id)).toMatchObject({ ids: [r.photo.id, twin.id, result], cover: twin.id });
  });

  it("isn't stacked when Preferences says so, or when the original has left", async () => {
    const off = await sentPhoto({ settings: { stack: false } });
    off.save("2026", "IMG_1-Edit.tif", "retouched");
    await wait();
    expect(off.imported).toHaveLength(1);
    expect(off.stackOf(off.photo.id)).toBeNull();
    watcher?.stop();

    const left = await sentPhoto();
    left.catalog.setState({ photos: [] });
    left.save("2026", "IMG_1-Edit.tif", "retouched");
    await wait();
    expect(left.notices.filter((n) => !n.closed)).toMatchObject([{ message: "IMG_1-Edit.tif is in the Library." }]);
  });

  it("is said to be unreadable once, and tried again at the next save", async () => {
    const r = await sentPhoto();
    r.state.unreadable = true;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    r.save("2026", "IMG_1-Edit.tif", "layers");
    await wait(60_000);
    expect(r.notices.filter((n) => n.tone === "error")).toHaveLength(1);
    const tried = r.imported.length;
    await wait(60_000);
    expect(r.imported).toHaveLength(tried);
    r.state.unreadable = false;
    r.save("2026", "IMG_1-Edit.tif", "flattened now");
    await wait();
    expect(r.stackOf(r.photo.id)).not.toBeNull();
  });

  it("is let go once it has been deleted, and not while an app swaps it", async () => {
    const r = await sentPhoto();
    r.folderAt("2026").files.delete("IMG_1-Edit.tif");
    await wait(4000);
    expect(r.sent.list()).toHaveLength(1);
    r.save("2026", "IMG_1-Edit.tif", "swapped in");
    await wait();
    expect(r.imported).toHaveLength(1);
    r.folderAt("2026").files.delete("IMG_1-Edit.tif");
    await wait(20_000);
    expect(r.sent.list()).toEqual([]);
  });
});

describe("a file saved under another name", () => {
  it("is known by its name, stacked, and followed from then on", async () => {
    const r = await sentPhoto();
    await wait();
    r.save("2026", "IMG_1-Edit final.jpg", "flat");
    await wait(20_000);
    expect(r.stackOf(r.photo.id)?.ids).toEqual([r.photo.id, "id:2026/IMG_1-Edit final.jpg"]);
    r.save("2026", "IMG_1-Edit final.jpg", "flat, again");
    await wait();
    expect(r.imported).toEqual(["2026/IMG_1-Edit final.jpg", "2026/IMG_1-Edit final.jpg"]);
  });

  it("is known by the shot its metadata names", async () => {
    const r = await sentPhoto();
    await wait();
    r.save("2026", "Sunset.tif", "renamed", SHOT);
    await wait(20_000);
    expect(r.stackOf(r.photo.id)?.ids).toEqual([r.photo.id, "id:2026/Sunset.tif"]);
  });

  it("leaves alone an export of the original, another shot, and a file that was there before", async () => {
    const r = await sentPhoto();
    r.save("2026", "Older.tif", "was there", SHOT);
    r.folderAt("2026").files.get("Older.tif")!.modified -= 60_000;
    await wait();
    r.save("2026", "IMG_1.jpg", "export", SHOT);
    r.save("2026", "Other.tif", "other", { ...SHOT, dateTimeOriginal: "2026:12:01 09:00:05" });
    r.save("2026", "notes.txt", "text");
    await wait(30_000);
    expect(r.imported).toEqual([]);
  });

  it("isn't guessed at when two photos out were taken at that second", async () => {
    const r = await sentPhoto();
    const twin = r.addPhoto("2026/IMG_2.nef", { exif: SHOT });
    await createSender(r.api, r.sent).send(readPref(r.api.settings, "editors")[0], [twin.id], "edited");
    await wait();
    r.save("2026", "Sunset.tif", "renamed", SHOT);
    await wait(20_000);
    expect(r.imported).toEqual([]);
  });

  it("is tried again when it can't be read at first", async () => {
    const r = await sentPhoto();
    await wait();
    r.state.unreadable = true;
    r.save("2026", "IMG_1-Edit b.tif", "half");
    await wait(8000);
    expect(r.imported.length).toBeGreaterThan(0);
    r.state.unreadable = false;
    await wait();
    expect(r.stackOf(r.photo.id)?.ids).toEqual([r.photo.id, "id:2026/IMG_1-Edit b.tif"]);
  });
});

describe("a file saved while Safelight was closed", () => {
  /** Closed after sending, then opened again on the same settings and files. */
  async function reopened(whileClosed: (r: Awaited<ReturnType<typeof sentPhoto>>) => void) {
    const r = await sentPhoto();
    watcher?.stop();
    vi.setSystemTime(Date.now() + 3_600_000);
    whileClosed(r);
    r.project.setState({ opening: true });
    watcher = watchFiles(r.api, sentFiles(r.api.settings));
    await wait();
    expect(r.stackOf(r.photo.id)).toBeNull();
    r.project.setState({ opening: false });
    await wait(20_000);
    return r;
  }

  it("is stacked once the folder has been read, though the folder's own scan took it", async () => {
    const r = await reopened((r) => {
      r.save("2026", "IMG_1-Edit.tif", "retouched");
      r.addPhoto("2026/IMG_1-Edit.tif");
    });
    expect(r.stackOf(r.photo.id)).toMatchObject({ ids: [r.photo.id, result], cover: result });
  });

  it("is found under another name as well", async () => {
    const r = await reopened((r) => {
      r.save("2026", "IMG_1-Edit.tif", "retouched");
      r.addPhoto("2026/IMG_1-Edit.tif");
      r.save("2026", "IMG_1-Edit bw.tif", "another");
      r.addPhoto("2026/IMG_1-Edit bw.tif");
    });
    expect(r.stackOf(r.photo.id)?.ids).toEqual([r.photo.id, result, "id:2026/IMG_1-Edit bw.tif"]);
  });

  it("is stacked even when it was never saved, since the scan took it", async () => {
    const r = await reopened((r) => void r.addPhoto("2026/IMG_1-Edit.tif"));
    expect(r.stackOf(r.photo.id)?.ids).toEqual([r.photo.id, result]);
  });
});

describe("a file kept outside the project", () => {
  it("is said to be saved, once, with the way to it", async () => {
    const elsewhere = new FakeDir("Edits", "E:/Edits");
    const r = fakeApi({ settings: { fallbackFolder: { token: "folder-1", path: "E:/Edits" } }, pickedFolder: elsewhere });
    await r.api.project.pickKeptDirectory("x");
    const sent = sentFiles(r.api.settings);
    const photo = r.addPhoto("IMG_1.nef");
    r.root.readOnly = true;
    await createSender(r.api, sent).send(readPref(r.api.settings, "editors")[0], [photo.id], "edited");
    watcher = watchFiles(r.api, sent);
    for (const text of ["one", "one two"]) {
      r.save(elsewhere, "IMG_1-Edit.tif", text);
      await wait();
    }
    expect(r.imported).toEqual([]);
    expect(r.notices.filter((n) => !n.closed)).toMatchObject([{ tone: "success", action: { label: "Show in folder" } }]);
  });
});

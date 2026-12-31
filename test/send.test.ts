import { beforeEach, describe, expect, it } from "vitest";
import { readPref, type Editor } from "../src/prefs";
import { createSender, type SendAs } from "../src/send";
import { sentFiles } from "../src/sent";
import { FakeDir, fakeApi, fakeLocks, type Options, type Rig } from "./support/fake-api";

beforeEach(fakeLocks);

function rig(options?: Options) {
  const r = fakeApi(options);
  const sent = sentFiles(r.api.settings);
  const sender = createSender(r.api, sent);
  const send = (ids: string[], as: SendAs = "edited") => sender.send(readPref(r.api.settings, "editors")[0] as Editor, ids, as);
  return { ...r, sent, sender, send };
}
const last = (r: Rig) => r.notices[r.notices.length - 1];

describe("sending a photo", () => {
  it("writes a full-size 16-bit TIFF beside it and opens that in the app", async () => {
    const r = rig();
    const photo = r.addPhoto("2026/IMG_1.nef");
    await r.send([photo.id]);
    expect(r.rendered[0].photo).toBe(photo);
    expect(r.rendered[0].settings).toMatchObject({ format: "image/tiff", tiffBitDepth: 16, colorSpace: "srgb", longEdge: null, sharpenAmount: 0, includeMetadata: true });
    expect(r.names("2026")).toEqual(["IMG_1-Edit.tif", "IMG_1.nef"]);
    expect(r.opened).toEqual([{ token: "t1", files: ["D:\\Photos\\2026\\IMG_1-Edit.tif"] }]);
    expect(r.sent.list()).toMatchObject([{ photoId: photo.id, name: "IMG_1-Edit.tif", where: { kind: "project", folder: "2026" }, project: "D:/Photos" }]);
    expect(r.notices.every((n) => n.closed)).toBe(true);
  });

  it("draws the photo without its edits when asked, and still knows whose it is", async () => {
    const r = rig();
    const photo = r.addPhoto("IMG_1.nef");
    await r.send([photo.id], "original");
    expect(r.rendered[0].photo).toMatchObject({ filename: "IMG_1.nef" });
    expect(r.rendered[0].photo.id).not.toBe(photo.id);
    expect(r.sent.list()[0].photoId).toBe(photo.id);
  });

  it("reads a scan edited in an older version in full for a send without edits, and as its edits were made for one with them", async () => {
    const r = rig();
    const photo = r.addPhoto("scan.tif", { fileReading: 1 });
    await r.send([photo.id], "original");
    await r.send([photo.id], "edited");
    expect(r.rendered.map((d) => d.photo.fileReading)).toEqual([2, 1]);
  });

  it("opens several in one go, and each virtual copy under its own name", async () => {
    const r = rig();
    const a = r.addPhoto("IMG_1.nef");
    const copy = r.addPhoto("IMG_1.nef", { id: "copy", copyOf: a.id, copyName: "copy" });
    await r.send([a.id, copy.id]);
    expect(r.opened).toEqual([{ token: "t1", files: ["D:\\Photos\\IMG_1-Edit.tif", "D:\\Photos\\IMG_1_copy-Edit.tif"] }]);
    expect(r.sent.list().map((f) => f.photoId)).toEqual([a.id, "copy"]);
  });

  it("never writes over a file, on disk or in the catalogue", async () => {
    const r = rig();
    const photo = r.addPhoto("IMG_1.nef");
    r.save("", "img_1-edit.TIF", "someone else's");
    r.catalog.setState((s) => ({ photos: [...s.photos, { id: "gone", relPath: "IMG_1-Edit-2.tif", folder: "", filename: "IMG_1-Edit-2.tif", missing: true } as never] }));
    await r.send([photo.id]);
    expect(r.opened[0].files).toEqual(["D:\\Photos\\IMG_1-Edit-3.tif"]);
  });

  it("uses the subfolder and the suffix from Preferences", async () => {
    const r = rig({ settings: { place: "subfolder", subfolder: "Retouched", suffix: "_ps" } });
    await r.send([r.addPhoto("2026/IMG_1.nef").id, r.addPhoto("2026/Retouched/IMG_2_ps.tif").id]);
    expect(r.opened[0].files).toEqual(["D:\\Photos\\2026\\Retouched\\IMG_1_ps.tif", "D:\\Photos\\2026\\Retouched\\IMG_2_ps-2.tif"]);
  });

  it("sends the rest when one can't be drawn, and says which", async () => {
    const r = rig();
    const bad = r.addPhoto("bad.nef", { decodeError: "damaged" });
    await r.send([bad.id, r.addPhoto("good.nef").id]);
    expect(r.opened[0].files).toEqual(["D:\\Photos\\good-Edit.tif"]);
    expect(last(r)).toMatchObject({ tone: "error", message: "bad.nef couldn't be prepared for Retoucher." });
  });

  it("says why one can't be drawn, when Safelight does", async () => {
    const r = rig();
    r.api.export.renderPhotos = async ([photo]) => [{ photo, blob: null, width: 0, height: 0, failure: "There isn't enough memory." }];
    await r.send([r.addPhoto("a.nef").id, r.addPhoto("b.nef").id]);
    expect(last(r)).toMatchObject({ tone: "error", message: "a.nef, b.nef couldn't be prepared for Retoucher. There isn't enough memory." });
  });

  it("says when a photo wasn't sent from its RAW in full, in Safelight's words", async () => {
    const r = rig();
    const render = r.api.export.renderPhotos;
    r.api.export.renderPhotos = async (...args) =>
      (await render(...args)).map((image) => (image.photo.filename === "new.cr3" ? { ...image, standIn: "preview" } : image));
    await r.send([r.addPhoto("new.cr3").id, r.addPhoto("good.nef").id]);
    expect(r.opened[0].files).toHaveLength(2);
    expect(last(r)).toMatchObject({ tone: "warning", message: "Exported 2. new.cr3: preview." });
  });

  it("leaves out photos whose original is missing", async () => {
    const r = rig();
    await r.send([r.addPhoto("IMG_1.nef", { missing: true }).id]);
    expect(r.rendered).toEqual([]);
    expect(r.opened).toEqual([]);
  });

  it("takes the files back when the app is gone, and offers Preferences", async () => {
    const r = rig();
    r.state.openFails = true;
    await r.send([r.addPhoto("IMG_1.nef").id]);
    expect(r.names()).toEqual(["IMG_1.nef"]);
    expect(r.sent.list()).toEqual([]);
    expect(last(r)).toMatchObject({ tone: "error", action: { label: "Open Preferences" } });
    last(r).action!.run();
    expect(r.state.preferences).toEqual(["external-editor"]);
  });

  it("takes the files back when it is cancelled", async () => {
    const r = rig();
    const ids = [r.addPhoto("a.nef").id, r.addPhoto("b.nef").id];
    const render = r.api.export.renderPhotos;
    let n = 0;
    r.api.export.renderPhotos = async (...args) => {
      if (++n === 2) r.notices[0].action!.run();
      return render(...args);
    };
    await r.send(ids);
    expect(r.names()).toEqual(["a.nef", "b.nef"]);
    expect(r.opened).toEqual([]);
    expect(r.sent.list()).toEqual([]);
  });
});

describe("a folder that can't be written to", () => {
  it("asks for one that can, remembers it and carries on", async () => {
    const elsewhere = new FakeDir("Edits", "E:/Edits");
    const r = rig({ pickedFolder: elsewhere });
    const photo = r.addPhoto("card/IMG_1.nef");
    r.folderAt("card").readOnly = true;
    await r.send([photo.id]);
    expect(r.opened).toEqual([]);
    expect(last(r)).toMatchObject({ tone: "warning", action: { label: "Choose folder…" } });
    last(r).action!.run();
    await expect.poll(() => r.opened).toEqual([{ token: "t1", files: ["E:\\Edits\\IMG_1-Edit.tif"] }]);
    expect(r.sent.list()[0].where).toEqual({ kind: "kept", token: "folder-1", path: "E:/Edits" });

    await r.send([photo.id]);
    expect(r.opened[1].files).toEqual(["E:\\Edits\\IMG_1-Edit-2.tif"]);
  });

  it("knows a folder picked inside the project as one of the project's", async () => {
    const r = rig();
    const photo = r.addPhoto("card/IMG_1.nef");
    r.folderAt("card").readOnly = true;
    r.values.fallbackFolder = { token: "folder-1", path: "D:/Photos/Edits" };
    const inside = r.folderAt("Edits");
    r.api.project.openKeptDirectory = async () => ({ folder: inside as unknown as FileSystemDirectoryHandle });
    await r.send([photo.id]);
    expect(r.sent.list()[0].where).toEqual({ kind: "project", folder: "Edits" });
  });
});

import { describe, expect, it } from "vitest";
import { cleanFolder, cleanSuffix, filePath, numbered, pathWithin, savedFrom, sentBase } from "../src/names";

describe("the name a photo goes out under", () => {
  it("is the photo's, with the suffix", () => {
    expect(sentBase("IMG_1.NEF", "-Edit")).toBe("IMG_1-Edit");
    expect(sentBase("IMG_1_copy 2.NEF", "-Edit")).toBe("IMG_1_copy 2-Edit");
  });

  it("keeps the one suffix of a photo that came back before", () => {
    expect(sentBase("IMG_1-Edit.tif", "-Edit")).toBe("IMG_1-Edit");
    expect(sentBase("IMG_1-edit-2.tif", "-Edit")).toBe("IMG_1-edit");
    expect(sentBase("IMG-2.jpg", "-Edit")).toBe("IMG-2-Edit");
  });

  it("is numbered from the second on", () => {
    expect([1, 2, 3].map((n) => numbered("a-Edit", n))).toEqual(["a-Edit", "a-Edit-2", "a-Edit-3"]);
  });

  it("holds nothing a file name can't, whatever was typed", () => {
    expect(cleanSuffix(" (retouch)", "-Edit")).toBe(" (retouch)");
    expect(cleanSuffix("/../x", "-Edit")).toBe("..x");
    expect(cleanSuffix("  ", "-Edit")).toBe("-Edit");
    expect(cleanFolder("..\\..", "Edits")).toBe("Edits");
    expect(cleanFolder("Retouched ", "Edits")).toBe("Retouched");
  });
});

describe("a file saved under another name", () => {
  it("is known by the name it was sent as", () => {
    expect(savedFrom("IMG_1-Edit.jpg", "IMG_1-Edit.tif")).toBe(true);
    expect(savedFrom("img_1-edit final.tif", "IMG_1-Edit.tif")).toBe(true);
    expect(savedFrom("IMG_1.jpg", "IMG_1-Edit.tif")).toBe(false);
    expect(savedFrom("IMG_10-Edit.tif", "IMG_1-Edit.tif")).toBe(false);
  });
});

describe("paths", () => {
  it("are written as the folder's system writes them", () => {
    expect(filePath("D:\\Photos/2026", "a.tif")).toBe("D:\\Photos\\2026\\a.tif");
    expect(filePath("//nas/photos", "a.tif")).toBe("\\\\nas\\photos\\a.tif");
    expect(filePath("/home/me/back\\slash", "a.tif")).toBe("/home/me/back\\slash/a.tif");
  });

  it("are inside the project or not", () => {
    expect(pathWithin("D:\\Photos", "d:/photos/Edits/new")).toBe("Edits/new");
    expect(pathWithin("D:/Photos", "D:/Photos/")).toBe("");
    expect(pathWithin("D:/Photos", "D:/Photos 2")).toBeNull();
    expect(pathWithin("/Photos", "/photos/a")).toBeNull();
  });
});

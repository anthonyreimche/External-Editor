// The names of the files that go out, and which files coming back belong to them.

/** What no file name may hold on every system, and what would make it hidden. */
const NOT_IN_NAMES = /[<>:"|?*\\/\u0000-\u001f]/g;

export function splitName(name: string): { base: string; ext: string } {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? { base: name.slice(0, dot), ext: name.slice(dot) } : { base: name, ext: "" };
}

/** The suffix the person typed, made safe in a file name; `fallback` when
 *  nothing of it is left, since the file mustn't take the original's name. */
export function cleanSuffix(typed: string, fallback: string): string {
  return typed.replace(NOT_IN_NAMES, "").replace(/[. ]+$/, "") || fallback;
}

/** The subfolder the person typed as one plain folder name. */
export function cleanFolder(typed: string, fallback: string): string {
  return typed.replace(NOT_IN_NAMES, "").replace(/^[. ]+|[. ]+$/g, "") || fallback;
}

const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "accent" }) === 0;

/** The base name of the file sent for `shownName`: "IMG_1.NEF" goes out as
 *  "IMG_1-Edit". A photo that is itself such a file keeps the one suffix. */
export function sentBase(shownName: string, suffix: string): string {
  const { base } = splitName(shownName);
  const bare = base.replace(/-\d+$/, "");
  for (const name of [base, bare]) {
    const start = name.length - suffix.length;
    if (start > 0 && same(name.slice(start), suffix)) return name;
  }
  return base + suffix;
}

export function numbered(base: string, n: number): string {
  return n === 1 ? base : `${base}-${n}`;
}

/** Whether `name` was saved from the file sent as `sent`: the same name with
 *  something after it ("IMG_1-Edit final.jpg") or with another ending. */
export function savedFrom(name: string, sent: string): boolean {
  const base = splitName(sent).base;
  return same(splitName(name).base.slice(0, base.length), base);
}

export function sameBase(a: string, b: string): boolean {
  return same(splitName(a).base, splitName(b).base);
}

const isWindowsPath = (path: string) => /^(?:[A-Za-z]:|[\\/]{2})/.test(path);

/** `name` in the folder at `folder`, written as the folder's own system does:
 *  some Windows programs take no path with "/" in it. */
export function filePath(folder: string, name: string): string {
  const path = `${folder.replace(/[/\\]+$/, "")}/${name}`;
  return isWindowsPath(path) ? path.replace(/\//g, "\\") : path;
}

/** Folder `path` relative to `root`, with "/" between names ("" for the root
 *  itself), or null when it is somewhere else. */
export function pathWithin(root: string, path: string): string | null {
  const tidy = (p: string) => p.replace(/[/\\]+/g, "/").replace(/\/$/, "");
  const [r, p] = [tidy(root), tidy(path)];
  const fold = (s: string) => (isWindowsPath(root) ? s.toLowerCase() : s);
  if (fold(p) === fold(r)) return "";
  return fold(p).startsWith(`${fold(r)}/`) ? p.slice(r.length + 1) : null;
}

export const joinRel = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name);

// The open project as this extension sees it: its folders on disk, its photos,
// and the stack a result joins.

import { filePath, joinRel } from "./names";
import { readPref } from "./prefs";
import type { CatalogPhoto, SafelightAPI } from "./safelight";
import type { Where } from "./sent";

export interface OpenProject {
  root: FileSystemDirectoryHandle;
  /** Its path on disk, or a photo server's name. */
  path: string;
}

/** The project open now, once its folder has been read through; null before. */
export function openProject(api: SafelightAPI): OpenProject | null {
  const { root, tree, opening, importTotal } = api.stores.useProjectStore.getState();
  if (!root || !tree || opening || importTotal > 0) return null;
  return { root, path: api.project.pathOf(root) ?? root.name };
}

export const photos = (api: SafelightAPI): CatalogPhoto[] => api.stores.useCatalogStore.getState().photos;

/** The photo of the file at `relPath`, not one of its virtual copies. */
export function photoAt(api: SafelightAPI, relPath: string): CatalogPhoto | undefined {
  const wanted = relPath.toLowerCase();
  return photos(api).find((p) => !p.copyOf && p.relPath.toLowerCase() === wanted);
}

/** The folder a file was sent into, or null while it can't be reached. */
export async function folderOf(api: SafelightAPI, project: OpenProject, where: Where): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (where.kind === "kept") {
      const kept = await api.project.openKeptDirectory(where.token);
      return "folder" in kept ? kept.folder : null;
    }
    let dir = project.root;
    for (const segment of where.folder.split("/").filter(Boolean)) dir = await dir.getDirectoryHandle(segment);
    return dir;
  } catch {
    return null;
  }
}

export function pathIn(api: SafelightAPI, dir: FileSystemDirectoryHandle, name: string): string {
  return filePath(api.project.pathOf(dir) ?? "", name);
}

export const relPathOf = (where: Where, name: string): string | null =>
  where.kind === "project" ? joinRel(where.folder, name) : null;

/** Stack the result with its original and whatever the original is stacked
 *  with already. False when the original has left the Library. */
export async function stackWith(api: SafelightAPI, originalId: string, resultId: string): Promise<boolean> {
  if (!photos(api).some((p) => p.id === originalId)) return false;
  const stack = api.catalog.stackOf(originalId);
  if (stack?.ids.includes(resultId)) return true;
  const cover = readPref(api.settings, "cover") === "result" ? resultId : (stack?.cover ?? originalId);
  await api.catalog.setStack([...(stack?.ids ?? [originalId]), resultId], { cover });
  return true;
}

// Several Safelight windows run this extension at once, on one list of files.
// Whoever writes a file and its record, or brings one back, does it alone.

const name = (project: string) => `external-editor:${project}`;

/** Runs `work` once no other window is at it. */
export async function alone<T>(project: string, work: () => Promise<T>): Promise<T> {
  return navigator.locks.request(name(project), work);
}

/** Runs `work` unless another window, or an earlier call, is at it. */
export async function ifAlone(project: string, work: () => Promise<void>): Promise<void> {
  await navigator.locks.request(name(project), { ifAvailable: true }, async (lock) => {
    if (lock) await work();
  });
}

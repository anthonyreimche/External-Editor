// The Library's right-click items, one for each way an app is sent photos, kept
// in step with the list in Preferences.

import { readPref, type Editor } from "./prefs";
import type { SafelightAPI } from "./safelight";
import { EXTENSION_ID, type SendAs, type Sender } from "./send";
import { photos } from "./library";

const ORDER = 20;
const NO_APPS = `${EXTENSION_ID}.add`;

/** Core's own way of saying how many photos an item acts on. */
const countOf = (ids: readonly string[]) => (ids.length > 1 ? ` (${ids.length})` : "");

export function menuItems(api: SafelightAPI, sender: Sender): { update(): void } {
  const t = api.i18n.t;
  let shown: string[] = [];

  function register(id: string, order: number, label: (ids: string[]) => string, onClick: (ids: string[]) => void): string {
    api.registerGridMenuItem({
      id,
      order,
      label,
      enabled: (ids) => photos(api).some((p) => ids.includes(p.id) && !p.missing),
      onClick,
    });
    return id;
  }

  const send = (editor: Editor, as: SendAs, order: number, text: string) =>
    register(
      `${EXTENSION_ID}.${editor.id}.${as}`,
      order,
      (ids) => t(text, { app: editor.name }) + countOf(ids),
      (ids) => void sender.send(editor, ids, as),
    );

  return {
    update() {
      const editors = readPref(api.settings, "editors");
      const now = editors.flatMap((editor, i) => {
        const order = ORDER + i / 100;
        if (editor.send !== "both") return [send(editor, editor.send, order, "Edit in {app}")];
        return [send(editor, "edited", order, "Edit in {app}"), send(editor, "original", order + 0.005, "Edit original in {app}")];
      });
      if (editors.length === 0) {
        now.push(register(NO_APPS, ORDER, () => t("Edit in another app…"), () => api.preferences.open(EXTENSION_ID)));
      }
      for (const id of shown) if (!now.includes(id)) api.unregisterGridMenuItem(id);
      shown = now;
    },
  };
}

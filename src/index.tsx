// External Editor, a Safelight extension (GPL-3.0-or-later).
//
// The entry point: Safelight imports dist/index.js and calls activate() once
// with the API, scoped to this extension. Photos go out from the Library's
// right-click menu (send.ts) and are watched until they are saved (watch.ts).

import { menuItems } from "./menu";
import { Preferences } from "./Preferences";
import { readPref } from "./prefs";
import { initRuntime } from "./rt";
import type { SafelightAPI } from "./safelight";
import { createSender, EXTENSION_ID } from "./send";
import { sentFiles } from "./sent";
import { watchFiles } from "./watch";

let stops: (() => void)[] = [];

export function activate(host: SafelightAPI): void {
  initRuntime(host);
  const sent = sentFiles(host.settings);
  const sender = createSender(host, sent);
  const watcher = watchFiles(host, sent);
  const menu = menuItems(host, sender);
  menu.update();

  host.registerSettings({
    fields: [],
    component: Preferences,
    keywords: ["external editor", "apps", "TIFF", "colour space", "subfolder", "suffix", "stack"],
  });
  host.registerKeybinding({
    id: `${EXTENSION_ID}.send`,
    label: "Edit in the first app on the list",
    category: "General",
    defaultCombo: "",
    handler: () => {
      const editor = readPref(host.settings, "editors")[0];
      if (!editor) return host.preferences.open(EXTENSION_ID);
      void sender.send(editor, host.catalog.targetIds(), editor.send === "original" ? "original" : "edited");
    },
  });

  stops = [
    host.settings.onChange((key) => {
      if (key === "editors") menu.update();
    }),
    () => watcher.stop(),
    () => sender.stop(),
  ];
}

export function deactivate(): void {
  for (const stop of stops) stop();
  stops = [];
}

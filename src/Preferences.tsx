// The extension's section in Preferences: the apps photos can be sent to, the
// file they are sent as, and what happens when it comes back.

import { React, api } from "./rt";
import { DEFAULTS, editorName, readPref, writePref, type Cover, type Editor, type Place, type Prefs, type SendMode } from "./prefs";
import type { ColorSpaceId } from "./safelight";
import { pickFallbackFolder } from "./send";

/** Names of colour spaces, the same in every language. */
const SPACES: readonly { value: ColorSpaceId; label: string }[] = [
  { value: "srgb", label: "sRGB" },
  { value: "display-p3", label: "Display P3" },
  { value: "adobe-rgb", label: "Adobe RGB" },
  { value: "prophoto-rgb", label: "ProPhoto RGB" },
];

function usePref<K extends keyof Prefs>(key: K): [Prefs[K], (value: Prefs[K]) => void] {
  const [value, setValue] = React.useState(() => readPref(api.settings, key));
  React.useEffect(() => api.settings.onChange((changed) => changed === key && setValue(readPref(api.settings, key))), [key]);
  return [
    value,
    (next) => {
      setValue(next);
      writePref(api.settings, key, next);
    },
  ];
}

function Editors() {
  const ui = api.ui;
  const t = api.i18n.useT();
  const [editors, setEditors] = usePref("editors");
  const change = (id: string, to: Partial<Editor>) => setEditors(editors.map((e) => (e.id === id ? { ...e, ...to } : e)));

  const add = async () => {
    const program = await api.programs.pick({ title: t("Choose an app"), toOpen: true });
    if (!program) return;
    const editor: Editor = { id: crypto.randomUUID(), name: editorName(program.name), token: program.token, path: program.path, send: "edited" };
    setEditors([...readPref(api.settings, "editors"), editor]);
  };
  const remove = async (editor: Editor) => {
    const left = editors.filter((e) => e.id !== editor.id);
    setEditors(left);
    if (!left.some((e) => e.token === editor.token)) await api.programs.forget(editor.token);
  };

  const modes: { value: SendMode; label: string }[] = [
    { value: "edited", label: t("With edits") },
    { value: "original", label: t("Without edits") },
    { value: "both", label: t("Offer both") },
  ];
  return (
    <ui.Section title={t("Apps")}>
      <ui.Stack gap={8}>
        {editors.map((editor) => (
          <ui.Stack key={editor.id} gap={2}>
            <ui.Row gap={6}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <ui.TextInput
                  value={editor.name}
                  aria-label={t("Name in the menu")}
                  title={t("Name in the menu")}
                  onChange={(name) => change(editor.id, { name })}
                />
              </div>
              <div style={{ flex: "0 0 auto" }}>
                <ui.Select
                  value={editor.send}
                  options={modes}
                  ariaLabel={t("What {app} is sent", { app: editor.name })}
                  title={t("Send the photo with your edits, as it was before them, or offer both in the menu.")}
                  onChange={(send) => change(editor.id, { send: modes.find((m) => m.value === send)?.value ?? "edited" })}
                />
              </div>
              <ui.Button size="sm" variant="ghost" aria-label={t("Remove {app}", { app: editor.name })} onClick={() => void remove(editor)}>
                {t("Remove")}
              </ui.Button>
            </ui.Row>
            <div style={{ wordBreak: "break-all" }}>
              <ui.Text tone="muted" selectable>
                {editor.path}
              </ui.Text>
            </div>
          </ui.Stack>
        ))}
        <ui.Row gap={6}>
          <ui.Button size="sm" title={t("Then right-click photos in the Library and choose the app.")} onClick={() => void add()}>
            {t("Add an app…")}
          </ui.Button>
        </ui.Row>
      </ui.Stack>
    </ui.Section>
  );
}

function FileSection() {
  const ui = api.ui;
  const t = api.i18n.useT();
  const [space, setSpace] = usePref("colorSpace");
  const [place, setPlace] = usePref("place");
  const [subfolder, setSubfolder] = usePref("subfolder");
  const [suffix, setSuffix] = usePref("suffix");
  const places: { value: Place; label: string }[] = [
    { value: "beside", label: t("Beside the photo") },
    { value: "subfolder", label: t("In a subfolder") },
  ];
  return (
    <ui.Section title={t("File")}>
      <ui.Stack gap={8}>
        <ui.Field label={t("Colour space")} title={t("The file is a 16-bit TIFF. sRGB comes back looking the same everywhere. A wider space keeps more colour, but Safelight only reads it correctly with the Input Colour Profiles extension.")}>
          <ui.Select
            value={space}
            options={[...SPACES]}
            ariaLabel={t("Colour space")}
            onChange={(v) => setSpace(SPACES.find((s) => s.value === v)?.value ?? DEFAULTS.colorSpace)}
          />
        </ui.Field>
        <ui.Field label={t("Save it")}>
          <ui.Select value={place} options={places} ariaLabel={t("Save it")} onChange={(v) => setPlace(v === "subfolder" ? "subfolder" : "beside")} />
        </ui.Field>
        {place === "subfolder" && (
          <ui.Field label={t("Subfolder")}>
            <ui.TextInput value={subfolder} placeholder={DEFAULTS.subfolder} aria-label={t("Subfolder")} onChange={setSubfolder} />
          </ui.Field>
        )}
        <ui.Field label={t("Added to the name")} title={t("IMG_1.NEF goes out as IMG_1{suffix}.tif.", { suffix: suffix || DEFAULTS.suffix })}>
          <ui.TextInput value={suffix} placeholder={DEFAULTS.suffix} aria-label={t("Added to the name")} onChange={setSuffix} />
        </ui.Field>
        <FallbackFolder />
      </ui.Stack>
    </ui.Section>
  );
}

function FallbackFolder() {
  const ui = api.ui;
  const t = api.i18n.useT();
  const [folder, setFolder] = usePref("fallbackFolder");
  const forget = async () => {
    if (!folder) return;
    setFolder(null);
    await api.project.forgetKeptDirectory(folder.token);
  };
  return (
    <ui.Field
      label={t("Folder for read-only photos")}
      title={t("Where the file goes when the photo's own folder can't be written to, such as a memory card or a photo server.")}
    >
      <ui.Row gap={6} wrap>
        <div style={{ flex: 1, minWidth: 0, wordBreak: "break-all" }}>
          <ui.Text tone="muted" selectable>
            {folder ? folder.path : t("Ask when it's needed")}
          </ui.Text>
        </div>
        <ui.Button size="sm" onClick={() => void pickFallbackFolder(api)}>
          {folder ? t("Change…") : t("Choose folder…")}
        </ui.Button>
        {folder && (
          <ui.Button size="sm" variant="ghost" onClick={() => void forget()}>
            {t("Forget")}
          </ui.Button>
        )}
      </ui.Row>
    </ui.Field>
  );
}

function BackSection() {
  const ui = api.ui;
  const t = api.i18n.useT();
  const [stack, setStack] = usePref("stack");
  const [cover, setCover] = usePref("cover");
  const covers: { value: Cover; label: string }[] = [
    { value: "result", label: t("The edited file") },
    { value: "original", label: t("The original") },
  ];
  return (
    <ui.Section title={t("Back in the Library")}>
      <ui.Stack gap={8}>
        <ui.Toggle checked={stack} label={t("Stack it with the original")} onChange={setStack} />
        {stack && (
          <ui.Field label={t("On top of the stack")}>
            <ui.Select value={cover} options={covers} ariaLabel={t("On top of the stack")} onChange={(v) => setCover(v === "original" ? "original" : "result")} />
          </ui.Field>
        )}
      </ui.Stack>
    </ui.Section>
  );
}

export function Preferences() {
  return (
    <api.ui.Stack gap={12}>
      <Editors />
      <FileSection />
      <BackSection />
    </api.ui.Stack>
  );
}

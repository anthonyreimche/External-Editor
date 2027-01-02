# External Editor for Safelight

Edit a photo in another app, such as a retouching program, and get the result back. Safelight sends the photo as a 16-bit TIFF; when you save it in the other app, it appears in the Library, stacked with the original.

## Use it

1. In **Preferences ▸ Extensions ▸ External Editor**, choose **Add an app…** and pick the program. Safelight asks whether the extension may run it, and never starts one you haven't added.
2. In the Library, right-click a photo, or a selection, and choose **Edit in** and the app's name.
3. Edit the photo there and save it. A few seconds later it is in the Library.

Each app can be sent the photo **with edits**, **without edits** (as it opens before you change anything), or the menu can **offer both**. Give the first app on the list a shortcut in **Preferences ▸ Shortcuts**.

## How it works

- The file goes beside the photo as `IMG_1-Edit.tif`, or into a subfolder. An existing file is never replaced: the next one is `IMG_1-Edit-2.tif`.
- The file is 16 bits a channel and carries its colour profile. Safelight reads what you save at the bit depth it was saved in and through the profile inside it, so save the profile with the file. A file without one is read as sRGB.
- Save as often as you like: each save is read again, and the photo keeps the rating, keywords and Safelight edits you gave it.
- A file saved under another name in the same folder comes back too, when its name starts with the name it was sent as, or when its metadata still names the same shot. It has to be a type Safelight opens, such as TIFF, JPEG or PNG.
- Safelight can be closed while you edit. What you saved is stacked with its original the next time you open the folder.
- A virtual copy is sent under its own name and stacked with the copy.
- A RAW Safelight can't open yet is sent from the camera's preview, and a notice says so. A photo that can't be read now, such as when memory runs out, isn't sent, and the notice says why.
- When the photo's folder can't be written to, such as a memory card or a photo server, you choose another folder once. Files there aren't in the Library, and a notice shows you where they are.
- A file you send and never save stays in the folder; delete it if you don't want it. Files are followed for 30 days after they were sent or last saved.

## Preferences

- **Colour space**: sRGB, Display P3, Adobe RGB or ProPhoto RGB. A photo comes back with the same colours from any of them. Safelight sends colours within sRGB whichever you pick, so a wider space is for the stronger colours you make in the other app, and that app has to use the profile. sRGB looks right in any app.
- **Save it** beside the photo or in a subfolder, and what is **added to the name**.
- **Folder for read-only photos**.
- **Stack it with the original**, and which of the two is on top.

![The extension's preferences: the apps, the colour space, where the file is saved and what is added to its name, and how it is stacked.](media/panel.webp)

## Adding an app

- On Windows, pick the program's `.exe`. An app from the Microsoft Store is in `%LOCALAPPDATA%\Microsoft\WindowsApps`.
- On macOS, pick it in Applications. On Linux, pick the program file.
- If an update moves the app, remove it from the list and add it again.

## Languages

English, French, German, Simplified Chinese and Traditional Chinese, following Safelight's language. The translations are in `locales/`, keyed by the English text.

## Install and develop

```bash
npm install
npm run check    # typecheck, build, then test
```

Needs the Safelight 3.3.1 desktop app (`api.programs.open`, `api.library.importInPlace`). Install **Developer Tools** from the Extensions store to load it from this folder; Safelight reads `dist/index.js`.

GPL-3.0-or-later.

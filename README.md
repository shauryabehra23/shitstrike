# SheetStreak Desktop

Local-first Electron desktop app for tracking DSA and SQL problem sheets (Striver's SDE Sheet, Blind 75, SQL 50, and custom imported sheets), with an in-app problem preview, JSON backup export/import, and a Chrome/Brave clipper extension.

## Index

- [Features](#features)
- [How It Works (Workflow)](#how-it-works-workflow)
- [Chrome / Brave Extension (SheetStreak Clipper)](#chrome--brave-extension-sheetstreak-clipper)
- [Download and Install (Windows)](#download-and-install-windows)
- [Run from Source](#run-from-source)
- [Gemini API Key (Optional)](#gemini-api-key-optional)
- [Build the Installer](#build-the-installer)
- [Commands](#commands)
- [Configuration](#configuration)
- [Reference Docs](#reference-docs)

## Features

- **Local-first storage**: Saves sheets, progress, stars, notes, custom topics, and linked coding profiles in the app data folder (`app.getPath('userData')`). No login is needed.
- **In-app browser preview**: Clicking a problem link opens a centered window inside the app. You can close it, press `Esc`, or open the page in your normal browser.
- **Chrome / Brave clipper extension**: Capture a problem's title, topic, difficulty, and link from any coding site (LeetCode, GeeksforGeeks, Codeforces, TakeUForward, HackerRank, etc.) and send it straight into a sheet.
- **JSON export and import**: Export or restore a full `.json` backup from the dashboard sidebar.
- **Link extraction and optional Gemini AI**: Paste HTML, Markdown, or plain links. Links are extracted without Gemini. You can add your own Gemini API key to match TakeUForward links to LeetCode and GFG problems.

## How It Works (Workflow)

SheetStreak splits responsibilities between two runtimes inside Electron:

- **Electron Main Process (`electron/main.js`)**: Runs in Node.js, manages windows, reads/writes `sheetstreak-data.json` via `electron/store.js`, and runs a loopback-only HTTP bridge (`electron/bridgeServer.js` on `127.0.0.1:47832`).
- **React Renderer (`src/`)**: Runs in Chromium, renders the UI, and communicates with the Main Process through `electron/preload.cjs` (`window.sheetStreakApi`).

### Extension-to-App Flow

```text
[Browser Tab (Any Coding Site)]
       |
       |  1. chrome-extension/extractor.js reads title, topic, difficulty, URL
       |     (for LeetCode URLs, popup.js also enriches via LeetCode GraphQL)
       v
[chrome-extension/popup.js]
       |
       |  2. GET  http://127.0.0.1:47832/api/sheets   (load sheets & topic suggestions)
       |  3. POST http://127.0.0.1:47832/api/problems (send problem to selected/new sheet)
       v
[electron/bridgeServer.js]
       |
       |  4. Normalizes problem & saves via store.bulkAssign() -> sheetstreak-data.json
       |  5. Pushes IPC event "sheets:updated" via mainWindow.webContents.send(...)
       v
[electron/preload.cjs -> src/components/tracker-provider.tsx]
       |
       |  6. React subscription (onSheetsUpdated) calls hydrateFromBackendSheets()
       v
[SheetStreak UI updates live]
```

## Chrome / Brave Extension (SheetStreak Clipper)

1. Start SheetStreak Desktop (`npm run dev` or the installed app) so the local bridge is listening on `127.0.0.1:47832`.
2. Open `chrome://extensions` in Chrome or `brave://extensions` in Brave.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `chrome-extension` folder in this repository.
5. Open any coding question page, click **SheetStreak Clipper** in your toolbar, adjust the pre-filled **Title**, **Topic**, **Difficulty**, **Link**, or **Target Sheet** (or create a new sheet), and click **Add to SheetStreak**.

## Download and Install (Windows)

1. Download the installer file from the releases page: `SheetStreak-1.0.0 Setup.exe`.
2. Run the file. Windows may show a warning because the app is not signed. Click **More info**, then **Run anyway**.
3. The app installs and opens. Later updates install themselves from the same source.

To use the portable version instead, download `SheetStreak-win32-x64-1.0.0.zip`, unzip it, and run `sheetstreak.exe`.

The installer and zip are built to `out/make/squirrel.windows/x64/` and `out/make/zip/win32/x64/`.

## Run from Source

You need Node.js 20 or newer and npm.

1. Open a terminal in the project folder.
2. Install dependencies:

```bash
npm install
```

3. Start the app in development mode (Vite dev server and Electron):

```bash
npm run dev
```

Or build the page first, then start Electron:

```bash
npm start
```

## Gemini API Key (Optional)

The app works without a key. Without a key, it uses plain LeetCode and GFG search.

To use Gemini in development:

1. Copy `.env.example` to `.env`.
2. Put your key after `=`:

```
GEMINI_API_KEY=your_key_here
```

The app reads `.env` from the project root when it starts. Do not commit `.env`.

You can also paste the key in the app's Gemini key dialog. For an installed build, use that dialog.

## Build the Installer

Package the app or build an installer with Electron Forge:

```bash
npm run package
npm run make
```

The output goes to `out/make/`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Run the app with live reload |
| `npm start` | Build the page and run the app |
| `npm run build` | Build the page only |
| `npm run package` | Make the app folder |
| `npm run make` | Make the installer and zip |
| `npm run typecheck` | Run the TypeScript check |
| `npm test` | Run the tests |

## Configuration

App name, data file name, export prefix, and window defaults are in `app.config.js`. You can rename the project folder safely. No path hardcodes the folder name.

## Reference Docs

- `chrome-extension/ARCHITECTURE_GUIDE.md` — Beginner-friendly explanation of Electron processes, `BrowserWindow`, `webContents`, IPC, `preload.cjs`, and React subscriptions.
- `chrome-extension/DATA_CONTRACT.md` — Problem schema, `store.bulkAssign` payload, and HTTP bridge endpoint specs.
- `chrome-extension/README.md` — Bridge architecture comparison and setup notes.

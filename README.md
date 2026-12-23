# SheetStreak Desktop

Local-first Electron desktop app for tracking DSA and SQL problem sheets (Striver's SDE Sheet, Blind 75, SQL 50, and custom imported sheets), with an in-app problem preview and JSON backup export/import.

## Features

- **Local-first storage**: Saves sheets, progress, stars, notes, custom topics, and linked coding profiles in the app data folder (`app.getPath('userData')`). No login is needed.
- **In-app browser preview**: Clicking a problem link opens a centered window inside the app. You can close it, press `Esc`, or open the page in your normal browser.
- **JSON export and import**: Export or restore a full `.json` backup from the dashboard sidebar.
- **Link extraction and optional Gemini AI**: Paste HTML, Markdown, or plain links. Links are extracted without Gemini. You can add your own Gemini API key to match TakeUForward links to LeetCode and GFG problems.

## Download and install (Windows)

1. Download the installer file from the releases page: `SheetStreak-1.0.0 Setup.exe`.
2. Run the file. Windows may show a warning because the app is not signed. Click **More info**, then **Run anyway**.
3. The app installs and opens. Later updates install themselves from the same source.

To use the portable version instead, download `SheetStreak-win32-x64-1.0.0.zip`, unzip it, and run `sheetstreak.exe`.

The installer and zip are built to `out/make/squirrel.windows/x64/` and `out/make/zip/win32/x64/`.

## Run from source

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

## Gemini API key (optional)

The app works without a key. Without a key, it uses plain LeetCode and GFG search.

To use Gemini in development:

1. Copy `.env.example` to `.env`.
2. Put your key after `=`:

```
GEMINI_API_KEY=your_key_here
```

The app reads `.env` from the project root when it starts. Do not commit `.env`.

You can also paste the key in the app's Gemini key dialog. For an installed build, use that dialog.

## Build the installer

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

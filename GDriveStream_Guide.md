# GDriveStream — Developer Guide

> A local-first music player that stores files in Google Drive and streams them across devices.  
> Built with vanilla HTML, CSS, and ES Modules (no bundler needed).

---

## Table of Contents
1. [Project Structure](#1-project-structure)
2. [JavaScript Module Map](#2-javascript-module-map)
3. [CSS Module Map](#3-css-module-map)
4. [Architecture — How It All Connects](#4-architecture--how-it-all-connects)
5. [Feature List & How-To](#5-feature-list--how-to)
6. [Data Flow Cheat Sheet](#6-data-flow-cheat-sheet)

---

## 1. Project Structure

```
test 2 drive/
├── index.html          ← Single HTML shell — all views live here as hidden divs
├── manifest.json       ← PWA manifest (install as app)
├── sw.js               ← Service Worker (offline caching)
│
├── css/
│   ├── tokens.css      ← CSS variables, fonts, resets, body
│   ├── layout.css      ← App grid, main content, views, drag-drop, responsive
│   ├── components.css  ← Buttons, modals, settings, log box, toasts, context menu
│   ├── queue.css       ← Queue drawer and queue item styles
│   ├── mobile.css      ← Mobile tab bar, more-menu overlay, edit mode
│   ├── sidebar.css     ← Desktop sidebar navigation
│   ├── player.css      ← Bottom player bar + full-screen now-playing
│   └── library.css     ← Song rows, album/artist cards, detail headers
│
└── js/
    ├── app.js              ← Bootstrap + top-level UI wiring (entry point)
    ├── router.js           ← Hash routing + mobile tab builder
    ├── ui/                 ← Split UI components for maintainability
    │   ├── player-bar.js   ← Desktop & mobile bottom player UI logic
    │   ├── queue.js        ← Queue drawer UI rendering and reordering
    │   └── modals.js       ← Context menus, Edit Metadata, Playlist dialogs
    ├── settings.js         ← Settings view, log box, theme/brightness
    ├── mobile-nav.js       ← Bottom nav pin/reorder editor
    ├── views-home.js       ← Home "Recently Added" grid
    ├── views-library.js    ← Library list, Search, Song-Select modal
    ├── views-collections.js← Albums, Artists, Playlists + detail drill-downs
    ├── library.js          ← Re-export barrel (keeps old import paths working)
    ├── player.js           ← Core audio engine, headless playback state
    ├── auth.js             ← Google Sign-In (GIS), token management
    ├── db.js               ← IndexedDB — songs, playlists, cache checks
    ├── import.js           ← Scans Google Drive, extracts metadata, saves to DB
    ├── upload.js           ← Uploads audio files + playlist JSON to Drive
    ├── sync.js             ← Push/pull liked songs & playlists via Drive JSON
    ├── config.js           ← URL params (?library=, ?playlist=), folder IDs
    ├── lyrics.js           ← Fetches & displays synced/plain lyrics (LRCLIB, OVH)
    ├── tint.js             ← Extracts accent colour from album art (dynamic theme)
    ├── folder.js           ← Drive folder creation helper
    └── utils.js            ← Pure helpers: $(), emit(), on(), esc(), showToast(), log()
```

---

## 2. JavaScript Module Map

### `app.js` — Bootstrap & UI Wiring
The **entry point**. Runs `boot()` on load.  
Responsibilities:
- Wires every button, input, and modal in `index.html` to the correct handler
- Registers all `on('ds:...')` event listeners that update the UI
- Exposes global helpers (`window.__showDetails`, `window.__addToQueue`, `window.__showMenu`, `window.__toggleLikeId`) used inside dynamically-generated HTML
- Handles URL routing for shared library/playlist links
- Does NOT render any view itself — delegates everything to the view modules

---

### `router.js` — SPA Navigation
- `navigate(hash)` — switches the active view, calls the right render function
- `updateMobileTabs()` — rebuilds the bottom tab bar from `localStorage` pinned prefs
- `TABS_CONFIG` — the master list of all navigable pages with icons
- Listens to `hashchange` automatically

---

### `settings.js` — Settings View
- `renderSettings()` — updates auth status, storage info, button states
- `renderLogBox()` — reads internal log entries and renders them
- `applyBrightness()` — applies dark/light/auto theme to `<html data-theme>`
- `wireThemeControls(getCurrentSong)` — attaches change listeners to the theme selectors in Settings

---

### `mobile-nav.js` — Bottom Nav Editor
- `initMobileNavEditor()` — wires the "Edit Nav" button inside the More menu
- Lets the user check/uncheck and reorder the 4 pinned bottom tabs
- Saves preference to `localStorage` key `ds_mobile_pinned`

---

### `views-home.js` — Home View
- `renderHome()` — fetches all songs from DB, sorts by `addedAt` descending, renders the "Recently Added" card grid
- Shows a "Show All / Show Less" toggle when library has > 10 songs

---

### `views-library.js` — Library, Search, Song-Select
- `renderLibrary(folderIdFilter?)` — full alphabetical song list with album art, duration, like/queue/menu buttons. Pass a `folderId` string to show only a shared library's songs.
- `renderSearch(query)` — filters songs by title/artist/album, renders matching rows
- `renderSongSelectList(query?)` — powers the "Add More Songs to Playlist" modal

---

### `views-collections.js` — Albums, Artists, Playlists
- `renderAlbums()` — groups songs by album (strips edition/remaster suffixes), shows card grid
- `renderArtists()` — groups songs by artist, shows circular card grid
- `renderPlaylists()` — shows "Liked Songs" + all custom playlists as cards
- `renderSharedLibrariesSidebar()` — populates the sidebar's "Shared Libraries" section
- Internal: `showAlbumSongs(album)`, `showPlaylistSongs(playlist)`, `showArtistSongs(artist)` — drill-down detail views with Wikipedia bio, play-all, share, delete, add-more

---

### `library.js` — Re-export Barrel
Only 7 lines. Re-exports everything from the three `views-*.js` files so that any existing code `import { renderHome } from './library.js'` still works without changes.

---

### `player.js` — Audio Engine
Core playback module. Manages:
- The `<audio>` element
- Downloads files into memory (`Blob`) before playback to bypass Google Drive's strict CORS streaming blocks, saving the file to IndexedDB for offline play.
- Emits: `ds:song-changed`, `ds:play-state`, `ds:time-update`, `ds:transport-changed`, `ds:queue-changed`
- Key exports: `init`, `playSong`, `togglePlay`, `playNext`, `playPrev`, `seek`, `setVolume`, `addToQueue`, `removeFromQueue`, `clearQueue`, `toggleShuffle`, `toggleRepeat`, `toggleLike`, `getSongsList`, `getCurrentSong`, `getCurrentIdx`, `getQueue`, `getIsPlaying`, `getVolume`, `restoreState`

---

### `ui/` Folder — Isolated UI Components
- **`ui/player-bar.js`**: Wires up the physical play/pause buttons, progress bar, volume slider, and full-screen Now Playing drawer. Listens to events from `player.js`.
- **`ui/queue.js`**: Handles the queue overlay drawer, drag-to-reorder functionality, and deleting items from the queue.
- **`ui/modals.js`**: Manages the right-click Context Menu, the "Edit Metadata" modal (including live cover-art preview/upload), and generic "Create Playlist" inputs.

---

### `auth.js` — Google Sign-In
- `initGIS()` — initialises the Google Identity Services library
- `handleSignIn()` / `handleSignOut()` — triggers OAuth flow / clears token
- `isSignedIn()` — returns current auth state
- `onCountdownTick(fn)` — calls `fn` every second with remaining token milliseconds
- Emits: `ds:auth-changed`

---

### `db.js` — IndexedDB Storage
All persistent data lives here (survives page reloads, works offline):
- Songs store — `idbGetAllSongs`, `idbPutSong`
- Playlists store — `idbGetAllPlaylists`, `idbPutPlaylist`, `idbDeletePlaylist`
- Audio cache check — `isAudioCached(fileId)` — returns `true` if the audio file is in the browser Cache API
- `getStorageEstimate()` — returns `{ usedMB, quotaGB }`
- `requestPersistence()` — asks browser not to evict cached data

---

### `import.js` — Drive Scanner & Metadata Engine
- `scanAndImport()` — lists all audio files in the user's Drive app folder, reads ID3 tags (via `jsmediatags`), saves new songs to IndexedDB. Now deduplicates folder arrays and ignores pointer events.
- `fetchFuzzyMetadata()` — hits the iTunes API for cover art/track info, and falls back to MusicBrainz API for indie/messy filenames.
- `refreshMetadata()` — re-scans songs that have missing metadata, overriding it with fuzzy online matches if forced.
- `importSharedPlaylist(fileId)` — downloads a playlist JSON from Drive and saves it locally
- Emits: `ds:import-start`, `ds:import-progress`, `ds:import-done`, `ds:import-error`

---

### `folder.js` — Drive Directory Management
- `ensurePersonalFolder()` — Queries Google Drive to find an existing `DriveStream Music` folder (or reads the custom Folder ID) before indiscriminately creating a new one. Fixes the "No folders configured" startup bug.

---

### `upload.js` — Drive Uploader
- `uploadFiles(fileList)` — uploads audio files to the Drive app folder
- `uploadPlaylistFile(playlist)` — serialises a playlist to JSON and uploads it for sharing
- Emits: `ds:upload-start`, `ds:upload-progress`, `ds:upload-done`

---

### `sync.js` — Cloud Sync
Keeps liked songs and playlists in sync across devices via a JSON file on Drive:
- `pullSync()` — downloads the sync JSON from Drive, merges with local DB
- `schedulePushSync()` — debounced push of local state back to Drive (runs ~5s after last change)

---

### `config.js` — URL & Folder Config
- `initURLRouting()` — reads `?library=` or `?playlist=` from the URL, saves the shared folder/file ID, returns `{ type, id }` so `app.js` can trigger the right import
- `getPersonalFolderId()` — returns the user's own Drive folder ID (used to build the shareable library link)
- `getSharedFolders()` — returns array of `{ id, name }` for all pinned shared libraries

---

### `lyrics.js` — Lyrics Engine
- `initLyrics()` — wires up both the mobile (Now Playing screen) and desktop (Lyrics drawer) lyric panels
- Fetches synced `.lrc` lyrics from **LRCLIB** (default) or plain lyrics from **OVH**
- Auto-scrolls and highlights the active lyric line based on playback time
- Settings: source (Auto / LRCLIB / OVH), offset adjustment (±0.5s steps), auto-sync on/off

---

### `tint.js` — Dynamic Theme
- `applyTint(imageUrl?)` — samples the dominant colour from album art (using a canvas), sets `--tint-h`, `--tint-s`, `--tint-accent`, `--tint-glow` CSS variables on `:root`
- Skipped when Theme Mode is set to "Default Green" or "Custom Color" in Settings

---

### `utils.js` — Shared Helpers
Pure utilities, no side effects:

| Export | What it does |
|---|---|
| `$(id)` | `document.getElementById(id)` shorthand |
| `esc(str)` | HTML-escapes a string (XSS safe) |
| `formatTime(sec)` | Converts seconds → `m:ss` |
| `parseFilename(name, knownArtists)` | Strips junk (like "03 -" or "[1080p]") and uses cross-library matching to extract `{ artist, title }` |
| `emit(name, detail)` | Fires a `CustomEvent` on `document` |
| `on(name, fn)` | Listens for a `CustomEvent` on `document` |
| `log(msg, type)` | Logs to console + internal ring buffer + emits `ds:log` |
| `getLogLines()` | Returns the internal log buffer array |
| `clearLogLines()` | Empties the log buffer |
| `showToast(msg)` | Shows a temporary popup notification at the bottom |
| `fetchWikipediaSummary(query)` | Fetches a short Wikipedia extract for an artist/album |

---

## 3. CSS Module Map

| File | Contains |
|---|---|
| `tokens.css` | All CSS variables (`--bg-deep`, `--accent`, `--neo-btn`…), font imports, `body` base styles, scrollbar styles |
| `layout.css` | `#app` grid, `#main-content`, `.view` show/hide + fade animation, drag-and-drop overlay, mobile responsive breakpoint |
| `components.css` | `.btn` variants, `.modal`, `.progress-bar`, `.settings-*`, `.log-box`, `.context-menu`, `.toast` |
| `queue.css` | `.queue-drawer`, `.queue-item`, `.qi-art`, `.qi-remove`, `.sr-queue-btn`, `.sr-menu-btn` |
| `mobile.css` | `#mobile-tabs`, `.tab-item`, `.mobile-menu-overlay`, `.mm-item`, edit mode drag-to-reorder UI |
| `sidebar.css` | `#sidebar`, `.sidebar-nav`, `.nav-item`, `.sidebar-footer`, `.sidebar-logo` |
| `player.css` | `#player-bar`, `.player-left/center/right`, `.transport-btn`, `.play-btn`, `.seek-bar`, `#now-playing-full`, `.np-*`, `.lyrics-container`, `.lyric-line` |
| `library.css` | `.song-row`, `.sr-*`, `.album-card`, `.ac-*`, `.album-detail-header`, `.adh-*`, `.back-btn`, `.btn-am-play` |

---

## 4. Architecture — How It All Connects

```
index.html  (app shell + all view divs)
     │
     └── js/app.js  (ES module entry, runs boot())
              │
              ├── router.js        navigate() on hash change
              ├── settings.js      renderSettings() on view load
              ├── mobile-nav.js    bottom tab drag editor
              │
              ├── views-home.js    Home grid
              ├── views-library.js Library list, Search
              ├── views-collections.js  Albums, Artists, Playlists
              │
              ├── player.js        ──emits──► ds:song-changed
              │                              ds:play-state
              │                              ds:time-update
              │                              ds:transport-changed
              │                              ds:queue-changed
              │
              ├── auth.js          ──emits──► ds:auth-changed
              ├── import.js        ──emits──► ds:import-start/progress/done/error
              ├── upload.js        ──emits──► ds:upload-start/progress/done
              │
              ├── db.js            IndexedDB (songs, playlists)
              ├── sync.js          Drive JSON sync
              ├── lyrics.js        Lyrics panels
              └── tint.js          Dynamic colour theme
```

**The Event Bus:**  
All cross-module communication uses `emit(name, detail)` / `on(name, fn)` from `utils.js`.  
These are `CustomEvent` fired on `document` — no shared state, no circular imports.

---

## 5. Feature List & How-To

### 🔐 Sign In with Google
**What it does:** Authenticates you so the app can read/write your Google Drive.  
**How to use:**
1. Go to **Settings** (gear icon in sidebar / Settings tab on mobile)
2. Click **Sign in with Google**
3. Complete the Google OAuth popup
4. The token auto-refreshes — the countdown timer shows time remaining

---

### 📂 Upload Music
**What it does:** Uploads audio files from your device directly to your Google Drive app folder.  
**How to use:**
1. Sign in first
2. Go to **Settings → Upload** button, OR
3. Drag and drop audio files anywhere onto the main content area
4. Accepted formats: `mp3, flac, wav, ogg, m4a, aac`
5. After uploading, click **Scan Drive** to import them into the library

---

### 🔍 Scan Drive (Import)
**What it does:** Scans your Drive folder for audio files, reads their ID3 metadata, and saves them to local IndexedDB so they appear in your library.  
**How to use:**
1. Go to **Settings → Scan Drive**
2. A progress bar shows scan status
3. New songs appear in the Library, Albums, Artists, and Home views automatically

---

### 🎵 Play Music
**How to use:**
- Click any song row in **Library**, **Search**, or a detail view to start playing
- Click an album/artist card's **play button overlay** to play the whole collection
- **Space** — play/pause
- **← →** arrow keys — previous / next track
- **M** — mute/unmute

---

### ❤️ Like Songs
**What it does:** Marks a song as liked; liked songs auto-collect in the "Liked Songs" playlist.  
**How to use:**
- Click the **heart icon** in the song row, OR
- Click the heart in the player bar / Now Playing screen
- Liked songs sync across devices via Drive sync

---

### 📋 Queue
**What it does:** Manually add songs to play next, on top of the current list.  
**How to use:**
- Click the **+** button on any song row to add to queue
- Click the **queue icon** (≡ with dots) in the player bar to open the Queue drawer
- Click any song in the queue to jump to it
- Click **×** on a queued song to remove it
- Click **Clear** to empty the manual queue

---

### 🎚️ Shuffle & Repeat
**How to use:**
- **Shuffle** button (crossed arrows) in player bar — toggles shuffle mode
- **Repeat** button (circular arrows) — cycles: Off → Repeat All → Repeat One

---

### 🔎 Search
**How to use:**
1. Go to **Search** tab
2. Type to filter by title, artist, or album
3. Results update in real-time; click any row to play

---

### 💿 Albums View
**How to use:**
1. Go to **Albums**
2. Click an album card to see its track list
3. Click **Play All** to start from track 1
4. A Wikipedia bio is fetched automatically for each album
5. Click **← Back to Albums** to return

---

### 🎤 Artists View
**How to use:**
1. Go to **Artists**
2. Click an artist card to see their songs grouped by album
3. Click **Play** to shuffle-play all their songs
4. Wikipedia bio is fetched automatically

---

### 🎼 Playlists
**Create a playlist:**
- Click **Create Playlist** button on the Playlists view, OR
- Right-click any song → **Add to Playlist... → (type new name)**

**Add songs to an existing playlist:**
1. Open a playlist → click **➕ Add More**
2. Search and tick songs in the modal → click **Done**

**Delete a playlist:**
- Open the playlist → click **Delete** → confirm

**Share a playlist:**
- Open the playlist → click **🔗 Share**
- The app uploads the playlist as a JSON file to Drive and copies a shareable link to clipboard

---

### 🔗 Share Your Library
**What it does:** Generates a link that lets anyone stream your entire music library (read-only).  
**How to use:**
1. Go to **Settings → Share My Library**
2. A link is copied to clipboard — send it to friends
3. When someone opens the link, your library appears under **Shared Libraries** in their sidebar

---

### 📥 Open a Shared Library / Playlist
**How to use:**
- Paste the shared link in a browser — the app auto-imports it on load
- Shared libraries appear in the left sidebar under **Shared Libraries**
- Shared playlists appear in the Playlists view

---

### 🖼️ Custom Album Art
**Per-song:**
1. Right-click a song → **Edit Metadata...**
2. Click the square cover art preview box to upload a custom image (max 2MB — auto-resized to 500×500).
3. The image is saved locally and synced globally.

**Per-playlist:**
1. Open a playlist → click the cover art image
2. Pick a replacement image

---

### 🎨 Themes
**How to use:**
1. Go to **Settings → Appearance**
2. **Brightness:** System Default (auto), Dark Mode, or Light Mode
3. **Color Mode:**
   - *Dynamic* — accent colour is sampled from the current album art
   - *Default Green* — always Spotify green
   - *Custom Color* — pick from a preset palette

---

### 🎶 Lyrics
**Mobile:**
1. Tap the player bar to open the full Now Playing screen
2. Tap the **Lyrics** tab
3. Lines auto-scroll and highlight in sync with playback

**Desktop:**
1. Click the **speech bubble** icon in the player bar to open the Lyrics drawer
2. Click the **gear icon** in the drawer for settings:
   - Toggle **Auto-Sync** (scroll follows playback)
   - Change **Source** (Auto / LRCLIB / OVH)
   - Adjust **Offset** if lyrics are early/late (± 0.5s steps)

---

### 📱 Mobile Navigation
**Customise bottom tabs:**
1. Tap **More** (•••) → **Edit Nav**
2. Check/uncheck up to 4 tabs to pin
3. Use ▲ ▼ buttons to reorder
4. Tap **Save Layout**

---

### 🔄 Refresh Missing Tracks
**What it does:** Re-scans songs that are missing duration or art without doing a full Drive scan.  
**How to use:** Settings → **🔄 Refresh Missing Tracks**

---

### 📊 Debug Log
**How to use:** Settings → scroll to **System → Debug Log**  
Shows timestamped internal events (auth, import, sync, errors). Click **Clear Log** to reset.

---

### ⌨️ Keyboard Shortcuts

| Key | Action |
|---|---|
| `Space` | Play / Pause |
| `→` | Next track |
| `←` | Previous track |
| `M` | Mute / Unmute |

---

## 6. Data Flow Cheat Sheet

```
User uploads file
  → upload.js → Drive API → emits ds:upload-done
  → User clicks "Scan Drive"
  → import.js → Drive list API → jsmediatags (ID3)
  → db.js idbPutSong() → emits ds:import-done
  → app.js → renderHome(), renderLibrary(), renderAlbums()

User plays a song
  → player.playSong(song) → audio.src = Drive streaming URL
  → emits ds:song-changed → app.js updatePlayerBar()
  → tint.js applyTint(coverArt) → updates CSS variables
  → lyrics.js fetches lyrics

User likes a song
  → player.toggleLike() → db.js idbPutSong()
  → emits ds:library-updated → renderLibrary()
  → sync.js schedulePushSync() → uploads likes JSON to Drive

User opens shared link (?library=folderId)
  → config.js initURLRouting() → saves folderId
  → app.js → scanAndImport() → import.js scans that folder
  → Songs saved with folderId tag → renderSharedLibrariesSidebar()
```

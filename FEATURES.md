# GDriveStream: Features & Usage Guide

Welcome to **GDriveStream** — a personal cloud music player that turns your Google Drive into a fully-featured, ultra-fast streaming service like Spotify or Apple Music.

---

## 🌟 Core Features

### 1. Bring Your Own Storage (BYOS)
*   **What it is:** GDriveStream doesn't host music. It connects directly to your Google Drive and streams your personal MP3, FLAC, M4A, and WAV files.
*   **How to use it:** Click "Sign In", authenticate with Google, and upload music via the app. The app automatically manages your files in a dedicated Google Drive folder without using your phone's storage.

### 2. The Smart Metadata Engine
*   **What it is:** The app features a highly intelligent background engine that automatically finds Cover Art, Albums, Release Years, and Track Numbers for messy filenames.
*   **How it works:** 
    *   **Smart Regex:** It automatically strips out junk text like `(Official Video)` or leading numbers `03 -`.
    *   **Library Cross-Referencing:** It checks your existing library to see if you already have the artist saved.
    *   **Fuzzy Fallback:** It pings the iTunes API (for high-res cover art) and the MusicBrainz API (for indie/messy tracks) to perfectly tag your songs.

### 3. Custom Folder Mapping
*   **What it is:** By default, the app creates a `DriveStream Music` folder on your Drive. If you already have a massive folder (like `Song`), you can force the app to use yours.
*   **How to use it:** Go to **Settings** > **Custom Music Folder**. Click "Change" and paste the Google Drive Folder ID of your custom folder. 

### 4. Shared Libraries & Playlists
*   **What it is:** You can share your entire library or a specific playlist with friends.
*   **How to use it:** 
    *   **Share Library:** Go to Settings and click **"Share Mine"**. Send the generated link to a friend. When they open it, your library will merge with theirs.
    *   **Share Playlist:** Open a playlist, click the 3-dot menu, and click **"Share"**.

### 5. Offline Blob Buffering (Streaming Engine)
*   **What it is:** Due to strict Google Drive security constraints (CORS preflight blocking), the app intelligently downloads the entire song into memory as a `Blob` buffer before playing, ensuring skip-free, glitch-free playback. 
*   **How to use it:** Once a song buffers, it is automatically saved to the browser's persistent IndexedDB cache. The next time you play it, it starts instantly with zero data usage. You can adjust the maximum storage limit for this cache in **Settings > Stream Cache Limit**.

### 6. Progressive Web App (PWA)
*   **What it is:** GDriveStream is built as a PWA, meaning you can install it directly to your phone's home screen.
*   **How to use it:** 
    *   **iOS (Safari):** Tap the Share button at the bottom, then tap "Add to Home Screen".
    *   **Android/Chrome:** A prompt will appear at the bottom of the screen saying "Install GDriveStream".

### 7. Manual Metadata Editing & Custom Art
*   **What it is:** If the automatic engine gets a song wrong, you can manually fix it and even upload a custom cover art image directly within the app.
*   **How to use it:** Click the **3-dot menu** next to any song in your library and select **"Edit Metadata"**. Type in the correct info, optionally click the cover art square to upload a custom image, and click Save. The app will never overwrite your manual edits.

### 8. Real-time Lyrics Drawer
*   **What it is:** Pulls lyrics from the web and displays them dynamically.
*   **How to use it:** Open the full-screen player (by tapping the currently playing song at the bottom) and swipe up or tap the **Lyrics** button.

---

## 💻 Developer Architecture

### Zero-Build-Tool Modularity
*   **What it is:** GDriveStream is designed to be easily extensible without complex build systems like Webpack or Vite, keeping the barrier to entry extremely low.
*   **How it works:** The HTML is modularized using a custom `<include-html>` Native Web Component (`js/loader.js`). This automatically fetches partials (like the sidebar or modals) from the `components/` folder and dynamically injects them into the DOM, ensuring `index.html` remains clean and lightweight.

---

## 🛠️ Troubleshooting & Pro-Tips

*   **Missing Cover Art or Track Numbers?** 
    Go to **Settings**, check **"Force Online Metadata"**, and click **"Refresh Missing Tracks"**. The Smart Engine will re-scan your library and force-update anything that's missing data.
*   **Seeing Duplicate Songs from Friends?**
    Go to **Settings** and ensure **"Hide Duplicates"** is turned on. The app will automatically merge identical songs so you don't see two copies of the same track.
*   **App not updating / Glitching?**
    Because it's a PWA, your browser caches the code aggressively. If a new update drops, do a **Hard Refresh** (`Ctrl + F5` on Desktop) to force the newest version to download.

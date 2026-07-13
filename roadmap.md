# GDriveStream Roadmap & Future Ideas

This document tracks all the visionary ideas, quality-of-life improvements, and planned features for the GDriveStream music app.

## High Priority (In Progress / Next Up)
- **JavaScript Modularization:** Split the massive `app.js` file into logical ES modules (`ui.js`, `auth.js`, `render.js`) to match the new HTML component architecture.
- **Magic Share Links:** When sharing a link to a song, embed the library ID. If a user doesn't have that library, prompt them to automatically import it and start playing the song in one click.
- **Bulk Downloading:** Add a "Download All" button to Playlists, Albums, and Artists so users can pin entire collections to the offline `ds-offline-audio` cache with a single tap.
- **Auto-Lyrics Fetching:** Integrate a free, open-source API (like LRCLIB) to automatically fetch time-synced lyrics if the user doesn't have a local `.lrc` file in their Drive.
- **Data Saver Mode:** Add a setting toggle to disable aggressive background caching for users on limited cellular data plans.

## Future Quality of Life Improvements
- **Recommendation Engine:** Suggest new music based on what the user and their friends are listening to.
- **Browser Extension Integration:** A companion extension to easily download recommendations or quickly add web audio directly into the user's connected Google Drive.
- **Audio Equalizer (EQ):** Utilize the Web Audio API to provide custom sound presets (Bass Boost, Acoustic, Vocal Enhancer) and crossfading between tracks.
- **Sleep Timer:** Allow users to set a timer (e.g., 30 mins) to automatically pause playback, perfect for listening in bed.
- **Cast Support (Chromecast/AirPlay):** Native integration to beam the audio stream directly to smart TVs and home speakers.

## Recently Completed
- **HTML Native Web Components:** Migrated the monolithic `index.html` into modular `components/` files using a zero-build-tool `<include-html>` loader pattern, maintaining a pure vanilla stack.
- **Smart Metadata Engine:** Implemented a robust parsing pipeline utilizing Regex junk stripping, IndexedDB library cross-referencing, and a dual iTunes/MusicBrainz fuzzy API fallback.
- **Custom Folder Mapping:** Users can now override the default `DriveStream Music` creation flow and point the app directly to any existing Google Drive folder ID.
- **Background Stream Caching:** Split the pipeline so audio begins streaming instantly while caching the full file in the background (gapless/instant play support).
- **Manual Metadata Editing:** Added a modal UI to manually override and lock ID3 tags against future API refreshes.

## Technical Debt / Optimizations
- **Standalone Android App / PWA Polish:** Wrap the current web application using Capacitor or Cordova for a native Android release.
- **Progressive Web App (PWA) Install Prompt:** Make sure the "Add to Home Screen" prompt works smoothly across iOS and Android for a native feel.

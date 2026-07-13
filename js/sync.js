// ═══════════════════════════════════════════════════════════════
//  SYNC — Cross-device sync via Google Drive JSON file
// ═══════════════════════════════════════════════════════════════
import { log, emit, showToast, showActivityPill } from './utils.js';
import { getToken } from './auth.js';
import { idbGetAllSongs, idbPutSong, idbGetAllPlaylists, idbPutPlaylist } from './db.js';

class SyncManager {
  constructor(filename) {
    this.filename = filename;
    this.syncFileId = null;
    this.debounceTimer = null;
  }

  async findSyncFile() {
    const token = getToken();
    if (!token) return null;
    const q = `name='${this.filename}'`;
    const resp = await fetch(
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent(q)}&fields=files(id,modifiedTime)`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    if (data.files && data.files.length > 0) {
      this.syncFileId = data.files[0].id;
      this.remoteModifiedTime = data.files[0].modifiedTime;
      return this.syncFileId;
    }
    return null;
  }

  async createSyncFile(content) {
    const token = getToken();
    if (!token) return null;
    const metadata = { name: this.filename, parents: ['appDataFolder'], mimeType: 'application/json' };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', new Blob([JSON.stringify(content)], { type: 'application/json' }));
    const resp = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
      { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form }
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    this.syncFileId = data.id;
    return this.syncFileId;
  }

  async readSyncFile() {
    const token = getToken();
    if (!this.syncFileId || !token) return null;
    
    const localTime = localStorage.getItem(`ds_sync_time_${this.filename}`);
    if (localTime && this.remoteModifiedTime && localTime === this.remoteModifiedTime) {
      // Unchanged on remote, no need to download
      return null; 
    }

    const resp = await fetch(`https://www.googleapis.com/drive/v3/files/${this.syncFileId}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
    if (!resp.ok) return null;
    try { 
      const data = await resp.json(); 
      if (this.remoteModifiedTime) localStorage.setItem(`ds_sync_time_${this.filename}`, this.remoteModifiedTime);
      return data;
    } catch (e) { return null; }
  }

  async writeSyncFile(content) {
    const token = getToken();
    if (!this.syncFileId || !token) return;
    await fetch(`https://www.googleapis.com/upload/drive/v3/files/${this.syncFileId}?uploadType=media`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(content)
    });
  }
}

const mainSync = new SyncManager('drivestream-sync.json');
const recentSync = new SyncManager('drivestream-recent.json');
const stateSync = new SyncManager('drivestream-state.json');
const metaSync = new SyncManager('drivestream-meta.json');

// ─── Main Library Sync (Playlists, Likes, Shared) ──────────
async function buildMainPayload() {
  const songs = await idbGetAllSongs();
  const playlists = await idbGetAllPlaylists();
  const { getSharedFolders } = await import('./config.js');
  return {
    version: 1,
    liked: songs.filter(s => s.liked).map(s => s.fileId),
    playlists: playlists.map(pl => ({ id: pl.id, name: pl.name, songs: pl.songs })),
    sharedLibraries: getSharedFolders(),
    bioArtist: JSON.parse(localStorage.getItem('ds_bio_artist') || '{}'),
    bioAlbum: JSON.parse(localStorage.getItem('ds_bio_album') || '{}')
  };
}

async function applyMainData(remote) {
  if (!remote || !remote.version) return;
  const songs = await idbGetAllSongs();
  let changed = 0;

  if (remote.liked) {
    for (const song of songs) {
      const shouldBeLiked = remote.liked.includes(song.fileId);
      if (song.liked !== shouldBeLiked) { song.liked = shouldBeLiked; await idbPutSong(song); changed++; }
    }
  }

  if (remote.playlists) {
    const localPlaylists = await idbGetAllPlaylists();
    for (const rp of remote.playlists) {
      const existing = localPlaylists.find(lp => lp.id === rp.id);
      if (!existing) { await idbPutPlaylist(rp); changed++; }
      else {
        const merged = [...new Set([...existing.songs, ...rp.songs])];
        if (merged.length !== existing.songs.length) { existing.songs = merged; await idbPutPlaylist(existing); changed++; }
      }
    }
  }

  if (remote.sharedLibraries) {
    const { getSharedFolders, addSharedFolder } = await import('./config.js');
    const localShared = getSharedFolders();
    for (const remoteLib of remote.sharedLibraries) {
      if (!localShared.find(l => l.id === remoteLib.id)) { addSharedFolder(remoteLib.id, remoteLib.name); changed++; }
    }
  }

  if (remote.bioArtist) {
    const local = JSON.parse(localStorage.getItem('ds_bio_artist') || '{}');
    const merged = { ...local, ...remote.bioArtist };
    localStorage.setItem('ds_bio_artist', JSON.stringify(merged));
    changed++;
  }
  if (remote.bioAlbum) {
    const local = JSON.parse(localStorage.getItem('ds_bio_album') || '{}');
    const merged = { ...local, ...remote.bioAlbum };
    localStorage.setItem('ds_bio_album', JSON.stringify(merged));
    changed++;
  }

  if (changed > 0) {
    log(`Sync: merged ${changed} changes from cloud.`, 'ok');
    emit('ds:library-updated'); emit('ds:playlists-updated');
  }
}

// ─── Metadata Library Sync ──────────
async function buildMetaPayload() {
  const songs = await idbGetAllSongs();
  
  // Clone to avoid modifying the DB objects directly
  let payloadSongs = songs.map(s => ({ ...s }));
  let payloadStr = JSON.stringify({ version: 1, songs: payloadSongs });
  
  // Drive API multipart/media upload limit is 5MB. 
  // If the payload is too large, strip coverArt to save massive space.
  if (payloadStr.length > 4.5 * 1024 * 1024) {
    log('Metadata payload too large, stripping cover arts for cloud backup.', 'warn');
    payloadSongs = songs.map(s => {
      const copy = { ...s };
      delete copy.coverArt; // Remove heavy base64 strings
      return copy;
    });
    payloadStr = JSON.stringify({ version: 1, songs: payloadSongs });
  }
  
  return JSON.parse(payloadStr);
}

async function applyMetaData(remote) {
  if (!remote || !remote.version || !remote.songs) return;
  const localSongs = await idbGetAllSongs();
  const localMap = new Map(localSongs.map(s => [s.fileId, s]));
  let changed = 0;

  for (const remoteSong of remote.songs) {
    const local = localMap.get(remoteSong.fileId);
    if (!local) {
      // It's a new song from another device!
      await idbPutSong(remoteSong);
      changed++;
    } else {
      // Merge metadata changes (prioritize local coverArt if remote stripped it)
      let updated = false;
      if (remoteSong.title && remoteSong.title !== local.title) { local.title = remoteSong.title; updated = true; }
      if (remoteSong.artist && remoteSong.artist !== local.artist) { local.artist = remoteSong.artist; updated = true; }
      if (remoteSong.album && remoteSong.album !== local.album) { local.album = remoteSong.album; updated = true; }
      if (remoteSong.duration && !local.duration) { local.duration = remoteSong.duration; updated = true; }
      if (remoteSong.coverArt && !local.coverArt) { local.coverArt = remoteSong.coverArt; updated = true; }
      if (updated) { await idbPutSong(local); changed++; }
    }
  }

  if (changed > 0) {
    log(`Sync: restored metadata for ${changed} songs from cloud.`, 'ok');
    emit('ds:library-updated');
  }
}

// ─── Recent History Sync ──────────
async function buildRecentPayload() {
  const songs = await idbGetAllSongs();
  const recentHistory = [...songs].filter(s => s.lastPlayed).sort((a,b) => b.lastPlayed - a.lastPlayed).slice(0, 15).map(s => ({id: s.fileId, lp: s.lastPlayed}));
  return { recentHistory };
}

async function applyRecentData(remote) {
  if (!remote || !remote.recentHistory) return;
  const songs = await idbGetAllSongs();
  let changed = 0;
  for (const rh of remote.recentHistory) {
    const song = songs.find(s => s.fileId === rh.id);
    if (song && (!song.lastPlayed || song.lastPlayed < rh.lp)) {
      song.lastPlayed = rh.lp;
      await idbPutSong(song);
      changed++;
    }
  }
  if (changed > 0) emit('ds:library-updated'); // trigger home screen refresh
}

// ─── App State Sync ──────────
async function buildStatePayload() {
  return { appState: localStorage.getItem('ds_last_location') || '#/home' };
}

async function applyStateData(remote) {
  if (!remote || !remote.appState) return;
  // Intelligent restore: Only jump if we are sitting idle on the home page or root
  if (window.location.hash === '' || window.location.hash === '#/home') {
    if (remote.appState !== '#/home' && remote.appState !== window.location.hash) {
      window.location.hash = remote.appState;
    }
  }
}

// ─── Public API ───────────────────────────────────
export async function pullSync() {
  try {
    log('Sync: checking cloud files…');
    const pill = showActivityPill('Checking sync…', 'sync', true);
    // Pull Main
    let id = await mainSync.findSyncFile();
    if (id) {
      const remote = await mainSync.readSyncFile();
      if (remote) { await applyMainData(remote); log('✓ Main sync applied.', 'ok'); }
      else { log('Main sync: no changes (up to date).'); }
    }
    // Pull Meta
    id = await metaSync.findSyncFile();
    if (id) {
      const remote = await metaSync.readSyncFile();
      if (remote) { await applyMetaData(remote); log('✓ Metadata synced.', 'ok'); }
      else { log('Meta sync: no changes.'); }
    }
    // Pull Recent
    id = await recentSync.findSyncFile();
    if (id) {
      const remote = await recentSync.readSyncFile();
      if (remote) { await applyRecentData(remote); log('✓ Recent history synced.', 'ok'); }
      else { log('Recent sync: no changes.'); }
    }
    // Pull State
    id = await stateSync.findSyncFile();
    if (id) {
      const remote = await stateSync.readSyncFile();
      if (remote) { await applyStateData(remote); log('✓ App state synced.', 'ok'); }
      else { log('State sync: no changes.'); }
    }
    pill();
    log('✓ Sync complete.', 'ok');
  } catch (e) { log('Sync pull error: ' + e.message, 'err'); }
}

export async function pushSync() {
  try {
    log('Sync: pushing main data…');
    const pill = showActivityPill('Syncing library…', 'sync', true);
    const payload = await buildMainPayload();
    if (!mainSync.syncFileId) await mainSync.findSyncFile();
    if (!mainSync.syncFileId) await mainSync.createSyncFile(payload);
    else await mainSync.writeSyncFile(payload);
    
    // Push Meta
    log('Sync: pushing metadata…');
    const metaPayload = await buildMetaPayload();
    if (!metaSync.syncFileId) await metaSync.findSyncFile();
    if (!metaSync.syncFileId) await metaSync.createSyncFile(metaPayload);
    else await metaSync.writeSyncFile(metaPayload);
    pill();
    log('✓ Main sync pushed.', 'ok');
  } catch(e) { log('pushSync error: ' + e.message, 'err'); }
}

export async function pushRecentSync() {
  try {
    log('Sync: pushing recent history…');
    const pill = showActivityPill('Syncing history…', 'sync', true);
    const payload = await buildRecentPayload();
    if (!recentSync.syncFileId) await recentSync.findSyncFile();
    if (!recentSync.syncFileId) await recentSync.createSyncFile(payload);
    else await recentSync.writeSyncFile(payload);
    pill();
    log('✓ Recent history pushed.', 'ok');
  } catch(e) { log('pushRecentSync error: ' + e.message, 'err'); }
}

export async function pushStateSync() {
  try {
    const payload = await buildStatePayload();
    if (!stateSync.syncFileId) await stateSync.findSyncFile();
    if (!stateSync.syncFileId) await stateSync.createSyncFile(payload);
    else await stateSync.writeSyncFile(payload);
    log('✓ App state pushed.', 'ok');
  } catch(e) { log('pushStateSync error: ' + e.message, 'err'); }
}

export function schedulePushSync() {
  clearTimeout(mainSync.debounceTimer);
  mainSync.debounceTimer = setTimeout(() => pushSync(), 3000);
}

export function scheduleRecentSync() {
  clearTimeout(recentSync.debounceTimer);
  recentSync.debounceTimer = setTimeout(() => pushRecentSync(), 2000);
}

export function scheduleStateSync() {
  clearTimeout(stateSync.debounceTimer);
  stateSync.debounceTimer = setTimeout(() => pushStateSync(), 5000);
}

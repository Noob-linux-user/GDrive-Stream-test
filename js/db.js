// ═══════════════════════════════════════════════════════════════
//  DB — IndexedDB metadata + Cache Storage audio blobs
// ═══════════════════════════════════════════════════════════════
import { log } from './utils.js';

const IDB_NAME = 'DriveStreamDB';
const IDB_VERSION = 4;
const IDB_STORE = 'songs';
const IDB_PLAYLIST_STORE = 'playlists';
const CACHE_NAME = 'ds-audio-cache';
const OFFLINE_CACHE_NAME = 'ds-offline-audio';

// ─── IndexedDB ───────────────────────────────────
function openDB() {
  return new Promise((res, rej) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        const store = db.createObjectStore(IDB_STORE, { keyPath: 'fileId' });
        store.createIndex('title', 'title');
        store.createIndex('artist', 'artist');
        store.createIndex('album', 'album');
      }
      if (!db.objectStoreNames.contains(IDB_PLAYLIST_STORE)) {
        db.createObjectStore(IDB_PLAYLIST_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

export async function idbPutSong(song) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(song);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function idbGetAllSongs() {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).getAll();
    req.onsuccess = () => {
      let songs = req.result || [];
      const hideDups = localStorage.getItem('ds_hide_duplicates') !== 'false';
      
      if (hideDups) {
        const map = new Map();
        for (const song of songs) {
          const titleNorm = (song.title || song.fileName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          const artistNorm = (song.artist || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          
          if (!titleNorm) {
            map.set(song.fileId, song);
            continue;
          }
          
          const key = titleNorm + '|' + artistNorm;
          if (map.has(key)) {
            const existing = map.get(key);
            // Prefer the personal drive song over shared drive song
            if (existing.isShared && !song.isShared) {
              song._dupCount = (existing._dupCount || 0) + 1;
              map.set(key, song);
            } else {
              existing._dupCount = (existing._dupCount || 0) + 1;
            }
          } else {
            map.set(key, song);
          }
        }
        songs = Array.from(map.values());
      }
      
      res(songs);
    };
    req.onerror = () => rej(req.error);
  });
}

export async function idbGetSong(fileId) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(fileId);
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

export async function idbPutPlaylist(playlist) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(IDB_PLAYLIST_STORE, 'readwrite');
    tx.objectStore(IDB_PLAYLIST_STORE).put(playlist);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function idbGetAllPlaylists() {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(IDB_PLAYLIST_STORE, 'readonly');
    const req = tx.objectStore(IDB_PLAYLIST_STORE).getAll();
    req.onsuccess = () => res(req.result || []);
    req.onerror = () => rej(req.error);
  });
}

export async function idbDeletePlaylist(id) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(IDB_PLAYLIST_STORE, 'readwrite');
    tx.objectStore(IDB_PLAYLIST_STORE).delete(id);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

// ─── Stream Cache Storage ────────────────────────
export async function getCachedAudio(fileId) {
  try {
    const offlineCache = await caches.open(OFFLINE_CACHE_NAME);
    let resp = await offlineCache.match(fileId);
    if (resp) return await resp.blob();

    const cache = await caches.open(CACHE_NAME);
    resp = await cache.match(fileId);
    if (resp) {
      // Touch timestamp for LRU
      const blob = await resp.blob();
      await cacheAudio(fileId, blob); // refresh time
      return blob;
    }
  } catch (e) {}
  return null;
}

export async function cacheAudio(fileId, blob) {
  try {
    const offlineCache = await caches.open(OFFLINE_CACHE_NAME);
    if (await offlineCache.match(fileId)) return; // Don't stream-cache if already offline-pinned

    const cache = await caches.open(CACHE_NAME);
    const headers = new Headers();
    headers.set('X-Size', blob.size.toString());
    headers.set('X-Time', Date.now().toString());
    headers.set('Content-Type', blob.type);
    
    await cache.put(fileId, new Response(blob, { headers }));
    
    // Trigger background LRU cleanup
    setTimeout(manageCacheLimit, 500);
  } catch (e) { log('Cache write failed: ' + e.message, 'warn'); }
}

export async function isAudioCached(fileId) {
  try {
    const offlineCache = await caches.open(OFFLINE_CACHE_NAME);
    if (await offlineCache.match(fileId)) return true;

    const cache = await caches.open(CACHE_NAME);
    return !!(await cache.match(fileId));
  } catch (e) { return false; }
}

// ─── Offline Download Cache ───────────────────────
export async function cacheOfflineAudio(fileId, blob) {
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    await cache.put(fileId, new Response(blob, { headers: { 'Content-Type': blob.type } }));
    // Remove from temporary stream cache if present
    const streamCache = await caches.open(CACHE_NAME);
    await streamCache.delete(fileId);
  } catch (e) { log('Offline cache write failed: ' + e.message, 'warn'); }
}

export async function removeOfflineAudio(fileId) {
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    await cache.delete(fileId);
  } catch (e) {}
}

export async function idbDeleteAudioCache(fileId) {
  try {
    const offlineCache = await caches.open(OFFLINE_CACHE_NAME);
    await offlineCache.delete(fileId);
    const streamCache = await caches.open(CACHE_NAME);
    await streamCache.delete(fileId);
  } catch(e) {}
}

export async function idbClearOfflineCache() {
  try {
    await caches.delete(OFFLINE_CACHE_NAME);
    await caches.delete(CACHE_NAME);
  } catch(e) {}
}

export async function isOfflineCached(fileId) {
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    return !!(await cache.match(fileId));
  } catch (e) { return false; }
}

export async function getOfflineCachedIds() {
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const keys = await cache.keys();
    return keys.map(k => {
      const url = new URL(k.url);
      const parts = url.pathname.split('/');
      return parts[parts.length - 1]; // Fallback extractor if not absolute URL
    });
  } catch (e) { return []; }
}

// ─── LRU Cache Manager ────────────────────────────
export async function manageCacheLimit() {
  const limitStr = localStorage.getItem('ds_cache_limit');
  if (!limitStr || limitStr === 'unlimited') return;
  const limitBytes = parseFloat(limitStr) * 1024 * 1024 * 1024; // Limit in GB
  
  try {
    const cache = await caches.open(CACHE_NAME);
    const keys = await cache.keys();
    
    let cacheItems = [];
    let totalSize = 0;
    
    for (const req of keys) {
      const res = await cache.match(req);
      if (res) {
        let size = parseInt(res.headers.get('X-Size') || 0, 10);
        const time = parseInt(res.headers.get('X-Time') || 0, 10);
        // Fallback for pre-existing items without headers
        if (size === 0) {
          const blob = await res.blob();
          size = blob.size;
        }
        cacheItems.push({ req, size, time });
        totalSize += size;
      }
    }
    
    if (totalSize > limitBytes) {
      cacheItems.sort((a, b) => a.time - b.time); // Oldest first
      while (totalSize > limitBytes && cacheItems.length > 0) {
        const oldest = cacheItems.shift();
        await cache.delete(oldest.req);
        totalSize -= oldest.size;
        log('LRU Cache cleared item to save space.', 'warn');
      }
    }
  } catch (e) {
    log('Cache cleanup error: ' + e.message, 'err');
  }
}

// ─── Storage info ────────────────────────────────
export async function getStorageEstimate() {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      return { usedMB: (est.usage / (1024 * 1024)).toFixed(1), quotaGB: (est.quota / (1024 * 1024 * 1024)).toFixed(1) };
    }
  } catch (e) {}
  return null;
}

export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      const granted = await navigator.storage.persist();
      log(granted ? '✓ Persistent storage granted.' : 'Persistent storage denied.', granted ? 'ok' : 'warn');
      return granted;
    }
  } catch (e) {}
  return false;
}

// ═══════════════════════════════════════════════════════════════
//  PLAYER — Audio playback, queue, transport controls
// ═══════════════════════════════════════════════════════════════
import { log, emit, $, formatTime } from './utils.js';
import { getCachedAudio, cacheAudio, idbPutSong } from './db.js';
import { getToken } from './auth.js';
import { API_KEY, getPersonalFolderId } from './config.js';
import { applyTint } from './tint.js';

let audio = null;
let songsList = [];
let currentIdx = -1;
let shuffle = false;
let repeat = 'none'; // 'none' | 'all' | 'one'
let userVolume = 1;
let manualQueue = []; // songs queued by user — play before resuming songsList
let isLoading = false;   // true while downloading a non-cached song
let loadingFileId = null; // fileId currently being loaded
let activeSong = null;    // explicitly track the currently playing song
let activeBackgroundFetch = null; // AbortController for background caching

export function init(audioEl) { audio = audioEl; setupAudioEvents(); }
export function setSongsList(list) { songsList = list; }
export function getSongsList() { return songsList; }
export function getCurrentSong() { return activeSong || (currentIdx >= 0 ? songsList[currentIdx] : null); }
export function getCurrentIdx() { return currentIdx; }
export function getIsPlaying() { return audio && !audio.paused; }
export function getIsLoading() { return isLoading; }
export function getShuffle() { return shuffle; }
export function getRepeat() { return repeat; }

// ─── Queue ───────────────────────────────────────
export function getQueue() { return manualQueue; }
export function addToQueue(song) {
  manualQueue.push(song);
  log(`Queued: ${song.title}`, 'ok');
  emit('ds:queue-changed', { queue: manualQueue });
}
export function queueNext(song) {
  manualQueue.unshift(song);
  log(`Queued Next: ${song.title}`, 'ok');
  emit('ds:queue-changed', { queue: manualQueue });
}
export function removeFromQueue(idx) {
  manualQueue.splice(idx, 1);
  emit('ds:queue-changed', { queue: manualQueue });
}
export function clearQueue() {
  manualQueue = [];
  emit('ds:queue-changed', { queue: manualQueue });
}
export function moveInQueue(fromIdx, toIdx) {
  const [item] = manualQueue.splice(fromIdx, 1);
  manualQueue.splice(toIdx, 0, item);
  emit('ds:queue-changed', { queue: manualQueue });
}

// ─── Play ────────────────────────────────────────
export async function playSong(song, autoplay = true) {
  // Prevent double-loading the same song
  if (isLoading && loadingFileId === song.fileId) {
    log(`Already loading: ${song.title}`, 'warn');
    return;
  }
  // If the same song is already playing and not paused, ignore
  const current = getCurrentSong();
  if (current && current.fileId === song.fileId && !audio.paused && !isLoading) {
    return;
  }

  const idx = songsList.findIndex(s => s.fileId === song.fileId);
  if (idx >= 0) {
    currentIdx = idx;
  }
  activeSong = song;

  // Update lastPlayed
  song.lastPlayed = Date.now();
  import('./db.js').then(m => m.idbPutSong(song));
  import('./sync.js').then(m => m.scheduleRecentSync());

  emit('ds:song-changed', { song });
  applyTint(song.coverArt);

  // Fade out current audio gracefully (~360ms)
  if (audio.src && !audio.paused) {
    const startVol = audio.volume;
    const steps = 8;
    const stepTime = 45;
    for (let i = 1; i <= steps; i++) {
      audio.volume = Math.max(0, startVol * (1 - i / steps));
      await new Promise(r => setTimeout(r, stepTime));
    }
    audio.pause();
  }

  // Media Session API for browser/OS metadata
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: song.title,
      artist: song.artist,
      album: song.album || '',
      artwork: song.coverArt ? [{ src: song.coverArt, sizes: '512x512', type: 'image/jpeg' }] : []
    });
    navigator.mediaSession.setActionHandler('play', resumeAudio);
    navigator.mediaSession.setActionHandler('pause', () => audio.pause());
    navigator.mediaSession.setActionHandler('previoustrack', playPrev);
    navigator.mediaSession.setActionHandler('nexttrack', playNext);
    navigator.mediaSession.setActionHandler('seekto', (d) => { if (d.seekTime != null) audio.currentTime = d.seekTime; });
    navigator.mediaSession.setActionHandler('seekbackward', (d) => { audio.currentTime = Math.max(0, audio.currentTime - (d.seekOffset || 10)); });
    navigator.mediaSession.setActionHandler('seekforward', (d) => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + (d.seekOffset || 10)); });
  }

  try {
    const playbackToken = Symbol('playback');
    loadingFileId = playbackToken; // Instead of fileId, we use this unique symbol to track the current intended playback

    // Check cache
    let blob = await getCachedAudio(song.fileId);
    
    if (blob) {
      log(`Cache hit: ${song.title}`, 'ok');
      
      // Check if user changed song while we read the blob
      if (loadingFileId !== playbackToken) return;

      if (audio.src && audio.src.startsWith('blob:')) URL.revokeObjectURL(audio.src);
      audio.src = URL.createObjectURL(blob);
      audio.volume = userVolume;
      
      isLoading = false;
      loadingFileId = null;
      
      if (autoplay) {
        playWithRetry();
      }
      else emit('ds:play-state', { playing: false, loading: false });

    } else {
      // ─── BLOB BUFFERING (CACHE MISS) ───
      // Google Drive blocks direct browser media streaming via strict CORS headers.
      // We MUST buffer the file completely as a Blob before playback can begin.
      const token = getToken();
      let fetchUrl = `https://www.googleapis.com/drive/v3/files/${song.fileId}?alt=media`;
      let fetchHeaders = {};
      if (token) fetchHeaders['Authorization'] = `Bearer ${token}`;
      else fetchUrl += `&key=${API_KEY}`;
      
      // If user changed song right before this, abort
      if (loadingFileId !== playbackToken) return;

      isLoading = true;
      emit('ds:play-state', { playing: false, loading: true });
      log(`Buffering: ${song.title} …`);
      
      const resp = await fetch(fetchUrl, { headers: fetchHeaders });
      if (!resp.ok) throw new Error('Drive fetch ' + resp.status);
      
      const dlBlob = await resp.blob();
      
      // If user changed song during download, don't play this one, but DO cache it!
      if (loadingFileId !== playbackToken) {
        await cacheAudio(song.fileId, dlBlob);
        log(`Cached in background: ${song.title}`, 'ok');
        return;
      }

      if (audio.src && audio.src.startsWith('blob:')) URL.revokeObjectURL(audio.src);
      audio.src = URL.createObjectURL(dlBlob);
      audio.volume = userVolume;
      
      isLoading = false;
      loadingFileId = null;
      
      if (autoplay) {
        playWithRetry();
      } else emit('ds:play-state', { playing: false, loading: false });

      await cacheAudio(song.fileId, dlBlob);
      log(`✓ Cached: ${song.title}`, 'ok');
      emit('ds:library-updated');
    }
    
  } catch (err) {
    isLoading = false;
    loadingFileId = null;
    emit('ds:play-state', { playing: false, loading: false });
    log('Play error: ' + err.message, 'err');
  }
}

export function togglePlay() {
  if (isLoading) return; // Don't toggle during loading
  if (!audio.src) return;
  if (audio.paused) audio.play(); else audio.pause();
}

export function seekToTime(timeSec) {
  if (audio && audio.src) {
    audio.currentTime = timeSec;
    if (audio.paused) audio.play();
  }
}

export function playNext() {
  if (!songsList.length && !manualQueue.length) return;
  // If there are manually queued songs, play those first
  if (manualQueue.length > 0) {
    const next = manualQueue.shift();
    emit('ds:queue-changed', { queue: manualQueue });
    playSong(next);
    return;
  }
  if (shuffle) {
    currentIdx = Math.floor(Math.random() * songsList.length);
  } else {
    currentIdx = (currentIdx + 1) % songsList.length;
    if (currentIdx === 0 && repeat === 'none') return;
  }
  playSong(songsList[currentIdx]);
}

export function playPrev() {
  if (!songsList.length) return;
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  currentIdx = (currentIdx - 1 + songsList.length) % songsList.length;
  playSong(songsList[currentIdx]);
}

export function toggleShuffle() {
  shuffle = !shuffle;
  emit('ds:transport-changed', { shuffle, repeat });
}

export function toggleRepeat() {
  const modes = ['none', 'all', 'one'];
  repeat = modes[(modes.indexOf(repeat) + 1) % modes.length];
  emit('ds:transport-changed', { shuffle, repeat });
}

export function seek(pct) {
  if (audio.duration) audio.currentTime = (pct / 100) * audio.duration;
}

export function setVolume(pct) {
  userVolume = pct / 100;
  audio.volume = userVolume;
}

export function getVolume() {
  return Math.round(userVolume * 100);
}

export async function toggleLike() {
  const song = getCurrentSong();
  if (!song) return;
  song.liked = !song.liked;
  await idbPutSong(song);
  emit('ds:song-changed', { song });
  emit('ds:library-updated');
  
  const { schedulePushSync } = await import('./sync.js');
  schedulePushSync();
}

// ─── iOS helpers ─────────────────────────────────
// Safe play handler for Media Session — doesn't rely on state flags
function resumeAudio() {
  if (audio && audio.src) {
    audio.play().catch(() => {});
  }
}

// Retries audio.play() up to 3 times with 500ms gap.
// Needed for iOS which silently blocks .play() when the audio context
// is suspended after the screen locks, even during auto-advance.
async function playWithRetry(attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    try {
      await audio.play();
      return; // success
    } catch (e) {
      if (i < attempts - 1) {
        await new Promise(r => setTimeout(r, 500));
      } else {
        log('Autoplay prevented. Tap play.', 'warn');
      }
    }
  }
}

function setupAudioEvents() {
  audio.addEventListener('timeupdate', () => {
    emit('ds:time-update', {
      current: audio.currentTime,
      duration: audio.duration || 0,
      pct: audio.duration ? (audio.currentTime / audio.duration) * 100 : 0
    });
    // Throttle save state to ~every 2 seconds
    if (Math.floor(audio.currentTime) % 2 === 0) saveState();
  });

  audio.addEventListener('play', () => emit('ds:play-state', { playing: true, loading: false }));
  audio.addEventListener('pause', () => emit('ds:play-state', { playing: false, loading: false }));
  
  audio.addEventListener('loadedmetadata', async () => {
    const song = getCurrentSong();
    if (song && audio.duration && audio.duration !== Infinity && (!song.duration || Math.abs(song.duration - audio.duration) > 2)) {
      song.duration = audio.duration;
      const { idbPutSong } = await import('./db.js');
      await idbPutSong(song);
      emit('ds:song-duration-updated', { fileId: song.fileId, duration: song.duration });
    }
  });
  
  // Buffering detection via native audio events
  audio.addEventListener('waiting', () => emit('ds:play-state', { playing: false, loading: true }));
  audio.addEventListener('canplay', () => {
    if (!audio.paused) emit('ds:play-state', { playing: true, loading: false });
  });

  audio.addEventListener('ended', () => {
    if (repeat === 'one') { audio.currentTime = 0; audio.play(); return; }
    playNext();
  });
}

function saveState() {
  const song = getCurrentSong();
  if (song) {
    localStorage.setItem('ds_player_state', JSON.stringify({
      fileId: song.fileId,
      currentTime: audio.currentTime,
      queueIds: songsList.map(s => s.fileId),
      manualQIds: manualQueue.map(s => s.fileId)
    }));
  }
}

export async function restoreState() {
  try {
    const state = JSON.parse(localStorage.getItem('ds_player_state'));
    if (!state || !state.fileId) return;
    const { idbGetSong, idbGetAllSongs } = await import('./db.js');
    
    let restoredSongsList = [];
    let restoredManualQueue = [];
    
    if (state.queueIds || state.manualQIds) {
      const allSongs = await idbGetAllSongs();
      if (state.queueIds) {
        restoredSongsList = state.queueIds.map(id => allSongs.find(s => s.fileId === id)).filter(Boolean);
      }
      if (state.manualQIds) {
        restoredManualQueue = state.manualQIds.map(id => allSongs.find(s => s.fileId === id)).filter(Boolean);
      }
    }

    const song = await idbGetSong(state.fileId);
    if (song) {
      if (restoredSongsList.length > 0) setSongsList(restoredSongsList);
      else setSongsList([song]);
      
      manualQueue = restoredManualQueue;
      emit('ds:queue-changed', { queue: manualQueue });

      await playSong(song, false); // Do not autoplay
      audio.currentTime = state.currentTime || 0;
    }
  } catch (e) {}
}

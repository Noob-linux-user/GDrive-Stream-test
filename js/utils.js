// ═══════════════════════════════════════════════════════════════
//  UTILS — Pure helpers with no dependencies
// ═══════════════════════════════════════════════════════════════

export function esc(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

export function formatTime(sec) {
  if (!sec || isNaN(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function parseFilename(name, knownArtists = []) {
  let base = name.replace(/\.(mp3|flac|wav|ogg|m4a|aac|mp4)$/i, '').trim();
  
  // 1. SMART REGEX (Strip common junk)
  base = base.replace(/^\d{1,3}[\s\-\._]+/, ''); // Track numbers
  base = base.replace(/[\(\[\{](official|music video|lyric|video|audio|1080p|720p|4k)[\)\]\}]/ig, '').trim();
  
  // 2. LIBRARY CROSS-REFERENCING (The Amlan Matcher)
  if (knownArtists.length > 0) {
    // Sort by length descending so longer names match first (e.g. "The Beatles" before "The")
    const sortedArtists = [...knownArtists].sort((a, b) => b.length - a.length);
    for (const artist of sortedArtists) {
      if (!artist || artist === 'Unknown Artist' || artist.length < 3) continue;
      
      const escapeRegExp = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escapeRegExp(artist)}\\b`, 'i');
      const match = base.match(regex);
      
      if (match) {
        // Found the artist! Extract the rest as the title
        let title = base.replace(regex, '');
        // Clean up leftover hyphens and spaces
        title = title.replace(/^[\s\-\._]+|[\s\-\._]+$/g, '').replace(/\s{2,}/g, ' ').trim();
        if (title) return { artist, title };
      }
    }
  }

  // 3. FALLBACK: Simple hyphen split
  for (const sep of [' - ', ' – ', ' — ', ' _ ']) {
    const idx = base.indexOf(sep);
    if (idx > 0) return { artist: base.substring(0, idx).trim(), title: base.substring(idx + sep.length).trim() };
  }
  return { artist: 'Unknown Artist', title: base };
}

// Simple pub/sub via CustomEvent
export function emit(name, detail = {}) {
  document.dispatchEvent(new CustomEvent(name, { detail }));
}
export function on(name, fn) {
  document.addEventListener(name, (e) => fn(e.detail));
}

// DOM shorthand
export const $ = id => document.getElementById(id);

// Logging to both console and optional log panel
const logLines = [];
export function log(msg, type = '') {
  const entry = { time: new Date().toLocaleTimeString(), msg, type };
  logLines.push(entry);
  if (logLines.length > 200) logLines.shift();
  console.log(`[DS] ${msg}`);
  emit('ds:log', entry);
}
export function getLogLines() { return logLines; }
export function clearLogLines() { logLines.length = 0; }

// Toast Notification
export function showToast(msg) {
  const container = $('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => toast.classList.add('show'), 10);
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// Activity Pill Notification
const PILL_ICONS = {
  sync:  '<span class="pill-spinner"></span>',
  bio:   '🧬',
  cache: '💾',
  error: '⚠️',
  ok:    '✓',
};

/**
 * Show a pill notification for background activity.
 * @param {string} msg - Short label text.
 * @param {'sync'|'bio'|'cache'|'error'|'ok'} type - Controls color + icon.
 * @param {boolean} persistent - If true, pill stays until manually dismissed via returned fn.
 * @returns {function} dismiss() — call to remove the pill early.
 */
export function showActivityPill(msg, type = 'sync', persistent = false) {
  // Check granular settings
  const settingKey = type === 'bio' ? 'ds_show_pill_bio' : 'ds_show_pill_sync';
  if (localStorage.getItem(settingKey) === 'false') return () => {};

  const container = document.getElementById('activity-pill-container');
  if (!container) return () => {};

  const pill = document.createElement('div');
  pill.className = `activity-pill pill-type-${type}`;
  pill.innerHTML = `<span class="pill-icon">${PILL_ICONS[type] || '●'}</span><span class="pill-text">${msg}</span>`;
  container.appendChild(pill);
  requestAnimationFrame(() => pill.classList.add('show'));

  const dismiss = () => {
    pill.classList.add('leaving');
    pill.classList.remove('show');
    setTimeout(() => pill.remove(), 250);
  };

  if (!persistent) setTimeout(dismiss, 4000);
  return dismiss;
}

// Custom Modals
export function showPrompt(message, defaultValue = '') {
  return new Promise(resolve => {
    const modal = $('prompt-modal');
    $('prompt-title').textContent = message;
    const input = $('prompt-input');
    input.value = defaultValue;
    modal.classList.add('open');
    input.focus();

    function close(val) {
      modal.classList.remove('open');
      $('prompt-btn-ok').onclick = null;
      $('prompt-btn-cancel').onclick = null;
      input.onkeydown = null;
      resolve(val);
    }

    $('prompt-btn-ok').onclick = () => close(input.value);
    $('prompt-btn-cancel').onclick = () => close(null);
    input.onkeydown = (e) => {
      if (e.key === 'Enter') close(input.value);
      if (e.key === 'Escape') close(null);
    };
  });
}

export function showConfirm(message) {
  return new Promise(resolve => {
    const modal = $('confirm-modal');
    $('confirm-title').textContent = message;
    modal.classList.add('open');

    function close(val) {
      modal.classList.remove('open');
      $('confirm-btn-ok').onclick = null;
      $('confirm-btn-cancel').onclick = null;
      resolve(val);
    }

    $('confirm-btn-ok').onclick = () => close(true);
    $('confirm-btn-cancel').onclick = () => close(false);
  });
}

export function showErrorModal(err) {
  const modal = $('error-modal');
  const text = $('error-modal-text');
  if (!modal || !text) return;
  text.value = typeof err === 'object' ? (err.stack || err.message || JSON.stringify(err)) : String(err);
  modal.classList.add('open');
  modal.querySelector('button').onclick = () => modal.classList.remove('open');
}

export async function fetchBiography(name, type = 'artist', artistName = '') {
  try {
    const apiKey = localStorage.getItem('ds_lastfm_key');
    if (!apiKey) {
      log(`BioFetch: No Last.fm API key found in settings.`, 'warn');
      return null;
    }

    log(`BioFetch: Fetching ${type} "${name}" from Last.fm`);
    
    let url = '';
    if (type === 'artist') {
      url = `https://ws.audioscrobbler.com/2.0/?method=artist.getinfo&artist=${encodeURIComponent(name)}&api_key=${apiKey}&format=json`;
    } else {
      url = `https://ws.audioscrobbler.com/2.0/?method=album.getinfo&album=${encodeURIComponent(name)}&artist=${encodeURIComponent(artistName || 'Unknown Artist')}&api_key=${apiKey}&format=json`;
    }
    
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Last.fm HTTP ${res.status}`);
    
    const data = await res.json();
    if (data.error) throw new Error(data.message);
    
    let bioText = null;
    let coverArt = null;

    if (type === 'artist' && data.artist && data.artist.bio) {
      bioText = data.artist.bio.content;
      // Last.fm doesn't return artist images anymore, fetch from iTunes
      try {
        const itunesRes = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(name)}&entity=musicArtist&limit=1`);
        const itunesData = await itunesRes.json();
        if (itunesData.results && itunesData.results.length > 0) {
          const artistLink = itunesData.results[0].artistLinkUrl;
          if (artistLink) {
             const topAlbumRes = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(name)}&entity=album&limit=1`);
             const topAlbumData = await topAlbumRes.json();
             if (topAlbumData.results && topAlbumData.results.length > 0) {
                 coverArt = topAlbumData.results[0].artworkUrl100.replace('100x100bb', '600x600bb');
             }
          }
        }
      } catch (e) {
        log(`BioFetch: iTunes image fetch failed - ${e.message}`, 'warn');
      }
    } else if (type === 'album' && data.album && data.album.wiki) {
      bioText = data.album.wiki.content;
      if (data.album.image) {
        const img = data.album.image.find(i => i.size === 'extralarge' || i.size === 'mega');
        if (img && img['#text'] && !img['#text'].includes('2a96cbd8')) {
          coverArt = img['#text'];
        }
      }
    }

    if (bioText) {
      // Clean up the generic Last.fm footer
      bioText = bioText.replace(/<a href="https:\/\/www\.last\.fm.* Read more on Last\.fm\./g, '');
      bioText = bioText.trim();
      
      log(`BioFetch: Success for "${name}"`, 'ok');
      return { bio: bioText, img: coverArt };
    }
    
    throw new Error('No biography text returned');
  } catch (e) {
    log(`BioFetch: error for "${name}" — ${e.message}`, 'err');
  }
  return null;
}

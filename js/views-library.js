// ═══════════════════════════════════════════════════════════════
//  VIEWS-LIBRARY.JS — Library list, Search, Song-Select modal
// ═══════════════════════════════════════════════════════════════
import { esc, $, formatTime } from './utils.js';
import { idbGetAllSongs, isAudioCached } from './db.js';
import * as player from './player.js';
import { getSharedFolders } from './config.js';

// ─── Song List (Library View) ────────────────────────────────
let currentRenderId = 0;

export async function renderLibrary(folderIdFilter = null) {
  const renderId = ++currentRenderId;
  const container = $('library-list');
  if (!container) return;

  let songs = await idbGetAllSongs();
  if (renderId !== currentRenderId) return;

  const titleEl = $('library-title');
  const actionsEl = $('library-actions');
  if (titleEl) titleEl.textContent = 'Library';
  if (actionsEl) {
    actionsEl.style.display = 'none';
    actionsEl.innerHTML = '';
  }

  if (folderIdFilter) {
    songs = songs.filter(s => s.folderId === folderIdFilter);
    const folder = getSharedFolders().find(f => f.id === folderIdFilter);
    if (folder) {
      if (titleEl) titleEl.textContent = folder.name || 'Shared Library';
      if (actionsEl) {
        actionsEl.style.display = 'flex';
        actionsEl.innerHTML = `
          <button class="btn-am-play" style="background:var(--bg-lighter);color:var(--text);padding:0.4rem 0.8rem;" onclick="window.__syncSharedLibrary('${folderIdFilter}')"><svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" fill="none" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg> Sync</button>
          <button class="btn-am-play" style="background:var(--bg-lighter);color:var(--text-muted);padding:0.4rem 0.8rem;" onclick="window.__removeSharedLibrary('${folderIdFilter}')"><svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" fill="none" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg> Remove</button>
        `;
      }
    }
  }
  // Filter out songs explicitly excluded from the library, unless viewing a shared folder
  if (!folderIdFilter) {
    songs = songs.filter(s => !s.excludeFromLibrary);
  }
  
  const sortBy = localStorage.getItem('ds_library_sort_by') || 'title';
  const sortDir = localStorage.getItem('ds_library_sort_dir') || 'asc';
  
  songs.sort((a, b) => {
    let cmp = 0;
    if (sortBy === 'title') cmp = (a.title || a.fileName || '').localeCompare(b.title || b.fileName || '');
    else if (sortBy === 'artist') cmp = (a.artist || '').localeCompare(b.artist || '');
    else if (sortBy === 'album') cmp = (a.album || '').localeCompare(b.album || '');
    else if (sortBy === 'duration') cmp = (a.duration || 0) - (b.duration || 0);
    else if (sortBy === 'addedAt') {
      const aTime = a.addedAt ? new Date(a.addedAt).getTime() : 0;
      const bTime = b.addedAt ? new Date(b.addedAt).getTime() : 0;
      cmp = aTime - bTime;
    }
    return sortDir === 'asc' ? cmp : -cmp;
  });

  if (!songs.length) {
    container.innerHTML = '<div class="empty-state">No songs found in this library.</div>';
    if ($('library-count')) $('library-count').textContent = '';
    return;
  }

  if ($('library-count')) $('library-count').textContent = `${songs.length} song${songs.length > 1 ? 's' : ''}`;
  container.innerHTML = '';

  // Table header
  const header = document.createElement('div');
  header.className = 'song-row song-row-header';
  header.innerHTML = `
    <span class="sr-num">#</span>
    <span class="sr-art-space"></span>
    <div class="sr-info">TITLE</div>
    <span class="sr-album">ALBUM</span>
    <span class="sr-like-space"></span>
    <span class="sr-dur">SIZE</span>
    <span class="sr-detail-space"></span>
  `;
  container.appendChild(header);

  const currentSong = player.getCurrentSong();

  for (let i = 0; i < songs.length; i++) {
    if (renderId !== currentRenderId) return; // Abort if a new render has started
    const song = songs[i];
    const isActive = currentSong && song.fileId === currentSong.fileId;
    const cached = await isAudioCached(song.fileId);

    const el = document.createElement('div');
    el.className = 'song-row' + (isActive ? ' active' : '');
    el.dataset.fileId = song.fileId;
    el.onclick = () => { player.setSongsList(songs); player.playSong(song); };

    const artHtml = song.coverArt
      ? `<img class="sr-art" src="${song.coverArt}" alt="" loading="lazy" />`
      : `<div class="sr-art sr-art-placeholder">♪</div>`;

    let durText = '--:--';
    if (song.duration) durText = formatTime(song.duration);
    else if (song.size) durText = formatTime(song.size / 16384);

    const likeHtml = `<button class="sr-like-btn ${song.liked ? 'liked' : ''}" onclick="event.stopPropagation(); window.__toggleLikeId('${song.fileId}')"><svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg></button>`;

    el.innerHTML = `
      <span class="sr-num">${isActive ? '<span class="playing-icon">▶</span>' : i + 1}</span>
      ${artHtml}
      <div class="sr-info">
        <div class="sr-title-text">${esc(song.title || song.fileName || 'Unknown Title')}${song._dupCount ? ` <span style="font-size:0.7rem;color:var(--text-muted);background:var(--bg-lighter);padding:0 4px;border-radius:4px;margin-left:4px;">(+${song._dupCount})</span>` : ''}</div>
        <div class="sr-artist-text">${esc(song.artist || 'Unknown Artist')}</div>
      </div>
      <span class="sr-album">${esc(song.album || '')}</span>
      ${likeHtml}
      <span class="sr-dur">${cached ? '<span class="cached-dot">●</span>' : ''}${durText}</span>
      <button class="sr-queue-btn" onclick="event.stopPropagation(); window.__addToQueue('${song.fileId}')" title="Add to Queue">
        <svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </button>
      <button class="sr-menu-btn" onclick="event.stopPropagation(); window.__showMenu(event, '${song.fileId}')" title="More options">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="2" fill="currentColor" stroke="none"/></svg>
      </button>`;
    container.appendChild(el);
  }
}

// ─── Downloads View ──────────────────────────────────────────
export async function renderDownloads() {
  const container = $('downloads-list');
  if (!container) return;

  const { getOfflineCachedIds, removeOfflineAudio } = await import('./db.js');
  const offlineIds = await getOfflineCachedIds();
  const allSongs = await idbGetAllSongs();
  
  const downloadedSongs = allSongs.filter(s => offlineIds.includes(s.fileId));
  downloadedSongs.sort((a, b) => a.title.localeCompare(b.title));

  if (!downloadedSongs.length) {
    container.innerHTML = '<div class="empty-state">No downloaded songs for offline use.</div>';
    if ($('downloads-count')) $('downloads-count').textContent = '';
    return;
  }

  if ($('downloads-count')) $('downloads-count').textContent = `${downloadedSongs.length} song${downloadedSongs.length > 1 ? 's' : ''}`;
  container.innerHTML = '';
  
  // Expose delete to window so inline onclick can use it
  window.__removeDownload = async (e, id) => {
    e.stopPropagation();
    await removeOfflineAudio(id);
    import('./utils.js').then(({ emit, showToast }) => { 
      showToast('Removed from downloads');
      emit('ds:downloads-updated');
    });
  };

  for (let i = 0; i < downloadedSongs.length; i++) {
    const song = downloadedSongs[i];
    const el = document.createElement('div');
    el.className = 'song-row';
    el.dataset.fileId = song.fileId;
    el.onclick = () => { player.setSongsList(downloadedSongs); player.playSong(song); };

    const artHtml = song.coverArt 
      ? `<img class="sr-art" src="${song.coverArt}" alt="" loading="lazy" />`
      : `<div class="sr-art sr-art-placeholder">♪</div>`;

    el.innerHTML = `
      <span class="sr-num">${i + 1}</span>
      ${artHtml}
      <div class="sr-info">
        <div class="sr-title-text">${esc(song.title || song.fileName || 'Unknown Title')} <span style="font-size:0.7rem;color:var(--accent);background:var(--bg-lighter);padding:0 4px;border-radius:4px;margin-left:4px;">Offline</span></div>
        <div class="sr-artist-text">${esc(song.artist || 'Unknown Artist')}</div>
      </div>
      <span class="sr-album">${esc(song.album || '')}</span>
      <button class="sr-menu-btn" onclick="window.__removeDownload(event, '${song.fileId}')" title="Remove download">
        <svg viewBox="0 0 24 24" stroke="currentColor" fill="none"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
      </button>
      <button class="sr-menu-btn" onclick="event.stopPropagation(); window.__showMenu(event, '${song.fileId}')" title="More options">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="2" fill="currentColor" stroke="none"/></svg>
      </button>`;
    container.appendChild(el);
  }
}

// ─── Search ──────────────────────────────────────────────────
export async function renderSearch(query = '') {
  const container = $('search-results');
  if (!container) return;

  if (!query.trim()) {
    container.innerHTML = '<div class="empty-state">Start typing to search your library…</div>';
    return;
  }

  const songs = await idbGetAllSongs();
  const q = query.toLowerCase();
  const results = songs.filter(s =>
    s.title.toLowerCase().includes(q) ||
    s.artist.toLowerCase().includes(q) ||
    (s.album || '').toLowerCase().includes(q)
  );

  player.setSongsList(results);

  if (!results.length) {
    container.innerHTML = `<div class="empty-state">No results for "${esc(query)}"</div>`;
    return;
  }

  container.innerHTML = '';
  for (let i = 0; i < results.length; i++) {
    const song = results[i];
    const el = document.createElement('div');
    el.className = 'song-row';
    el.dataset.fileId = song.fileId;
    el.onclick = () => { player.setSongsList(results); player.playSong(song); };
    const artHtml = song.coverArt
      ? `<img class="sr-art" src="${song.coverArt}" alt="" loading="lazy" />`
      : `<div class="sr-art sr-art-placeholder">♪</div>`;
    const likeHtml = `<button class="sr-like-btn ${song.liked ? 'liked' : ''}" onclick="event.stopPropagation(); window.__toggleLikeId('${song.fileId}')"><svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg></button>`;

    el.innerHTML = `
      <span class="sr-num">${i + 1}</span>
      ${artHtml}
      <div class="sr-info">
        <div class="sr-title-text">${esc(song.title)}${song._dupCount ? ` <span style="font-size:0.7rem;color:var(--text-muted);background:var(--bg-lighter);padding:0 4px;border-radius:4px;margin-left:4px;">(+${song._dupCount})</span>` : ''}</div>
        <div class="sr-artist-text">${esc(song.artist)}${song.album ? ' · ' + esc(song.album) : ''}</div>
      </div>
      ${likeHtml}
      <button class="sr-queue-btn" onclick="event.stopPropagation(); window.__addToQueue('${song.fileId}')" title="Add to Queue">
        <svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </button>
      <button class="sr-menu-btn" onclick="event.stopPropagation(); window.__showMenu(event, '${song.fileId}')" title="More options">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="2" fill="currentColor" stroke="none"/></svg>
      </button>
      `;
    container.appendChild(el);
  }
}

// ─── Song Select Modal (Bulk Add to Playlist) ────────────────
export async function renderSongSelectList(query = '') {
  const container = document.getElementById('song-select-list');
  if (!container) return;
  const songs = await idbGetAllSongs();
  const lowerQ = query.toLowerCase();

  const filtered = songs.filter(s =>
    !lowerQ ||
    (s.title && s.title.toLowerCase().includes(lowerQ)) ||
    (s.artist && s.artist.toLowerCase().includes(lowerQ)) ||
    (s.album && s.album.toLowerCase().includes(lowerQ))
  );

  const playlist = window.__currentPlaylistForAdd;
  if (!playlist) return;
  const existingIds = new Set(playlist.songs.map(s => s.fileId || s));

  container.innerHTML = '';
  filtered.forEach(song => {
    const el = document.createElement('div');
    el.className = 'queue-item';
    el.style.cursor = 'pointer';
    const isAdded = existingIds.has(song.fileId);
    if (isAdded) el.style.opacity = '0.5';

    el.innerHTML = `
      <div style="flex:1; min-width:0; display:flex; align-items:center; gap:0.5rem;">
        <input type="checkbox" ${isAdded ? 'checked disabled' : ''} style="pointer-events:none;">
        <div style="flex:1; min-width:0;">
          <div class="qi-title">${esc(song.title || song.fileName || 'Unknown Title')}</div>
          <div class="qi-artist">${esc(song.artist || 'Unknown Artist')}</div>
        </div>
      </div>
    `;

    if (!isAdded) {
      el.onclick = () => {
        const cb = el.querySelector('input[type="checkbox"]');
        cb.checked = !cb.checked;
        if (cb.checked) {
          window.__songsToAdd = window.__songsToAdd || new Set();
          window.__songsToAdd.add(song.fileId);
        } else {
          window.__songsToAdd?.delete(song.fileId);
        }
      };
    }

    container.appendChild(el);
  });
}

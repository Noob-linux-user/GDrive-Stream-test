import { $, esc, showToast, log, emit } from '../utils.js';
import * as player from '../player.js';
import { updatePlayerBar } from './player-bar.js';
import { idbGetAllPlaylists, idbPutPlaylist } from '../db.js';

// ═══════════════════════════════════════════════════════════════
//  DETAILS MODAL
// ═══════════════════════════════════════════════════════════════
window.__showDetails = function(fileId) {
  const songs = player.getSongsList();
  const song = songs.find(s => s.fileId === fileId);
  if (!song) return;
  const fields = ['title', 'artist', 'album', 'year', 'disc', 'genre', 'metaSource', 'mimeType', 'size', 'fileName'];
  let html = '';
  if (song.coverArt) html += `<div style="text-align:center"><img src="${song.coverArt}" style="width:140px;height:140px;border-radius:10px;margin-bottom:1rem;object-fit:cover;box-shadow:var(--neo-raised)" /></div>`;
  html += '<div>';
  fields.forEach(f => {
    let val = song[f];
    if (val !== undefined && val !== null && val !== '') {
      if (f === 'size') val = (val / (1024 * 1024)).toFixed(2) + ' MB';
      html += `<div class="details-row"><span class="details-label">${f}</span><span class="details-value">${esc(String(val))}</span></div>`;
    }
  });
  html += '</div>';
  $('modal-body').innerHTML = html;
  $('details-modal').classList.add('open');
};

window.__toggleLikeId = async function(fileId) {
  const songs = player.getSongsList();
  const song = songs.find(s => s.fileId === fileId);
  if (!song) return;
  song.liked = !song.liked;
  const { idbPutSong } = await import('../db.js');
  await idbPutSong(song);
  document.querySelectorAll(`.sr-like-btn[onclick*="${fileId}"]`).forEach(btn => {
    btn.classList.toggle('liked', song.liked);
  });
  const current = player.getCurrentSong();
  if (current && current.fileId === fileId) updatePlayerBar(song);
};

window.__addToQueue = function(fileId) {
  const songs = player.getSongsList();
  let song = songs.find(s => s.fileId === fileId) || player.getQueue().find(s => s.fileId === fileId);
  if (song) { player.addToQueue(song); showToast(`${song.title} added to queue`); }
};

let currentMenuTarget = null;
window.__showMenu = function(e, fileId) {
  e.stopPropagation();
  const menu = $('context-menu');
  currentMenuTarget = fileId;
  menu.style.display = 'block';
  let x = e.clientX, y = e.clientY;
  const rect = menu.getBoundingClientRect();
  if (x + rect.width > window.innerWidth) x = window.innerWidth - rect.width - 10;
  if (y + rect.height > window.innerHeight) y = window.innerHeight - rect.height - 10;
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
};

let currentQueueItemIndex = null;
window.__showQueueMenu = function(e, index) {
  e.stopPropagation();
  const menu = $('queue-context-menu');
  currentQueueItemIndex = index;
  menu.style.display = 'block';
  let x = e.clientX, y = e.clientY;
  const rect = menu.getBoundingClientRect();
  if (x + rect.width > window.innerWidth) x = window.innerWidth - rect.width - 10;
  if (y + rect.height > window.innerHeight) y = window.innerHeight - rect.height - 10;
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
};

document.addEventListener('click', (e) => {
  const menu = $('context-menu');
  if (menu && menu.style.display === 'block' && !e.target.closest('.context-menu')) menu.style.display = 'none';
  const qMenu = $('queue-context-menu');
  if (qMenu && qMenu.style.display === 'block' && !e.target.closest('.context-menu')) qMenu.style.display = 'none';
});

$('cm-play-next').onclick = () => { 
  $('context-menu').style.display = 'none'; 
  if (currentMenuTarget) {
    const songs = player.getSongsList();
    let song = songs.find(s => s.fileId === currentMenuTarget) || player.getQueue().find(s => s.fileId === currentMenuTarget);
    if (song) player.queueNext(song);
  }
};
$('cm-queue').onclick = () => { $('context-menu').style.display = 'none'; if (currentMenuTarget) window.__addToQueue(currentMenuTarget); };
$('cm-details').onclick = () => { $('context-menu').style.display = 'none'; if (currentMenuTarget) window.__showDetails(currentMenuTarget); };
$('cm-playlist').onclick = () => { $('context-menu').style.display = 'none'; if (currentMenuTarget) openPlaylistModal(currentMenuTarget); };

$('qcm-play-next').onclick = () => {
  $('queue-context-menu').style.display = 'none';
  if (currentQueueItemIndex !== null) {
    player.moveInQueue(currentQueueItemIndex, 0);
  }
};
$('qcm-move-bottom').onclick = () => {
  $('queue-context-menu').style.display = 'none';
  if (currentQueueItemIndex !== null) {
    player.moveInQueue(currentQueueItemIndex, player.getQueue().length - 1);
  }
};
$('qcm-remove').onclick = () => {
  $('queue-context-menu').style.display = 'none';
  if (currentQueueItemIndex !== null) {
    player.removeFromQueue(currentQueueItemIndex);
  }
};

$('cm-goto-artist').onclick = async () => { 
  $('context-menu').style.display = 'none'; 
  if (currentMenuTarget) {
    const { idbGetSong } = await import('../db.js');
    const song = await idbGetSong(currentMenuTarget);
    if (song && song.artist && song.artist !== 'Unknown Artist') window.location.hash = `#/artists?q=${encodeURIComponent(song.artist)}`;
    else showToast('No artist data available.');
  }
};
$('cm-goto-album').onclick = async () => { 
  $('context-menu').style.display = 'none'; 
  if (currentMenuTarget) {
    const { idbGetSong } = await import('../db.js');
    const song = await idbGetSong(currentMenuTarget);
    if (song && song.album) window.location.hash = `#/albums?q=${encodeURIComponent(song.album)}`;
    else showToast('No album data available.');
  }
};

$('cm-download').onclick = () => { $('context-menu').style.display = 'none'; if (currentMenuTarget) window.__downloadSong(currentMenuTarget); };
$('cm-refresh-meta').onclick = () => { $('context-menu').style.display = 'none'; if (currentMenuTarget) window.__refreshSingleMeta(currentMenuTarget); };
$('cm-revert-original').onclick = () => { $('context-menu').style.display = 'none'; if (currentMenuTarget) window.__revertOriginalSingle(currentMenuTarget); };
$('cm-edit-meta').onclick = () => { $('context-menu').style.display = 'none'; if (currentMenuTarget) window.__editMeta(currentMenuTarget); };
$('cm-hide-library').onclick = async () => { 
  $('context-menu').style.display = 'none'; 
  if (currentMenuTarget) {
    const { idbGetSong, idbPutSong } = await import('../db.js');
    const song = await idbGetSong(currentMenuTarget);
    if (song) {
      song.excludeFromLibrary = !song.excludeFromLibrary;
      await idbPutSong(song);
      showToast(song.excludeFromLibrary ? 'Hidden from library play' : 'Restored to library play');
      emit('ds:library-updated');
    }
  }
};
$('cm-share').onclick = async () => { 
  $('context-menu').style.display = 'none'; 
  if (!currentMenuTarget) return; 
  const { idbGetSong } = await import('../db.js');
  const song = await idbGetSong(currentMenuTarget);
  if (!song) return;
  const libId = song.isShared ? song.folderId : (await import('../config.js')).getPersonalFolderId();
  if (!libId) { showToast('Unable to share this song.'); return; }
  const link = `${location.protocol}//${location.host}${location.pathname}?song=${song.fileId}&library=${libId}`;
  navigator.clipboard.writeText(link).then(() => showToast('🔗 Song Link Copied!'));
};
window.__downloadSong = async (fileId) => {
  const song = player.getSongsList().find(s => s.fileId === fileId) || await import('../db.js').then(db => db.idbGetSong(fileId));
  if (!song) return;
  showToast('Downloading: ' + song.title);
  try {
    const { cacheOfflineAudio } = await import('../db.js');
    const { getToken } = await import('../auth.js');
    const { API_KEY } = await import('../config.js');
    
    let url = `https://www.googleapis.com/drive/v3/files/${song.fileId}?alt=media`;
    const token = getToken();
    let headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    else url += `&key=${API_KEY}`;
    
    const resp = await fetch(url, { headers });
    if (!resp.ok) throw new Error('Download failed');
    const blob = await resp.blob();
    await cacheOfflineAudio(song.fileId, blob);
    showToast('✓ Downloaded for Offline: ' + song.title);
    import('../utils.js').then(({ emit }) => emit('ds:downloads-updated'));
  } catch (err) {
    showToast('Download error: ' + err.message);
  }
};

window.__refreshSingleMeta = async (fileId) => {
  const { idbGetSong, idbPutSong } = await import('../db.js');
  const song = await idbGetSong(fileId);
  if (!song) return;
  showToast('Fetching metadata for: ' + (song.title || song.fileName));
  
  const { fetchFuzzyMetadata } = await import('../import.js');
  const { parseFilename } = await import('../utils.js');
  
  // Forcefully parse the filename again to clean up "Artist - Title" strings before fetching online
  const fromFile = parseFilename(song.fileName, []);
  if (fromFile.artist !== 'Unknown Artist' && fromFile.title) {
    song.artist = fromFile.artist;
    song.title = fromFile.title;
  }

  const meta = await fetchFuzzyMetadata(song.artist, song.title);
  if (meta) {
    // Only apply fuzzy title/artist if our local ones are still empty after parsing the filename
    if (meta.title && !song.title) song.title = meta.title;
    if (meta.artist && (!song.artist || song.artist === 'Unknown Artist')) song.artist = meta.artist;
    if (meta.album) song.album = meta.album;
    if (meta.coverArt) song.coverArt = meta.coverArt;
    if (meta.year) song.year = meta.year;
    if (meta.track) song.track = meta.track;
    if (meta.genre) song.genre = meta.genre;
    song.metaSource = 'fuzzy';
    await idbPutSong(song);
    showToast('Metadata updated!');
    import('../utils.js').then(({ emit }) => emit('ds:library-updated'));
    if (player.getCurrentSong()?.fileId === song.fileId) updatePlayerBar(song);
  } else {
    showToast('No metadata found online.');
  }
};

window.__revertOriginalSingle = async (fileId) => {
  const { idbGetSong, idbPutSong } = await import('../db.js');
  const { parseFilename } = await import('../utils.js');
  const { readID3Tags } = await import('../import.js');
  
  const song = await idbGetSong(fileId);
  if (!song) return;
  
  showToast('Reading original file from Drive...');
  const id3 = await readID3Tags(song.fileId, song.folderId);
  const fromFile = parseFilename(song.fileName, []);
  
  song.title = id3?.title || fromFile.title || song.fileName;
  song.artist = id3?.artist || (fromFile.artist !== 'Unknown Artist' ? fromFile.artist : 'Unknown Artist');
  song.album = id3?.album || '';
  song.year = id3?.year || '';
  song.track = id3?.track || null;
  song.coverArt = id3?.coverArt || null;
  song.genre = id3?.genre || '';
  song.metaSource = id3?.title ? 'id3 (reverted)' : 'filename (reverted)';
  
  await idbPutSong(song);
  
  const { log } = await import('../utils.js');
  log(`Reverted metadata to original state: ${song.title}`, 'bio');
  showToast('Reverted to original file state.');
  
  import('../utils.js').then(({ emit }) => emit('ds:library-updated'));
  if (player.getCurrentSong()?.fileId === song.fileId) updatePlayerBar(song);
};

window.__editMeta = async (fileId) => {
  const { idbGetSong, idbPutSong } = await import('../db.js');
  const song = await idbGetSong(fileId);
  if (!song) return;
  
  $('edit-meta-title').value = song.title || '';
  $('edit-meta-artist').value = song.artist || '';
  $('edit-meta-album').value = song.album || '';
  $('edit-meta-track').value = song.track || '';
  $('edit-meta-year').value = song.year || '';
  
  const updatePreview = () => {
    const pv = $('edit-meta-cover-preview');
    const ph = $('edit-meta-cover-ph');
    if (song.coverArt) {
      pv.src = song.coverArt;
      pv.style.display = 'block';
      ph.style.display = 'none';
    } else {
      pv.src = '';
      pv.style.display = 'none';
      ph.style.display = 'block';
    }
  };
  
  updatePreview();
  $('edit-meta-modal').classList.add('open');
  
  $('edit-meta-close').onclick = () => $('edit-meta-modal').classList.remove('open');
  
  $('btn-edit-autofill').onclick = async () => {
    const t = $('edit-meta-title').value.trim();
    const a = $('edit-meta-artist').value.trim();
    const al = $('edit-meta-album').value.trim();
    if (!t) { showToast('Please enter a title to search.'); return; }
    showToast('Searching iTunes...');
    const { fetchFuzzyMetadata } = await import('../import.js');
    const meta = await fetchFuzzyMetadata(a, t, al);
    if (meta) {
      if (meta.title) $('edit-meta-title').value = meta.title;
      if (meta.artist && meta.artist !== 'Unknown Artist') $('edit-meta-artist').value = meta.artist;
      if (meta.album) $('edit-meta-album').value = meta.album;
      if (meta.year) $('edit-meta-year').value = meta.year;
      if (meta.track) $('edit-meta-track').value = meta.track;
      if (meta.coverArt) {
        song.coverArt = meta.coverArt; // staged internally
        updatePreview();
      }
      showToast('Found and filled!');
    } else {
      showToast('No matching song found.');
    }
  };

  $('btn-edit-upload-art').onclick = () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { showToast('Image too large (max 2MB).'); return; }
      const reader = new FileReader();
      reader.onload = (ev) => {
        song.coverArt = ev.target.result; // staged internally
        updatePreview();
        showToast('Custom art loaded! Save to apply.');
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };
  
  $('btn-save-meta').onclick = async () => {
    song.title = $('edit-meta-title').value.trim();
    song.artist = $('edit-meta-artist').value.trim();
    song.album = $('edit-meta-album').value.trim();
    song.track = parseInt($('edit-meta-track').value) || null;
    song.year = $('edit-meta-year').value.trim() || null;
    song.metaSource = 'manual';
    
    await idbPutSong(song);
    $('edit-meta-modal').classList.remove('open');
    
    const { log } = await import('../utils.js');
    log(`Manually edited metadata for: ${song.title}`, 'bio');
    showToast('Metadata saved!');
    
    import('../utils.js').then(({ emit }) => emit('ds:library-updated'));
    if (player.getCurrentSong()?.fileId === song.fileId) updatePlayerBar(song);
  };
};



// ═══════════════════════════════════════════════════════════════
//  PLAYLIST MODAL
// ═══════════════════════════════════════════════════════════════
let playlistTargetFileId = null;
async function openPlaylistModal(fileId) {
  playlistTargetFileId = fileId;
  $('playlist-modal').classList.add('open');
  await renderPlaylistModalList();
}
async function renderPlaylistModalList() {
  const list = $('playlist-list-modal');
  list.innerHTML = 'Loading...';
  const playlists = await idbGetAllPlaylists();
  if (!playlists.length) { list.innerHTML = '<div style="font-size:0.85rem;color:var(--text-muted);">No custom playlists yet.</div>'; return; }
  list.innerHTML = playlists.map(pl =>
    `<div class="cm-item" onclick="window.__addToCustomPlaylist(${pl.id})" style="border-radius:var(--radius-sm);margin-bottom:2px;">
      <strong>${esc(pl.name)}</strong> <span style="color:var(--text-muted);font-size:0.75rem;">(${pl.songs.length} songs)</span>
    </div>`
  ).join('');
}
window.__addToCustomPlaylist = async function(playlistId) {
  if (!playlistTargetFileId) return;
  const playlists = await idbGetAllPlaylists();
  const pl = playlists.find(p => p.id === playlistId);
  if (pl) {
    if (!pl.songs.includes(playlistTargetFileId)) {
      pl.songs.push(playlistTargetFileId);
      await idbPutPlaylist(pl);
      showToast(`Added to ${pl.name}`);
      emit('ds:playlists-updated');
    } else { showToast(`Already in ${pl.name}`); }
  }
  $('playlist-modal').classList.remove('open');
};


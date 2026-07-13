// ═══════════════════════════════════════════════════════════════
//  APP.JS — Bootstrap & top-level UI wiring
// ═══════════════════════════════════════════════════════════════
import { applyUpdate } from './sw-register.js';
import './ui/modals.js';
import { toggleQueueDrawer, renderQueueDrawer } from './ui/queue.js';
import { updatePlayerBar, updatePlayIcon } from './ui/player-bar.js';
import { $, on, emit, esc, formatTime, showToast, log, getLogLines, clearLogLines, showPrompt, showConfirm } from './utils.js';
import { idbGetAllSongs, getStorageEstimate, requestPersistence, idbGetAllPlaylists, idbPutPlaylist } from './db.js';
import { initGIS, handleSignIn, handleSignOut, isSignedIn, onCountdownTick } from './auth.js';
import { scanAndImport } from './import.js';
import { uploadFiles } from './upload.js';
import { pullSync, schedulePushSync } from './sync.js';
import { initURLRouting, getPersonalFolderId } from './config.js';
import * as player from './player.js';
import { renderLibrary, renderAlbums, renderArtists, renderSharedLibrariesSidebar } from './library.js';
import { renderHome, renderPlaylists } from './library.js';
import { renderSearch, renderSongSelectList } from './views-library.js';
import { initLyrics } from './lyrics.js';
import { navigate, updateMobileTabs } from './router.js';
import { renderSettings, renderLogBox, applyBrightness, wireThemeControls } from './settings.js';
import { initMobileNavEditor } from './mobile-nav.js';

// ═══════════════════════════════════════════════════════════════
//  EVENT LISTENERS
// ═══════════════════════════════════════════════════════════════
on('ds:song-changed', ({ song }) => {
  updatePlayerBar(song);
  document.querySelectorAll('.song-row').forEach(row => row.classList.toggle('playing', row.dataset.fileId === song.fileId));
  updatePlayIcon(player.getIsPlaying(), false);
  if ($('queue-drawer').classList.contains('open')) renderQueueDrawer();
});
on('ds:queue-changed', () => { if ($('queue-drawer').classList.contains('open')) renderQueueDrawer(); });
on('ds:play-state', ({ playing, loading }) => updatePlayIcon(playing, loading));
on('ds:time-update', ({ current, duration, pct }) => {
  $('seek-bar').value = pct;
  $('time-current').textContent = formatTime(current);
  $('time-total').textContent = formatTime(duration);
  const npSeek = $('np-seek-bar');
  if (npSeek) { npSeek.value = pct; $('np-time-current').textContent = formatTime(current); $('np-time-total').textContent = formatTime(duration); }
});
on('ds:transport-changed', ({ shuffle, repeat }) => {
  $('btn-shuffle').classList.toggle('active-mode', shuffle);
  const repeatBtn = $('btn-repeat');
  repeatBtn.classList.toggle('active-mode', repeat !== 'none');
  repeatBtn.title = repeat === 'one' ? 'Repeat One' : repeat === 'all' ? 'Repeat All' : 'Repeat Off';
  $('np-btn-shuffle')?.classList.toggle('active-mode', shuffle);
  $('np-btn-repeat')?.classList.toggle('active-mode', repeat !== 'none');
});
on('ds:auth-changed', async ({ signedIn }) => {
  if (location.hash === '#/settings' || !location.hash) { renderSettings(); updateMobileTabs(); }
  if (signedIn) { 
    navigate(location.hash);
    await pullSync(); 
    navigate(location.hash); 
    // Automatically scan Drive for new files in the background
    import('./import.js').then(({ scanAndImport }) => scanAndImport());
  }
});
on('ds:import-start', () => {
  $('import-progress-wrap').style.display = 'block';
  const btn = $('btn-import');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg> Syncing...`;
  }
});
on('ds:import-progress', ({ pct, msg }) => { $('import-fill').style.width = pct + '%'; $('import-status').textContent = msg; });
on('ds:import-done', async ({ count, total }) => {
  $('import-status').textContent = `✓ ${count} new songs imported (${total} total in Drive)`;
  const btn = $('btn-import');
  if (btn) {
    btn.disabled = false;
    btn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg> Scan Drive`;
  }
  emit('ds:library-updated');
  schedulePushSync();
});
on('ds:import-error', ({ error }) => {
  $('import-status').textContent = 'Error: ' + error;
  const btn = $('btn-import');
  if (btn) {
    btn.disabled = false;
    btn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg> Scan Drive`;
  }
});
on('ds:log', () => { if ((location.hash || '').replace('#/', '') === 'settings') renderLogBox(); });
on('ds:library-updated', () => {
  const v = (location.hash || '').replace('#/', '') || 'library';
  if (v === 'library') renderLibrary();
  else if (v.startsWith('shared/')) renderLibrary(v.split('/')[1]);
  renderSharedLibrariesSidebar();
  schedulePushSync();
});
on('ds:song-duration-updated', ({ fileId, duration }) => {
  const durText = formatTime(duration);
  document.querySelectorAll(`.song-row[data-file-id="${fileId}"] .sr-dur`).forEach(el => {
    el.innerHTML = el.innerHTML.includes('cached-dot') ? `<span class="cached-dot">●</span>${durText}` : durText;
  });
});
on('ds:playlists-updated', () => {
  const v = (location.hash || '').replace('#/', '') || 'playlists';
  if (v === 'playlists') renderPlaylists();
  schedulePushSync();
});
on('ds:upload-start', () => {
  const wrap = $('upload-progress-wrap'); if (wrap) wrap.style.display = 'block';
  const btn = $('btn-upload'); if (btn) { btn.disabled = true; btn.textContent = '⏳ Uploading…'; }
});
on('ds:upload-progress', ({ current, total, name, pct }) => {
  const fill = $('upload-fill'); const status = $('upload-status');
  if (fill) fill.style.width = pct + '%';
  if (status) status.textContent = `Uploading ${current}/${total}: ${name} (${pct}%)`;
});
on('ds:upload-done', ({ uploaded, total }) => {
  const status = $('upload-status'); if (status) status.textContent = `✓ ${uploaded}/${total} files uploaded.`;
  const btn = $('btn-upload'); if (btn) { btn.disabled = false; btn.textContent = '📤 Upload Music'; }
});

// ═══════════════════════════════════════════════════════════════
//  BOOT
// ═══════════════════════════════════════════════════════════════
function boot() {
  player.init($('audio-el'));
  initLyrics();

  // Transport
  $('btn-play').onclick = () => player.togglePlay();
  $('btn-next').onclick = () => player.playNext();
  $('btn-prev').onclick = () => player.playPrev();
  $('btn-shuffle').onclick = () => player.toggleShuffle();
  $('btn-repeat').onclick = () => player.toggleRepeat();
  $('seek-bar').oninput = (e) => player.seek(e.target.value);
  $('vol-bar').oninput = (e) => player.setVolume(e.target.value);

  // Queue drawer
  $('btn-queue').onclick = () => { $('lyrics-drawer').classList.remove('open'); toggleQueueDrawer(); };
  let deskQueueBtn = $('np-desk-queue-btn');
  if (deskQueueBtn) deskQueueBtn.onclick = () => { $('lyrics-drawer').classList.remove('open'); toggleQueueDrawer(); };
  $('queue-close').onclick = () => $('queue-drawer').classList.remove('open');
  $('btn-clear-queue').onclick = () => player.clearQueue();

  // Lyrics drawer
  $('lyrics-close').onclick = () => $('lyrics-drawer').classList.remove('open');
  $('btn-desktop-lyrics')?.addEventListener('click', (e) => {
    e.stopPropagation(); $('queue-drawer').classList.remove('open'); $('lyrics-drawer').classList.toggle('open');
  });
  
  $('btn-fullscreen')?.addEventListener('click', (e) => {
    e.stopPropagation(); 
    if (player.getCurrentSong()) {
      $('now-playing-full').classList.remove('closing');
      $('now-playing-full').classList.add('open');
      // Auto-switch to Lyrics tab for desktop full screen
      document.querySelectorAll('.np-tab').forEach(t => t.classList.remove('active'));
      const lyricsTab = document.querySelector('.np-tab[data-target="lyrics"]');
      if (lyricsTab) lyricsTab.classList.add('active');
      document.querySelectorAll('.np-view').forEach(v => v.classList.remove('active'));
      document.getElementById('np-view-lyrics').classList.add('active');
      
      // Enter browser fullscreen if available and on desktop
      if (window.innerWidth >= 900 && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(err => console.log('Fullscreen error:', err));
      }
    }
  });

  // Mobile play + like + full-screen
  $('mobile-play-btn')?.addEventListener('click', (e) => { e.stopPropagation(); player.togglePlay(); });
  $('btn-like').onclick = (e) => { e.stopPropagation(); player.toggleLike(); };
  $('np-btn-like').onclick = (e) => { e.stopPropagation(); player.toggleLike(); };
  $('player-bar').addEventListener('click', () => { 
    if (window.innerWidth < 900 && player.getCurrentSong()) {
      $('now-playing-full').classList.remove('closing');
      $('now-playing-full').classList.add('open');
    }
  });
  $('np-close').addEventListener('click', () => {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(err => console.log('Exit fullscreen error:', err));
    }
    $('now-playing-full').classList.add('closing');
    setTimeout(() => {
      $('now-playing-full').classList.remove('open');
      $('now-playing-full').classList.remove('closing');
    }, 300);
  });
  $('np-menu-btn').addEventListener('click', (e) => { const song = player.getCurrentSong(); if (song) window.__showMenu(e, song.fileId); });
  const pbMenuBtn = $('pb-menu-btn');
  if (pbMenuBtn) pbMenuBtn.addEventListener('click', (e) => { const song = player.getCurrentSong(); if (song) window.__showMenu(e, song.fileId); });
  $('np-btn-play').onclick = () => player.togglePlay();
  $('np-btn-next').onclick = () => player.playNext();
  $('np-btn-prev').onclick = () => player.playPrev();
  $('np-btn-shuffle').onclick = () => player.toggleShuffle();
  $('np-btn-repeat').onclick = () => player.toggleRepeat();
  $('np-seek-bar').oninput = (e) => player.seek(e.target.value);

  // Auth & drive
  $('btn-signin').onclick = handleSignIn;
  $('btn-signout').onclick = handleSignOut;
  $('btn-import').onclick = scanAndImport;
  $('btn-refresh-meta').onclick = async () => { const { refreshMetadata } = await import('./import.js'); refreshMetadata(); };
  $('btn-revert-meta')?.addEventListener('click', async () => { const { revertMetadata } = await import('./import.js'); revertMetadata(); });
  $('btn-share-library').onclick = async () => {
    const { getPersonalFolderId, getUserProfile } = await import('./config.js');
    const pid = getPersonalFolderId();
    if (!pid) { showToast('You must upload music first to get a shareable library.'); return; }
    
    const profile = getUserProfile();
    const slug = encodeURIComponent(profile.name.replace(/\s+/g, '-'));
    const shortcode = `${slug}-Library---${pid}`;
    
    navigator.clipboard.writeText(shortcode).then(() => showToast('🔗 Library Code Copied!'));
  };
  const addSharedBtn = $('btn-add-shared');
  if (addSharedBtn) {
    addSharedBtn.onclick = async () => {
      const url = await showPrompt('Paste a Shared Library or Playlist link:');
      if (!url) return;
      try {
        const parsed = new URL(url);
        const lib = parsed.searchParams.get('library');
        const pl = parsed.searchParams.get('playlist');
        if (lib) { window.location.search = '?library=' + lib; }
        else if (pl) { window.location.search = '?playlist=' + pl; }
        else { showToast('Invalid link format.'); }
      } catch(e) {
        // If they just pasted an ID, we don't know if it's a library or playlist, but we can guess library
        if (url.length > 20 && !url.includes('/')) {
           window.location.search = '?library=' + url;
        } else {
           showToast('Please enter a valid link.');
        }
      }
    };
  }


  // Upload button + drag-drop
  $('btn-upload')?.addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file'; input.multiple = true; input.accept = 'audio/*,.mp3,.flac,.wav,.ogg,.m4a,.aac';
    input.onchange = (e) => uploadFiles(e.target.files);
    input.click();
  });
  const main = $('main-content');
  main.addEventListener('dragover', (e) => { e.preventDefault(); main.classList.add('drag-over'); });
  main.addEventListener('dragleave', () => main.classList.remove('drag-over'));
  main.addEventListener('drop', (e) => { e.preventDefault(); main.classList.remove('drag-over'); if (e.dataTransfer.files.length) uploadFiles(e.dataTransfer.files); });

  // Theme
  wireThemeControls(() => player.getCurrentSong());

  // Library Sorting
  const sortSelect = $('library-sort-select');
  const sortDir = $('library-sort-dir');
  if (sortSelect) {
    sortSelect.value = localStorage.getItem('ds_library_sort_by') || 'title';
    sortSelect.addEventListener('change', () => {
      localStorage.setItem('ds_library_sort_by', sortSelect.value);
      emit('ds:library-updated');
    });
  }
  if (sortDir) {
    const isAsc = (localStorage.getItem('ds_library_sort_dir') || 'asc') === 'asc';
    sortDir.textContent = isAsc ? '⬇️' : '⬆️';
    sortDir.addEventListener('click', () => {
      const current = localStorage.getItem('ds_library_sort_dir') || 'asc';
      const next = current === 'asc' ? 'desc' : 'asc';
      localStorage.setItem('ds_library_sort_dir', next);
      sortDir.textContent = next === 'asc' ? '⬇️' : '⬆️';
      emit('ds:library-updated');
    });
  }

  // Search
  $('search-input').addEventListener('input', (e) => renderSearch(e.target.value));

  // Modals
  $('modal-close').onclick = () => $('details-modal').classList.remove('open');
  $('details-modal').onclick = (e) => { if (e.target === $('details-modal')) $('details-modal').classList.remove('open'); };
  $('playlist-modal-close').onclick = () => $('playlist-modal').classList.remove('open');
  $('playlist-modal').onclick = (e) => { if (e.target === $('playlist-modal')) $('playlist-modal').classList.remove('open'); };
  $('btn-create-playlist').onclick = async () => {
    const input = $('new-playlist-name'); const name = input.value.trim();
    if (!name) return;
    await idbPutPlaylist({ id: Date.now(), name, songs: [playlistTargetFileId] });
    input.value = '';
    showToast(`Created playlist ${name}`);
    $('playlist-modal').classList.remove('open');
    emit('ds:playlists-updated');
  };
  $('btn-new-playlist')?.addEventListener('click', async () => {
    const name = await showPrompt('Enter new playlist name:');
    if (!name?.trim()) return;
    const { idbPutPlaylist: put } = await import('./db.js');
    await put({ id: Date.now(), name: name.trim(), songs: [] });
    showToast(`Created playlist ${name}`);
    emit('ds:playlists-updated');
  });
  $('song-select-close')?.addEventListener('click', () => $('song-select-modal').classList.remove('open'));
  $('song-select-modal')?.addEventListener('click', (e) => { if (e.target === $('song-select-modal')) $('song-select-modal').classList.remove('open'); });
  $('song-select-search')?.addEventListener('input', (e) => renderSongSelectList(e.target.value));
  $('btn-song-select-done')?.addEventListener('click', async () => {
    const playlist = window.__currentPlaylistForAdd;
    const songsToAdd = window.__songsToAdd;
    if (playlist && songsToAdd?.size > 0) {
      playlist.songs = playlist.songs.concat(Array.from(songsToAdd));
      const { idbPutPlaylist: put } = await import('./db.js');
      await put(playlist);
      const v = (location.hash || '').replace('#/', '') || 'playlists';
      if (v === 'playlists') renderPlaylists();
      showToast(`Added ${songsToAdd.size} songs to ${playlist.name}`);
    }
    window.__songsToAdd = new Set();
    $('song-select-search').value = '';
    $('song-select-modal').classList.remove('open');
  });

  // Log
  $('btn-clear-log').onclick = () => { clearLogLines(); renderLogBox(); };

  // Update button
  $('btn-check-update')?.addEventListener('click', applyUpdate);


  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); player.togglePlay(); }
    else if (e.code === 'ArrowRight') player.playNext();
    else if (e.code === 'ArrowLeft') player.playPrev();
    else if (e.code === 'KeyM') player.setVolume(player.getVolume() > 0 ? 0 : 100);
  });

  // Token countdown
  onCountdownTick((r) => {
    const mm = String(Math.floor(r / 60000)).padStart(2, '0');
    const ss = String(Math.floor((r % 60000) / 1000)).padStart(2, '0');
    const el = $('token-timer'); if (el) el.textContent = `🔄 ${mm}:${ss}`;
  });

  window.addEventListener('load', initGIS);
  requestPersistence();
  player.restoreState();

  window.addEventListener('resize', () => { if ((location.hash || '').replace('#/', '') === 'settings') updateMobileTabs(); });
  updateMobileTabs();
  renderSharedLibrariesSidebar();
  initMobileNavEditor();
  applyBrightness();
  import('./tint.js').then(({ applyTint }) => applyTint());
  navigate(location.hash || '#/home');
}

// Handle ?library= / ?playlist= URL params
initURLRouting().then(route => {
  if (route) {
    if (route.type === 'library') {
      setTimeout(async () => { 
        const { scanAndImport: s } = await import('./import.js'); 
        await s(route.id); // Targeted sync for the new library only
        
        // Handle deep links after scan
        if (route.song) {
          const { idbGetSong } = await import('./db.js');
          const song = await idbGetSong(route.song);
          if (song) player.playSong(song);
        } else if (route.album) {
          location.hash = '#/albums?id=' + encodeURIComponent(route.album);
        } else if (route.artist) {
          location.hash = '#/artists?id=' + encodeURIComponent(route.artist);
        }
      }, 1000);
    } else if (route.type === 'playlist') {
      setTimeout(async () => { const { importSharedPlaylist } = await import('./import.js'); importSharedPlaylist(route.id); }, 1000);
    }
  }
});

// Global keydown for instant search focus
document.addEventListener('keydown', (e) => {
  // Ignore if already typing in an input, textarea, or contenteditable
  if (['INPUT', 'TEXTAREA'].includes(e.target.tagName) || e.target.isContentEditable) return;
  // Ignore shortcut modifiers
  if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
  
  if (document.getElementById('view-albums')?.classList.contains('active')) {
    const wrap = document.getElementById('album-search-wrap');
    if (wrap && wrap.style.display !== 'none') document.getElementById('album-search-input')?.focus();
  } else if (document.getElementById('view-artists')?.classList.contains('active')) {
    const wrap = document.getElementById('artist-search-wrap');
    if (wrap && wrap.style.display !== 'none') document.getElementById('artist-search-input')?.focus();
  }
});

try {
  boot();
} catch(e) {
  console.error('Critical Boot Error:', e);
  alert('Critical Boot Error: ' + e.message);
}

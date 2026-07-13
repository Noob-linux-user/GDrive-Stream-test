// ═══════════════════════════════════════════════════════════════
//  VIEWS-COLLECTIONS.JS — Albums, Artists, Playlists, Shared
// ═══════════════════════════════════════════════════════════════
import { esc, $, emit, formatTime, showToast, showActivityPill, fetchBiography, showConfirm } from './utils.js';
import { idbGetAllSongs, idbGetAllPlaylists, idbDeletePlaylist } from './db.js';
import { getSharedFolders, removeSharedFolder, getPersonalFolderId } from './config.js';
import * as player from './player.js';

window.__removeSharedLibrary = async function(id) {
  const sure = await showConfirm('Remove this shared library? You will keep the downloaded songs but they will no longer update.');
  if (!sure) return;
  removeSharedFolder(id);
  renderSharedLibrariesSidebar();
  showToast('Shared library removed.');
};

window.__syncSharedLibrary = async function(id) {
  showToast('Syncing library...');
  try {
    const { scanAndImport } = await import('./import.js');
    await scanAndImport(id);
    emit('ds:library-updated'); // trigger UI refresh
    showToast('Library synced successfully!');
  } catch(e) {
    console.error(e);
    showToast('Sync failed: ' + e.message);
  }
};

function setupBioEdit(type, name, textEl, headerImgEl, bgEl, artistName = '') {
  const storageKey = `ds_bio_${type}`;

  const getRecord = () => {
    const data = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return { data, record: data[name.toLowerCase().trim()] || {} };
  };

  const updateDOM = (bio, img) => {
    if (textEl) {
      textEl.innerHTML = '';
      const p = document.createElement('p');
      p.className = 'bio-content';
      p.textContent = bio || 'No biography available.';
      textEl.appendChild(p);

      if (bio && bio.length > 250) {
        const toggle = document.createElement('div');
        toggle.className = 'bio-toggle';
        toggle.textContent = 'Show more';
        toggle.onclick = () => {
          if (p.classList.contains('expanded')) {
            p.classList.remove('expanded');
            toggle.textContent = 'Show more';
          } else {
            p.classList.add('expanded');
            toggle.textContent = 'Show less';
          }
        };
        textEl.appendChild(toggle);
      }
    }
    if (img && headerImgEl) {
      if (headerImgEl.tagName === 'IMG') {
        headerImgEl.src = img;
      } else {
        const newImg = document.createElement('img');
        newImg.className = headerImgEl.className;
        newImg.src = img;
        if (headerImgEl.style.borderRadius) newImg.style.borderRadius = headerImgEl.style.borderRadius;
        headerImgEl.parentNode.replaceChild(newImg, headerImgEl);
        headerImgEl = newImg;
      }
    }
    if (img && bgEl) bgEl.style.backgroundImage = `url('${img}')`;
  };

  // Initial render: use cache if available, else fetch
  const { record: initialRecord } = getRecord();
  if (initialRecord.bio || initialRecord.img) {
    updateDOM(initialRecord.bio, initialRecord.img);
  }

  if (!initialRecord.locked && !initialRecord.bio) {
    const dismiss = showActivityPill(`Bio: ${name}`, 'bio', true);
    fetchBiography(name, type, artistName).then(result => {
      dismiss();
      if (result && result.bio) {
        // Re-read fresh to avoid overwriting concurrent changes
        const { data, record } = getRecord();
        if (!record.bio) {
          const finalImg = result.img || record.img || initialRecord.img;
          data[name.toLowerCase().trim()] = { ...record, bio: result.bio, img: finalImg, locked: false };
          localStorage.setItem(storageKey, JSON.stringify(data));
          updateDOM(result.bio, finalImg);
        }
        showActivityPill(`Got bio: ${name}`, 'ok');
      }
    });
  }

  // Edit button
  const editBtn = document.createElement('button');
  editBtn.className = 'btn btn-sm';
  editBtn.style.cssText = 'margin-top:0.5rem; font-size:0.75rem; padding:0.2rem 0.6rem;';
  editBtn.textContent = '✏️ Edit Bio/Art';
  editBtn.onclick = () => {
    // ALWAYS re-read localStorage fresh — fixes stale closure bug
    const { data: freshData, record: freshRecord } = getRecord();

    const modal = document.getElementById('bio-edit-modal');
    document.getElementById('bio-edit-text').value = freshRecord.bio || '';
    document.getElementById('bio-edit-img').value = freshRecord.img || '';
    document.getElementById('bio-edit-lock').checked = !!freshRecord.locked;

    // Refresh Bio button
    const actionsRow = modal.querySelector('.modal-content > div:last-child');
    let refreshBtn = document.getElementById('btn-bio-refresh');
    if (!refreshBtn) {
      refreshBtn = document.createElement('button');
      refreshBtn.id = 'btn-bio-refresh';
      refreshBtn.className = 'btn';
      refreshBtn.style.marginRight = 'auto';
      refreshBtn.textContent = '🌐 Fetch Last.fm';
      actionsRow.prepend(refreshBtn);
    }
    
    let clearImgBtn = document.getElementById('btn-bio-clear-img');
    if (!clearImgBtn) {
      clearImgBtn = document.createElement('button');
      clearImgBtn.id = 'btn-bio-clear-img';
      clearImgBtn.className = 'btn';
      clearImgBtn.style.marginRight = '0.5rem';
      clearImgBtn.textContent = '❌ Clear Image';
      actionsRow.insertBefore(clearImgBtn, refreshBtn.nextSibling);
    }
    clearImgBtn.onclick = () => {
      document.getElementById('bio-edit-img').value = '';
    };
    refreshBtn.onclick = async () => {
      refreshBtn.disabled = true;
      refreshBtn.textContent = 'Fetching...';
      const result = await fetchBiography(name, type, artistName);
      refreshBtn.disabled = false;
      refreshBtn.textContent = '🌐 Fetch Last.fm';
      if (result && result.bio) {
        document.getElementById('bio-edit-text').value = result.bio;
        if (result.img) document.getElementById('bio-edit-img').value = result.img;
      } else {
        showToast('No Last.fm data found or no API key set.');
      }
    };

    modal.classList.add('open');
    document.getElementById('bio-edit-close').onclick =
      document.getElementById('btn-bio-cancel').onclick = () => modal.classList.remove('open');

    document.getElementById('btn-bio-save').onclick = () => {
      const newBio = document.getElementById('bio-edit-text').value.trim();
      const newImg = document.getElementById('bio-edit-img').value.trim();
      const locked = document.getElementById('bio-edit-lock').checked;

      // Re-read again to merge cleanly
      const { data: latestData } = getRecord();
      latestData[name.toLowerCase().trim()] = { bio: newBio, img: newImg, locked };
      localStorage.setItem(storageKey, JSON.stringify(latestData));

      updateDOM(newBio, newImg);
      modal.classList.remove('open');
      showActivityPill('Bio saved & syncing…', 'sync', false);
      import('./sync.js').then(m => m.schedulePushSync());
      if (type === 'artist') renderArtists();
    };
  };

  if (textEl) textEl.parentNode.insertBefore(editBtn, textEl.nextSibling);
}

// ─── Shared Libraries Sidebar ─────────────────────────────────
export function renderSharedLibrariesSidebar() {
  const folders = getSharedFolders();
  let htmlDesktop = '';
  let htmlMobile = '';
  
  for (const folder of folders) {
    const icon = '<svg viewBox="0 0 24 24" stroke="currentColor" fill="none"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
    const syncIcon = '<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" fill="none" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>';
    const name = esc(folder.name || 'Shared Library');
    
    // Desktop sidebar
    htmlDesktop += `<div class="nav-item" style="display:flex; justify-content:space-between; align-items:center; cursor:pointer;" onclick="location.hash='#/shared/${folder.id}'" data-view="shared-${folder.id}">
      <div style="display:flex; align-items:center; gap:0.75rem; flex:1; min-width:0; overflow:hidden;">
        ${icon} <span style="white-space:nowrap; text-overflow:ellipsis; overflow:hidden;">${name}</span>
      </div>
    </div>`;
    
    // Mobile more menu
    htmlMobile += `<div class="mm-item" style="justify-content:space-between;" onclick="document.getElementById('mobile-more-menu').classList.remove('open'); location.hash='#/shared/${folder.id}';" data-view="shared-${folder.id}">
      <div style="display:flex; align-items:center; gap:1rem; flex:1;">
        ${icon} ${name}
      </div>
    </div>`;
  }
  
  const container = $('shared-libraries-container');
  if (container) container.innerHTML = htmlDesktop;
  
  const mobileContainer = $('mm-shared-libraries-list');
  if (mobileContainer) mobileContainer.innerHTML = htmlMobile;
}

// ─── Albums View ──────────────────────────────────────────────
let currentAlbumRenderId = 0;
export async function renderAlbums() {
  const renderId = ++currentAlbumRenderId;
  const grid = $('albums-grid');
  if (!grid) return;
  $('albums-list').style.display = 'none';
  if ($('album-search-wrap')) $('album-search-wrap').style.display = 'block';
  grid.style.display = '';

  const songs = await idbGetAllSongs();
  if (renderId !== currentAlbumRenderId) return;

  const albumMap = new Map();
  for (const s of songs) {
    let key = s.album || 'Unknown Album';
    key = key.replace(/\s*[\[\(]?(Deluxe|Remastered|Bonus Track|Special|Expanded)\s*(Edition|Version)?[\]\)]?/gi, '').trim();
    if (!albumMap.has(key)) albumMap.set(key, { name: key, artist: s.artist, year: s.year, coverArt: s.coverArt, songs: [] });
    const album = albumMap.get(key);
    album.songs.push(s);
    if (!album.coverArt && s.coverArt) album.coverArt = s.coverArt;
  }

  const albums = Array.from(albumMap.values()).sort((a, b) => b.songs.length - a.songs.length || a.name.localeCompare(b.name));
  
  const hashObj = new URLSearchParams((window.location.hash || '').split('?')[1] || '');
  if (hashObj.has('q')) {
    const q = hashObj.get('q').toLowerCase();
    const match = albums.find(a => a.name.toLowerCase() === q);
    if (match) {
      showAlbumSongs(match);
      return;
    }
  }

  $('albums-count').textContent = `${albums.length} album${albums.length > 1 ? 's' : ''}`;

  if (!albums.length) { grid.innerHTML = '<div class="empty-state">No albums found.</div>'; return; }

  grid.innerHTML = '';
  for (const album of albums) {
    const el = document.createElement('div');
    el.className = 'album-card';
    el.onclick = () => showAlbumSongs(album);
    const artHtml = album.coverArt
      ? `<img class="ac-art" src="${album.coverArt}" alt="" loading="lazy" />`
      : `<div class="ac-art ac-art-placeholder">💿</div>`;
    el.innerHTML = `
      <div class="ac-art-wrap">${artHtml}<div class="ac-overlay"><button class="ac-play-btn"><svg viewBox="0 0 24 24"><polygon points="5,3 19,12 5,21" fill="currentColor"/></svg></button></div></div>
      <div class="ac-name">${esc(album.name)}</div>
      <div class="ac-meta">${esc(album.artist || '')}${album.year ? ' · ' + album.year : ''} · ${album.songs.length} tracks</div>`;
    el.querySelector('.ac-play-btn').onclick = (e) => {
      e.stopPropagation();
      album.songs.sort((a, b) => (a.disc || 0) - (b.disc || 0) || (a.track || 0) - (b.track || 0));
      if (player.getCurrentSong()?.fileId === album.songs[0].fileId) player.togglePlay();
      else { player.setSongsList(album.songs); player.playSong(album.songs[0]); }
    };
    el.dataset.fileId = album.songs[0].fileId;
    grid.appendChild(el);
  }

  const searchInput = document.getElementById('album-search-input');
  if (searchInput) {
    searchInput.oninput = (e) => {
      const q = e.target.value.toLowerCase();
      Array.from(grid.children).forEach(el => {
        if (el.classList.contains('empty-state')) return;
        const name = (el.querySelector('.ac-name')?.textContent || '').toLowerCase();
        const artist = (el.querySelector('.ac-meta')?.textContent || '').toLowerCase();
        el.style.display = (name.includes(q) || artist.includes(q)) ? '' : 'none';
      });
    };
  }
}

function makeSongRow(song, index, songList) {
  const likeHtml = `<button class="sr-like-btn ${song.liked ? 'liked' : ''}" onclick="event.stopPropagation(); window.__toggleLikeId('${song.fileId}')"><svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg></button>`;
  let durText = '--:--';
  if (song.duration) durText = formatTime(song.duration);
  else if (song.size) durText = formatTime(song.size / 16384);
  const el = document.createElement('div');
  el.className = 'song-row';
  if (player.getCurrentSong()?.fileId === song.fileId) el.classList.add('playing');
  el.dataset.fileId = song.fileId;
  el.onclick = () => { player.setSongsList(songList); player.playSong(song); };
  el.innerHTML = `
    <span class="sr-num">${song.track || index + 1}</span>
    <div class="sr-info">
      <div class="sr-title-text">${esc(song.title || song.fileName || 'Unknown Title')}${song._dupCount ? ` <span style="font-size:0.7rem;color:var(--text-muted);background:var(--bg-lighter);padding:0 4px;border-radius:4px;margin-left:4px;">(+${song._dupCount})</span>` : ''}</div>
      <div class="sr-artist-text">${esc(song.artist || 'Unknown Artist')}</div>
    </div>
    ${likeHtml}
    <span class="sr-dur">${durText}</span>
    <button class="sr-queue-btn" onclick="event.stopPropagation(); window.__addToQueue('${song.fileId}')" title="Add to Queue">
      <svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
    </button>
    <button class="sr-menu-btn" onclick="event.stopPropagation(); window.__showMenu(event, '${song.fileId}')" title="More options">
      <svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="2" fill="currentColor" stroke="none"/></svg>
    </button>`;
  return el;
}

function showAlbumSongs(album) {
  history.pushState({ view: 'album' }, '', `#/albums?id=${encodeURIComponent(album.name)}`);
  $('albums-grid').style.display = 'none';
  if ($('album-search-wrap')) $('album-search-wrap').style.display = 'none';
  const container = $('albums-list');
  container.style.display = 'block';
  container.innerHTML = '';

  const backBtn = document.createElement('button');
  backBtn.className = 'back-btn';
  backBtn.textContent = '← Back to Albums';
  backBtn.onclick = () => { history.pushState(null, '', '#/albums'); renderAlbums(); };
  container.appendChild(backBtn);

  const albumHeader = document.createElement('div');
  albumHeader.className = 'album-detail-header';
  const artHtml = album.coverArt ? `<img class="adh-art" src="${album.coverArt}" alt="" />` : `<div class="adh-art ac-art-placeholder">💿</div>`;
  const bgStyle = album.coverArt ? `background-image: url('${album.coverArt}')` : '';
  albumHeader.innerHTML = `
    <div class="adh-bg-blur" style="${bgStyle}"></div>
    ${artHtml}
    <div class="adh-info">
      <h2>${esc(album.name || 'Unknown Album')}</h2>
      <p>${esc(album.artist || 'Various Artists')}${album.year ? ' · ' + album.year : ''}</p>
      <p class="adh-count">${album.songs.length} tracks</p>
      <div class="adh-actions">
        <button class="btn-am-play" id="album-play-all"><svg viewBox="0 0 24 24"><polygon points="5,3 19,12 5,21"/></svg> Play All</button>
        <button class="btn-am-play" id="album-share" style="background:var(--bg-lighter);color:var(--text);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg> Share</button>
      </div>
    </div>`;
  container.appendChild(albumHeader);

  album.songs.sort((a, b) => {
    const discDiff = (a.disc || 0) - (b.disc || 0);
    if (discDiff !== 0) return discDiff;
    const getTrack = s => { if (s.track) return s.track; const m = (s.fileName || s.title || '').match(/^\s*0*(\d+)/); return m ? parseInt(m[1], 10) : 999; };
    const td = getTrack(a) - getTrack(b);
    return td !== 0 ? td : (a.title || '').localeCompare(b.title || '');
  });

  const trackListContainer = document.createElement('div');
  container.appendChild(trackListContainer);
  for (let i = 0; i < album.songs.length; i++) trackListContainer.appendChild(makeSongRow(album.songs[i], i, album.songs));

  const bioSection = document.createElement('div');
  bioSection.style.cssText = 'margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid var(--border);';
  bioSection.innerHTML = `
    <h3 style="margin-bottom: 0.5rem; font-size: 1.1rem; font-weight: 600;">About the Album</h3>
    <div id="album-bio-text" style="max-width: 800px; line-height: 1.5;">
      <p class="bio-content" style="font-size: 0.9rem; color: var(--text-muted);">Loading info...</p>
    </div>
  `;
  container.appendChild(bioSection);

  const textEl = container.querySelector('#album-bio-text');
  const imgEl = container.querySelector('.adh-art');
  const bgEl = container.querySelector('.adh-bg-blur');
  setupBioEdit('album', album.name, textEl, imgEl, bgEl, album.artist || '');

  const playAllBtn = container.querySelector('#album-play-all');
  if (playAllBtn) playAllBtn.onclick = () => { player.setSongsList(album.songs); player.playSong(album.songs[0]); };

  const shareBtn = container.querySelector('#album-share');
  if (shareBtn) shareBtn.onclick = async () => {
    const song = album.songs[0];
    const libId = song.isShared ? song.folderId : getPersonalFolderId();
    if (!libId) return showToast('Unable to share.');
    const link = `${location.protocol}//${location.host}${location.pathname}?album=${encodeURIComponent(album.name)}&library=${libId}`;
    navigator.clipboard.writeText(link).then(() => showToast('🔗 Album Link Copied!'));
  };
}

// ─── Playlists View ───────────────────────────────────────────
let currentPlaylistRenderId = 0;
export async function renderPlaylists() {
  const renderId = ++currentPlaylistRenderId;
  const container = $('playlists-grid');
  if (!container) return;

  const songs = await idbGetAllSongs();
  if (renderId !== currentPlaylistRenderId) return;

  const likedSongs = songs.filter(s => s.liked);
  $('playlists-grid').style.display = 'grid';
  const listContainer = $('playlists-list');
  if (listContainer) listContainer.style.display = 'none';
  container.innerHTML = '';

  // Liked Songs card
  const likedEl = document.createElement('div');
  likedEl.className = 'album-card';
  likedEl.onclick = () => { if (likedSongs.length) showPlaylistSongs({ id: 'liked', name: 'Liked Songs', artist: 'You', coverArt: null, songs: likedSongs }); };
  likedEl.innerHTML = `<div class="ac-art ac-art-placeholder" style="background:linear-gradient(135deg,var(--accent),var(--accent-dim));color:white;"><svg viewBox="0 0 24 24" fill="currentColor" stroke="none" style="width:48px;height:48px;"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg></div><div class="ac-name">Liked Songs</div><div class="ac-meta">${likedSongs.length} tracks</div>`;
  container.appendChild(likedEl);

  const customPlaylists = await idbGetAllPlaylists();
  $('playlists-count').textContent = `${1 + customPlaylists.length} playlists`;

  customPlaylists.forEach(pl => {
    const plSongs = pl.songs.map(id => songs.find(s => s.fileId === id)).filter(Boolean);
    const card = document.createElement('div');
    card.className = 'album-card';
    card.onclick = () => showPlaylistSongs({ id: pl.id, name: pl.name, artist: 'You', coverArt: pl.coverArt, songs: plSongs });
    const artSongs = plSongs.filter(s => s.coverArt).slice(0, 4);
    let artHtml = '';
    if (pl.coverArt) artHtml = `<img src="${pl.coverArt}" class="ac-art">`;
    else if (artSongs.length >= 4) artHtml = `<div class="ac-art" style="display:grid;grid-template-columns:1fr 1fr;gap:0;">${artSongs.map(s => `<img src="${s.coverArt}" style="width:100%;height:100%;object-fit:cover;">`).join('')}</div>`;
    else if (artSongs.length > 0) artHtml = `<img src="${artSongs[0].coverArt}" class="ac-art">`;
    else artHtml = `<div class="ac-art ac-art-placeholder">🎵</div>`;
    card.innerHTML = `${artHtml}<div class="ac-name">${esc(pl.name)}</div><div class="ac-meta">${plSongs.length} tracks</div>`;
    container.appendChild(card);
  });
}

function showPlaylistSongs(playlist) {
  history.pushState({ view: 'playlist' }, '', `#/playlists?id=${encodeURIComponent(playlist.id)}`);
  ++currentPlaylistRenderId;
  $('playlists-grid').style.display = 'none';
  const container = $('playlists-list');
  container.style.display = 'block';
  container.innerHTML = '';

  const backBtn = document.createElement('button');
  backBtn.className = 'back-btn';
  backBtn.textContent = '← Back to Playlists';
  backBtn.onclick = () => { history.pushState(null, '', '#/playlists'); renderPlaylists(); };
  container.appendChild(backBtn);

  const isLiked = playlist.id === 'liked';
  const artSongs = playlist.songs.filter(s => s.coverArt).slice(0, 4);
  let artHtml = '', bgHtml = `<div class="adh-bg-blur"></div>`;
  if (isLiked) {
    artHtml = `<div class="adh-art ac-art-placeholder" style="background:linear-gradient(135deg,var(--accent),var(--accent-dim));color:white;"><svg viewBox="0 0 24 24" fill="currentColor" stroke="none" style="width:48px;height:48px;"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg></div>`;
  } else if (playlist.coverArt) {
    artHtml = `<img src="${playlist.coverArt}" class="adh-art pl-art-img" style="cursor:pointer;" title="Click to change image">`;
    bgHtml = `<div class="adh-bg-blur" style="background-image:url('${playlist.coverArt}');"></div>`;
  } else if (artSongs.length >= 4) {
    artHtml = `<div class="adh-art pl-art-img" style="cursor:pointer;display:grid;grid-template-columns:1fr 1fr;gap:0;" title="Click to change image">${artSongs.map(s => `<img src="${s.coverArt}" style="width:100%;height:100%;object-fit:cover;">`).join('')}</div>`;
    bgHtml = `<div class="adh-bg-blur" style="background-image:url('${artSongs[0].coverArt}');"></div>`;
  } else if (artSongs.length > 0) {
    artHtml = `<img src="${artSongs[0].coverArt}" class="adh-art pl-art-img" style="cursor:pointer;" title="Click to change image">`;
    bgHtml = `<div class="adh-bg-blur" style="background-image:url('${artSongs[0].coverArt}');"></div>`;
  } else {
    artHtml = `<div class="adh-art ac-art-placeholder pl-art-img" style="background:var(--bg-raised);cursor:pointer;">🎵</div>`;
  }

  const notLiked = playlist.id !== 'liked';
  const header = document.createElement('div');
  header.className = 'album-detail-header';
  header.innerHTML = `
    ${bgHtml}${artHtml}
    <div class="adh-info">
      <h2>${esc(playlist.name || 'Unknown Playlist')}</h2>
      <p>Custom Playlist</p>
      <p class="adh-count">${playlist.songs.length} tracks</p>
      <div class="adh-actions">
        <button class="btn-am-play" id="pl-play-all"><svg viewBox="0 0 24 24"><polygon points="5,3 19,12 5,21"/></svg> Play All</button>
        ${notLiked ? '<button class="btn-am-play" id="pl-add-more" style="background:var(--bg-deep);color:var(--text);">➕ Add More</button>' : ''}
        <button class="btn-am-play" id="pl-share" style="background:var(--bg-deep);color:var(--accent);">🔗 Share</button>
        ${notLiked ? '<button class="btn-am-play" id="pl-delete" style="background:var(--bg-deep);color:var(--text);">Delete</button>' : ''}
      </div>
    </div>`;
  container.appendChild(header);

  // Cover art click-to-change
  const artEl = container.querySelector('.pl-art-img');
  if (artEl) {
    artEl.onclick = () => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = 'image/*';
      input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) { showToast('Image is too large! Please select an image under 2MB.'); return; }
        const reader = new FileReader();
        reader.onload = (ev) => {
          const img = new Image();
          img.onload = async () => {
            const canvas = document.createElement('canvas');
            const max = 500;
            let w = img.width, h = img.height;
            if (w > h && w > max) { h *= max / w; w = max; } else if (h > max) { w *= max / h; h = max; }
            canvas.width = w; canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
            playlist.coverArt = dataUrl;
            const { idbPutPlaylist } = await import('./db.js');
            await idbPutPlaylist({ id: playlist.id, name: playlist.name, songs: playlist.songs.map(s => s.fileId || s), coverArt: dataUrl });
            showPlaylistSongs(playlist);
            emit('ds:playlists-updated');
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
      };
      input.click();
    };
  }

  const playBtn = container.querySelector('#pl-play-all');
  if (playBtn) playBtn.onclick = () => { player.setSongsList(playlist.songs); player.playSong(playlist.songs[0]); };

  const delBtn = container.querySelector('#pl-delete');
  if (delBtn) delBtn.onclick = async () => {
    const sure = await showConfirm('Delete this playlist?');
    if (!sure) return;
    await idbDeletePlaylist(playlist.id);
    emit('ds:playlists-updated');
    renderPlaylists();
  };

  const addMoreBtn = container.querySelector('#pl-add-more');
  if (addMoreBtn) addMoreBtn.onclick = () => {
    window.__currentPlaylistForAdd = playlist;
    document.getElementById('song-select-modal').classList.add('open');
    import('./views-library.js').then(m => m.renderSongSelectList());
  };

  const shareBtn = container.querySelector('#pl-share');
  if (shareBtn) shareBtn.onclick = async () => {
    shareBtn.disabled = true; shareBtn.innerHTML = '⏳ Uploading...';
    const { uploadPlaylistFile } = await import('./upload.js');
    const fileId = await uploadPlaylistFile(playlist);
    shareBtn.disabled = false; shareBtn.innerHTML = '🔗 Copy Link Again';
    if (fileId) {
      const link = `${location.protocol}//${location.host}${location.pathname}?playlist=${fileId}`;
      navigator.clipboard.writeText(link).then(() => showToast('🔗 Playlist Link Copied!'));
    }
  };

  player.setSongsList(playlist.songs);
  for (let i = 0; i < playlist.songs.length; i++) {
    const el = makeSongRow(playlist.songs[i], i, playlist.songs);
    el.querySelector('.sr-num').textContent = i + 1;
    container.appendChild(el);
  }
}

// ─── Artists View ──────────────────────────────────────────────
export async function renderArtists() {
  const grid = $('artists-grid');
  if (!grid) return;
  $('artists-list').style.display = 'none';
  if ($('artist-search-wrap')) $('artist-search-wrap').style.display = 'block';
  grid.style.display = '';

  const songs = await idbGetAllSongs();
  const artistMap = new Map();
  const customData = JSON.parse(localStorage.getItem('ds_bio_artist') || '{}');

  for (const s of songs) {
    const key = s.artist || 'Unknown Artist';
    const customArt = customData[key.toLowerCase().trim()]?.img || null;
    if (!artistMap.has(key)) artistMap.set(key, { name: key, coverArt: customArt, songs: [], albums: new Set() });
    const artist = artistMap.get(key);
    artist.songs.push(s);
    if (s.album) artist.albums.add(s.album);
    if (!artist.coverArt && s.coverArt) artist.coverArt = s.coverArt;
  }

  const artists = Array.from(artistMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  
  const hashObj = new URLSearchParams((window.location.hash || '').split('?')[1] || '');
  if (hashObj.has('q')) {
    const q = hashObj.get('q').toLowerCase();
    const match = artists.find(a => a.name.toLowerCase() === q);
    if (match) {
      showArtistSongs(match);
      return;
    }
  }

  $('artists-count').textContent = `${artists.length} artist${artists.length > 1 ? 's' : ''}`;

  if (!artists.length) { grid.innerHTML = '<div class="empty-state">No artists found.</div>'; return; }

  grid.innerHTML = '';
  for (const artist of artists) {
    const el = document.createElement('div');
    el.className = 'album-card';
    el.onclick = () => showArtistSongs(artist);
    const artHtml = artist.coverArt
      ? `<img class="ac-art" src="${artist.coverArt}" alt="" loading="lazy" style="border-radius:50%" />`
      : `<div class="ac-art ac-art-placeholder" style="border-radius:50%">🎤</div>`;
    el.innerHTML = `
      <div class="ac-art-wrap" style="border-radius:50%">${artHtml}<div class="ac-overlay" style="border-radius:50%"><button class="ac-play-btn"><svg viewBox="0 0 24 24"><polygon points="5,3 19,12 5,21" fill="currentColor"/></svg></button></div></div>
      <div class="ac-name">${esc(artist.name)}</div>
      <div class="ac-meta">${artist.songs.length} songs · ${artist.albums.size} albums</div>`;
    el.querySelector('.ac-play-btn').onclick = (e) => {
      e.stopPropagation();
      if (player.getCurrentSong()?.fileId === artist.songs[0].fileId) player.togglePlay();
      else { player.setSongsList(artist.songs); player.playSong(artist.songs[0]); }
    };
    el.dataset.fileId = artist.songs[0].fileId;
    grid.appendChild(el);
  }

  const searchInput = document.getElementById('artist-search-input');
  if (searchInput) {
    searchInput.oninput = (e) => {
      const q = e.target.value.toLowerCase();
      Array.from(grid.children).forEach(el => {
        if (el.classList.contains('empty-state')) return;
        const name = (el.querySelector('.ac-name')?.textContent || '').toLowerCase();
        el.style.display = name.includes(q) ? '' : 'none';
      });
    };
  }
}

function showArtistSongs(artist) {
  history.pushState({ view: 'artist' }, '', `#/artists?id=${encodeURIComponent(artist.name)}`);
  $('artists-grid').style.display = 'none';
  if ($('artist-search-wrap')) $('artist-search-wrap').style.display = 'none';
  const container = $('artists-list');
  container.style.display = 'block';
  container.innerHTML = '';

  const backBtn = document.createElement('button');
  backBtn.className = 'back-btn';
  backBtn.textContent = '← Back to Artists';
  backBtn.onclick = () => { history.pushState(null, '', '#/artists'); renderArtists(); };
  container.appendChild(backBtn);

  const artHtml = artist.coverArt ? `<img class="adh-art" src="${artist.coverArt}" alt="" style="border-radius:50%" />` : `<div class="adh-art ac-art-placeholder" style="border-radius:50%">🎤</div>`;
  const bgStyle = artist.coverArt ? `background-image:url('${artist.coverArt}')` : '';
  const header = document.createElement('div');
  header.className = 'album-detail-header';
  header.innerHTML = `
    <div class="adh-bg-blur" style="${bgStyle}"></div>
    ${artHtml}
    <div class="adh-info">
      <h2>${esc(artist.name || 'Unknown Artist')}</h2>
      <p>${artist.songs.length} songs · ${artist.albums.size} albums</p>
      <div class="adh-actions">
        <button class="btn-am-play" id="artist-play-all"><svg viewBox="0 0 24 24"><polygon points="5,3 19,12 5,21"/></svg> Play</button>
        <button class="btn-am-play" id="artist-share" style="background:var(--bg-lighter);color:var(--text);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg> Share</button>
      </div>
    </div>`;
  container.appendChild(header);

  header.querySelector('#artist-play-all').onclick = () => { player.setSongsList(artist.songs); player.playSong(artist.songs[0]); };
  header.querySelector('#artist-share').onclick = async () => {
    const song = artist.songs[0];
    const libId = song.isShared ? song.folderId : getPersonalFolderId();
    if (!libId) return showToast('Unable to share.');
    const link = `${location.protocol}//${location.host}${location.pathname}?artist=${encodeURIComponent(artist.name)}&library=${libId}`;
    navigator.clipboard.writeText(link).then(() => showToast('🔗 Artist Link Copied!'));
  };

  // Edit button will be attached to textEl later, we wait till the bottom

  const albumMap = new Map();
  for (const s of artist.songs) {
    const key = s.album || 'Singles';
    if (!albumMap.has(key)) albumMap.set(key, []);
    albumMap.get(key).push(s);
  }

  for (const [albumName, albumSongs] of albumMap) {
    const label = document.createElement('div');
    label.className = 'queue-section-label';
    label.style.marginTop = '1rem';
    label.textContent = albumName;
    container.appendChild(label);
    albumSongs.sort((a, b) => (a.track || 0) - (b.track || 0));
    for (let i = 0; i < albumSongs.length; i++) {
      const el = makeSongRow(albumSongs[i], i, artist.songs);
      el.querySelector('.sr-num').textContent = albumSongs[i].track || i + 1;
      container.appendChild(el);
    }
  }

  const bioSection = document.createElement('div');
  bioSection.style.cssText = 'margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid var(--border);';
  bioSection.innerHTML = `
    <h3 style="margin-bottom: 0.5rem; font-size: 1.1rem; font-weight: 600;">About the Artist</h3>
    <div id="artist-bio-text" style="max-width: 800px; line-height: 1.5;">
      <p class="bio-content" style="font-size: 0.9rem; color: var(--text-muted);">Loading info...</p>
    </div>
  `;
  container.appendChild(bioSection);

  const textEl = container.querySelector('#artist-bio-text');
  const imgEl = container.querySelector('.adh-art');
  const bgEl = container.querySelector('.adh-bg-blur');
  setupBioEdit('artist', artist.name, textEl, imgEl, bgEl, '');
}

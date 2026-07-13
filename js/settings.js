// ═══════════════════════════════════════════════════════════════
//  SETTINGS.JS — Settings view renderer + theme/brightness logic
// ═══════════════════════════════════════════════════════════════
import { $, log, getLogLines, clearLogLines, showActivityPill, showToast } from './utils.js';
import { getStorageEstimate } from './db.js';
import { isSignedIn } from './auth.js';

export async function renderSettings() {
  const signedIn = isSignedIn();
  const { getUserProfile, setUserProfile } = await import('./config.js');
  const profile = getUserProfile();

  const userNameEl = $('user-name');
  if (userNameEl) {
    if (signedIn) {
      userNameEl.innerText = profile.name || 'Signed in to Google';
      userNameEl.style.color = 'var(--text)';
      $('user-email').innerText = profile.email || 'Securely connected to Drive';
      
      const av = $('user-avatar');
      if (profile.photoUrl) {
        av.innerHTML = `<img src="${profile.photoUrl}" style="width:100%; height:100%; object-fit:cover;">`;
      } else {
        av.innerHTML = '✅';
        av.style.background = 'var(--tint-glow, rgba(29, 185, 84, 0.1))';
        av.style.color = 'var(--accent)';
      }
    } else {
      userNameEl.innerText = 'Not signed in';
      userNameEl.style.color = 'var(--text)';
      $('user-email').innerText = 'Sign in to access your Drive';
      $('user-avatar').innerHTML = '👤';
      $('user-avatar').style.background = 'var(--bg-hover)';
      $('user-avatar').style.color = 'inherit';
    }
  }

  const btnSignin = $('btn-signin');
  if (btnSignin) btnSignin.style.display = signedIn ? 'none' : 'flex';
  const btnSignout = $('btn-signout');
  if (btnSignout) btnSignout.style.display = signedIn ? 'flex' : 'none';
  $('btn-import').disabled = false;
  $('btn-refresh-meta').disabled = false;
  const uploadBtn = $('btn-upload');
  if (uploadBtn) uploadBtn.disabled = !signedIn;
  
  const profileInput = $('profile-name-input');
  const btnSaveProfile = $('btn-save-profile');
  if (profileInput && btnSaveProfile) {
    profileInput.value = profile.name;
    btnSaveProfile.onclick = async () => {
      const newName = profileInput.value.trim() || 'Amlan';
      setUserProfile({ ...profile, name: newName });
      const { showToast } = await import('./utils.js');
      showToast('✓ Profile updated successfully!');
      renderSettings();
    };
  }

  // Accordion Logic
  document.querySelectorAll('.accordion-header').forEach(header => {
    // Remove old listener to prevent duplicates
    const newHeader = header.cloneNode(true);
    header.parentNode.replaceChild(newHeader, header);
    
    newHeader.addEventListener('click', (e) => {
      if (window.innerWidth >= 768) return; // Desktop is always open
      const card = newHeader.closest('.accordion-card');
      card.classList.toggle('open');
    });
  });

  const est = await getStorageEstimate();
  if (est) {
    if ($('storage-info')) $('storage-info').textContent = `💾 ${est.usedMB} MB used / ${est.quotaGB} GB available`;
    if ($('cache-used-amount')) $('cache-used-amount').textContent = `${est.usedMB} MB Used`;
  }

  // --- Cache Manager Logic ---
  const btnViewCache = $('btn-view-cache');
  const btnClearCache = $('btn-clear-cache');
  const cacheModal = $('cache-manager-modal');
  
  if (btnClearCache) {
    btnClearCache.onclick = async () => {
      const { showConfirm, showToast } = await import('./utils.js');
      const yes = await showConfirm('Clear all cached audio? (This will NOT delete your metadata or playlists)');
      if (yes) {
        const { idbClearOfflineCache } = await import('./db.js');
        await idbClearOfflineCache();
        showToast('✓ Audio cache cleared.');
        renderSettings();
      }
    };
  }

  if (btnViewCache && cacheModal) {
    btnViewCache.onclick = async () => {
      cacheModal.classList.add('open');
      const listEl = $('cache-manager-list');
      listEl.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 1rem;">Loading...</div>';
      
      const { idbGetAllSongs, isAudioCached } = await import('./db.js');
      const allSongs = await idbGetAllSongs();
      const cachedSongs = [];
      for (const s of allSongs) {
        if (await isAudioCached(s.fileId)) cachedSongs.push(s);
      }
      
      if (cachedSongs.length === 0) {
        listEl.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 1rem;">No songs cached offline.</div>';
        return;
      }
      
      listEl.innerHTML = '';
      cachedSongs.forEach(song => {
        const row = document.createElement('div');
        row.className = 'song-row';
        row.innerHTML = `
          <div class="sr-info" style="flex:1;">
            <div class="sr-title-text">${song.title || song.fileName}</div>
            <div class="sr-artist-text">${song.artist || 'Unknown'}</div>
          </div>
          <button class="btn btn-danger" style="padding: 0.3rem 0.6rem; font-size: 0.75rem;">Delete</button>
        `;
        row.querySelector('button').onclick = async () => {
          const { idbDeleteAudioCache } = await import('./db.js');
          await idbDeleteAudioCache(song.fileId);
          row.remove();
          renderSettings();
        };
        listEl.appendChild(row);
      });
    };
  }
  
  if ($('cache-manager-close')) {
    $('cache-manager-close').onclick = () => $('cache-manager-modal').classList.remove('open');
  }

  const hideDupsEl = $('setting-hide-dups');
  if (hideDupsEl) {
    hideDupsEl.checked = localStorage.getItem('ds_hide_duplicates') !== 'false';
    hideDupsEl.onchange = (e) => {
      localStorage.setItem('ds_hide_duplicates', e.target.checked ? 'true' : 'false');
      import('./utils.js').then(({ emit }) => emit('ds:library-updated'));
    };
  }

  const forceOnlineEl = $('setting-force-online');
  if (forceOnlineEl) {
    forceOnlineEl.checked = localStorage.getItem('ds_force_online_meta') === 'true';
    forceOnlineEl.onchange = (e) => {
      localStorage.setItem('ds_force_online_meta', e.target.checked ? 'true' : 'false');
    };
  }

  const btnFetchBios = $('btn-fetch-all-bios');
  if (btnFetchBios) {
    btnFetchBios.onclick = async () => {
      btnFetchBios.disabled = true;
      btnFetchBios.textContent = 'Fetching...';
      const { idbGetAllSongs } = await import('./db.js');
      const { fetchBiography } = await import('./utils.js');
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      
      const songs = await idbGetAllSongs();

      // Fix: use Map/Set for proper deduplication (Set<object> doesn't deduplicate)
      const artists = new Set();
      const albumMap = new Map(); // key = album name.toLowerCase(), value = {name, artist}

      songs.forEach(s => {
        if (s.artist && s.artist !== 'Unknown Artist') artists.add(s.artist);
        if (s.album && s.album !== 'Unknown Album') {
          const k = s.album.toLowerCase().trim();
          if (!albumMap.has(k)) albumMap.set(k, { name: s.album, artist: s.artist || '' });
        }
      });

      const artistCache = JSON.parse(localStorage.getItem('ds_bio_artist') || '{}');
      const albumCache  = JSON.parse(localStorage.getItem('ds_bio_album')  || '{}');
      let fetched = 0;
      const totalItems = artists.size + albumMap.size;

      log(`Bio fetch started: ${artists.size} artists, ${albumMap.size} albums`, 'ok');
      const progressPill = showActivityPill(`Fetching 0/${totalItems} bios…`, 'bio', true);
      let done = 0;

      const updatePill = () => {
        // Update text in pill
        const pillText = document.querySelector('#activity-pill-container .pill-type-bio .pill-text');
        if (pillText) pillText.textContent = `Fetching ${done}/${totalItems} bios…`;
      };

      for (const artist of artists) {
        const key = artist.toLowerCase().trim();
        if (!artistCache[key]?.bio) {
          btnFetchBios.textContent = artist;
          log(`Bio: fetching artist "${artist}"`);
          const [result] = await Promise.all([
            fetchBiography(artist, 'artist', ''),
            sleep(800)
          ]);
          if (result && result.bio) {
            artistCache[key] = { ...(artistCache[key] || {}), bio: result.bio, img: result.img || artistCache[key]?.img, locked: false };
            fetched++;
            log(`Bio: got artist bio for "${artist}"`, 'ok');
          } else {
            log(`Bio: no result for artist "${artist}"`, 'warn');
          }
        } else {
          log(`Bio: skip artist "${artist}" (cached)`);
        }
        done++;
        updatePill();
      }

      for (const [, album] of albumMap) {
        const key = album.name.toLowerCase().trim();
        if (!albumCache[key]?.bio) {
          btnFetchBios.textContent = album.name;
          log(`Bio: fetching album "${album.name}"`);
          const [result] = await Promise.all([
            fetchBiography(album.name, 'album', album.artist),
            sleep(800)
          ]);
          if (result && result.bio) {
            albumCache[key] = { ...(albumCache[key] || {}), bio: result.bio, img: result.img || albumCache[key]?.img, locked: false };
            fetched++;
            log(`Bio: got album bio for "${album.name}"`, 'ok');
          } else {
            log(`Bio: no result for album "${album.name}"`, 'warn');
          }
        } else {
          log(`Bio: skip album "${album.name}" (cached)`);
        }
        done++;
        updatePill();
      }

      localStorage.setItem('ds_bio_artist', JSON.stringify(artistCache));
      localStorage.setItem('ds_bio_album',  JSON.stringify(albumCache));

      progressPill();
      import('./sync.js').then(m => m.schedulePushSync());

      btnFetchBios.disabled = false;
      btnFetchBios.textContent = '🔄 Biographies';
      const msg = `Finished! Fetched ${fetched} new biographies.`;
      log(msg, 'ok');
      showToast(msg);
      showActivityPill(msg, 'ok');
    };
  }

  const btnFetchPhotos = $('btn-fetch-all-photos');
  if (btnFetchPhotos) {
    btnFetchPhotos.onclick = async () => {
      btnFetchPhotos.disabled = true;
      btnFetchPhotos.textContent = 'Fetching...';
      const { idbGetAllSongs } = await import('./db.js');
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const songs = await idbGetAllSongs();
      const artists = new Set();
      songs.forEach(s => {
        if (s.artist && s.artist !== 'Unknown Artist') artists.add(s.artist);
      });

      const artistCache = JSON.parse(localStorage.getItem('ds_bio_artist') || '{}');
      let fetched = 0;
      let done = 0;
      const totalItems = artists.size;

      const progressPill = showActivityPill(`Fetching 0/${totalItems} photos…`, 'bio', true);
      const updatePill = () => {
        const pillText = document.querySelector('#activity-pill-container .pill-type-bio .pill-text');
        if (pillText) pillText.textContent = `Fetching ${done}/${totalItems} photos…`;
      };

      for (const artist of artists) {
        const key = artist.toLowerCase().trim();
        const cached = artistCache[key] || {};
        const isPlaceholder = cached.img && cached.img.includes('2a96cbd8');
        
        if (!cached.img || isPlaceholder) {
          btnFetchPhotos.textContent = artist;
          log(`Photo: fetching artist "${artist}" from iTunes`);
          try {
            const itunesRes = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(artist)}&entity=musicArtist&limit=1`);
            const itunesData = await itunesRes.json();
            if (itunesData.results && itunesData.results.length > 0 && itunesData.results[0].artistLinkUrl) {
               const topAlbumRes = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(artist)}&entity=album&limit=1`);
               const topAlbumData = await topAlbumRes.json();
               if (topAlbumData.results && topAlbumData.results.length > 0) {
                   const coverArt = topAlbumData.results[0].artworkUrl100.replace('100x100bb', '600x600bb');
                   artistCache[key] = { ...cached, img: coverArt };
                   fetched++;
                   log(`Photo: got artist photo for "${artist}"`, 'ok');
               }
            }
          } catch (e) {
            log(`Photo: fetch failed for "${artist}" - ${e.message}`, 'warn');
          }
          await sleep(500); // Respect rate limits
        }
        done++;
        updatePill();
      }

      localStorage.setItem('ds_bio_artist', JSON.stringify(artistCache));
      progressPill();
      import('./sync.js').then(m => m.schedulePushSync());

      btnFetchPhotos.disabled = false;
      btnFetchPhotos.textContent = '🖼️ Artist Photos';
      const msg = `Finished! Fetched ${fetched} missing artist photos.`;
      log(msg, 'ok');
      showToast(msg);
      showActivityPill(msg, 'ok');
    };
  }

  const pillSyncEl = $('setting-pill-sync');
  const pillBioEl = $('setting-pill-bio');
  
  if (pillSyncEl && pillBioEl) {
    pillSyncEl.checked = localStorage.getItem('ds_show_pill_sync') !== 'false';
    pillBioEl.checked = localStorage.getItem('ds_show_pill_bio') !== 'false';
    
    pillSyncEl.onchange = e => localStorage.setItem('ds_show_pill_sync', e.target.checked ? 'true' : 'false');
    pillBioEl.onchange = e => localStorage.setItem('ds_show_pill_bio', e.target.checked ? 'true' : 'false');
  }

  const lastfmKeyEl = $('setting-lastfm-key');
  const btnSaveLastfm = $('btn-save-lastfm');
  if (lastfmKeyEl && btnSaveLastfm) {
    lastfmKeyEl.value = localStorage.getItem('ds_lastfm_key') || '';
    btnSaveLastfm.onclick = async () => {
      const key = lastfmKeyEl.value.trim();
      if (!key) {
        localStorage.removeItem('ds_lastfm_key');
        showToast('Last.fm API key removed.');
        return;
      }
      btnSaveLastfm.textContent = 'Verifying...';
      btnSaveLastfm.disabled = true;
      try {
        const res = await fetch(`https://ws.audioscrobbler.com/2.0/?method=artist.search&artist=cher&api_key=${key}&format=json`);
        const data = await res.json();
        if (data.error) throw new Error(data.message);
        localStorage.setItem('ds_lastfm_key', key);
        showToast('API Key verified and saved!');
      } catch (err) {
        showToast('Invalid API Key: ' + err.message);
      } finally {
        btnSaveLastfm.textContent = 'Save';
        btnSaveLastfm.disabled = false;
      }
    };
  }

  const customFolderText = $('current-folder-text');
  if (customFolderText) {
    const pId = localStorage.getItem('ds_personal_folder');
    if (pId) customFolderText.textContent = `ID: ${pId.substring(0, 10)}...`;
    else customFolderText.textContent = 'Default (DriveStream Music)';
  }

  const btnCustomFolder = $('btn-custom-folder');
  if (btnCustomFolder) {
    btnCustomFolder.onclick = async () => {
      const { showPrompt, showToast } = await import('./utils.js');
      const input = await showPrompt('Paste the Google Drive Folder ID you want to use for your music:', '');
      if (input !== null) {
        const id = input.trim();
        if (id) {
          localStorage.setItem('ds_personal_folder', id);
          if (customFolderText) customFolderText.textContent = `ID: ${id.substring(0, 10)}...`;
          showToast('Custom folder saved! Click Sync to import.');
        } else {
          localStorage.removeItem('ds_personal_folder');
          if (customFolderText) customFolderText.textContent = 'Default (DriveStream Music)';
          showToast('Reset to default folder.');
        }
      }
    };
  }

  const cacheLimitEl = $('setting-cache-limit');
  if (cacheLimitEl) {
    const savedLimit = localStorage.getItem('ds_cache_limit') || '1';
    cacheLimitEl.value = savedLimit;
    cacheLimitEl.onchange = (e) => {
      localStorage.setItem('ds_cache_limit', e.target.value);
      import('./db.js').then(({ manageCacheLimit }) => manageCacheLimit());
    };
  }

  renderLogBox();
}

export function renderLogBox() {
  const box = $('log-box');
  if (!box) return;
  box.innerHTML = '';
  for (const entry of getLogLines()) {
    const line = document.createElement('div');
    line.className = 'log-line ' + entry.type;
    line.textContent = `[${entry.time}] ${entry.msg}`;
    box.appendChild(line);
  }
  box.scrollTop = box.scrollHeight;
}

// ─── Theme Brightness ────────────────────────────────────────
export function applyBrightness() {
  const mode = localStorage.getItem('ds_theme_brightness') || 'auto';
  let isLight = false;
  if (mode === 'light') {
    isLight = true;
  } else if (mode === 'auto') {
    isLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  }
  if (isLight) {
    document.documentElement.setAttribute('data-theme', 'light');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

// Watch for system theme changes when set to 'auto'
window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
  if (localStorage.getItem('ds_theme_brightness') === 'auto' || !localStorage.getItem('ds_theme_brightness')) {
    applyBrightness();
  }
});

// ─── Theme Controls Wiring (called from boot) ────────────────
export function wireThemeControls(getCurrentSong) {
  const themeBrightness = $('theme-brightness-select');
  if (themeBrightness) {
    themeBrightness.value = localStorage.getItem('ds_theme_brightness') || 'auto';
    themeBrightness.addEventListener('change', (e) => {
      localStorage.setItem('ds_theme_brightness', e.target.value);
      applyBrightness();
    });
  }

  const themeMode = $('theme-mode-select');
  const themePicker = $('theme-color-picker');
  if (themeMode && themePicker) {
    const currentMode = localStorage.getItem('ds_theme_mode') || 'dynamic';
    themeMode.value = currentMode;
    themePicker.value = localStorage.getItem('ds_theme_color') || '#1db954';
    themePicker.style.display = currentMode === 'custom' ? 'block' : 'none';

    themeMode.addEventListener('change', async (e) => {
      const mode = e.target.value;
      localStorage.setItem('ds_theme_mode', mode);
      themePicker.style.display = mode === 'custom' ? 'block' : 'none';
      const { applyTint } = await import('./tint.js');
      applyTint(getCurrentSong()?.coverArt);
    });

    themePicker.addEventListener('input', async (e) => {
      localStorage.setItem('ds_theme_color', e.target.value);
      if (themeMode.value === 'custom') {
        const { applyTint } = await import('./tint.js');
        applyTint(getCurrentSong()?.coverArt);
      }
    });
  }
}

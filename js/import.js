// ═══════════════════════════════════════════════════════════════
//  IMPORT — Drive scanner + ID3 reader + iTunes fallback
// ═══════════════════════════════════════════════════════════════
import { log, emit, parseFilename } from './utils.js';
import { idbPutSong, idbGetSong, idbGetAllSongs } from './db.js';
import { getToken } from './auth.js';
import { API_KEY, getAllImportFolderIds, getPersonalFolderId } from './config.js';

// ─── ID3 Tag Reader ──────────────────────────────
export function readID3Tags(fileId, folderId) {
  return new Promise(async (resolve) => {
    try {
      const personalId = getPersonalFolderId();
      const token = getToken();
      let url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
      let headers = { Range: 'bytes=0-262143' };
      
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      } else {
        url += `&key=${API_KEY}`;
      }

      const resp = await fetch(url, { headers });
      if (!resp.ok) { resolve(null); return; }
      const buf = await resp.arrayBuffer();
      if (typeof jsmediatags === 'undefined') { resolve(null); return; }

      jsmediatags.read(new Blob([new Uint8Array(buf)]), {
        onSuccess(tag) {
          const t = tag.tags;
          let coverArt = null;
          if (t.picture) {
            const bytes = new Uint8Array(t.picture.data);
            let binary = '';
            for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
            coverArt = `data:${t.picture.format};base64,${btoa(binary)}`;
          }
          resolve({
            title: (t.title || '').trim() || null,
            artist: (t.artist || '').trim() || null,
            album: (t.album || '').trim() || null,
            year: (t.year || '').trim() || null,
            track: t.track || null,
            disc: t.TPOS ? t.TPOS.data : null,
            genre: (t.genre || '').trim() || null,
            coverArt
          });
        },
        onError() { resolve(null); }
      });
    } catch (e) { resolve(null); }
  });
}

export async function fetchFuzzyMetadata(artist, title, album = null) {
  if (!title) return null;
  const isUnknown = !artist || artist === 'Unknown Artist';
  
  // Helper to query iTunes
  const queryItunes = async (searchTerm) => {
    try {
      const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(searchTerm)}&entity=song&limit=1`);
      if (res.ok) {
        const data = await res.json();
        if (data.results && data.results.length > 0) return data.results[0];
      }
    } catch (e) {
      import('./utils.js').then(m => m.log(`iTunes fetch error: ${e.message}`, 'err'));
    }
    return null;
  };

  // 1. iTunes (Best for Cover Art)
  let itunesResult = null;
  const baseTerm = isUnknown ? title : `${artist} ${title}`;
  
  if (album) {
    itunesResult = await queryItunes(`${baseTerm} ${album}`);
  }
  if (!itunesResult) {
    itunesResult = await queryItunes(baseTerm);
  }

  if (itunesResult) {
    const r = itunesResult;
    return {
      title: r.trackName || null,
      artist: r.artistName || null,
      album: r.collectionName || null,
      year: r.releaseDate ? r.releaseDate.substring(0, 4) : null,
      coverArt: r.artworkUrl100 ? r.artworkUrl100.replace('100x100bb', '600x600bb') : null,
      disc: r.discNumber || null,
      track: r.trackNumber || null,
      genre: r.primaryGenreName || null,
      durationMs: r.trackTimeMillis || null,
      source: 'itunes'
    };
  }

  // 2. MusicBrainz (Fuzzy Fallback)
  try {
    const query = isUnknown 
      ? encodeURIComponent(`recording:"${title}"`)
      : encodeURIComponent(`artist:"${artist}" AND recording:"${title}"`);
    const res = await fetch(`https://musicbrainz.org/ws/2/recording/?query=${query}&fmt=json`);
    if (res.ok) {
      const data = await res.json();
      if (data.recordings && data.recordings.length > 0) {
        const r = data.recordings[0];
        const release = r.releases && r.releases.length > 0 ? r.releases[0] : null;
        return {
          title: r.title || null,
          artist: r['artist-credit'] ? r['artist-credit'][0].name : null,
          album: release ? release.title : null,
          year: release && release.date ? release.date.substring(0, 4) : null,
          coverArt: null,
          disc: null,
          track: null,
          genre: null,
          durationMs: r.length || null,
          source: 'musicbrainz'
        };
      }
    }
  } catch (e) {
    import('./utils.js').then(m => m.log(`MusicBrainz fetch error for "${artist} - ${title}": ${e.message}`, 'err'));
  }
  
  return null;
}

// ─── Main Import ─────────────────────────────────
export async function scanAndImport(targetFolderId = null) {
  emit('ds:import-start');

  try {
    const token = getToken();
    let personalId = getPersonalFolderId();
    
    // If logged in but no personal folder is saved, ensure it exists!
    if (token && !personalId) {
      const { ensurePersonalFolder } = await import('./folder.js');
      personalId = await ensurePersonalFolder();
    }
    
    const mimes = ['audio/mpeg', 'audio/flac', 'audio/wav', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/aac'];
    const mimeFilter = mimes.map(m => `mimeType='${m}'`).join(' or ') + " or mimeType contains 'image/'";
    let folderIds = getAllImportFolderIds();
    
    if (personalId && !folderIds.includes(personalId)) {
      folderIds.push(personalId);
    }
    
    // Deduplicate to prevent double-scanning if personal folder is also in shared list
    folderIds = [...new Set(folderIds)];
    
    // Make sure targetFolderId is actually a string and not a PointerEvent from an onclick handler!
    if (targetFolderId && typeof targetFolderId === 'string') {
      folderIds = folderIds.filter(id => id === targetFolderId);
    }
    
    if (!folderIds.length) throw new Error('No folders configured for import.');

    let allFiles = [];
    for (const folderId of folderIds) {
      // If it's the personal folder and we aren't signed in, skip it
      if (folderId === personalId && !token) continue;

      const q = `'${folderId}' in parents and (${mimeFilter}) and trashed=false`;
      let pageToken = '';
      do {
        let url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=nextPageToken,files(id,name,mimeType,size)&pageSize=1000${pageToken ? '&pageToken=' + pageToken : ''}`;
        let headers = {};
        
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        } else {
          url += `&key=${API_KEY}`;
        }

        const resp = await fetch(url, { headers });
        if (!resp.ok) break;
        const data = await resp.json();
        // Tag each file with its source folder
        if (data.files) {
          const filesWithFolder = data.files.map(f => ({ ...f, _folderId: folderId }));
          allFiles = allFiles.concat(filesWithFolder);
        }
        pageToken = data.nextPageToken || '';
      } while (pageToken);
    }

    const audioFiles = allFiles.filter(f => !f.mimeType.startsWith('image/'));
    const imageFiles = allFiles.filter(f => f.mimeType.startsWith('image/'));

    // Process custom images mapping (e.g. "Artist Name.jpg")
    const customArtMap = {};
    for (const img of imageFiles) {
      const baseName = img.name.replace(/\.[^/.]+$/, "").toLowerCase().trim();
      customArtMap[baseName] = `https://drive.google.com/thumbnail?id=${img.id}&sz=w600`;
    }
    localStorage.setItem('ds_custom_art', JSON.stringify(customArtMap));

    log(`Found ${audioFiles.length} audio files and ${imageFiles.length} custom images.`, 'ok');
    if (!audioFiles.length) { emit('ds:import-done', { count: 0, total: 0 }); return; }

    const existingSongs = await idbGetAllSongs();
    const knownArtists = [...new Set(existingSongs.map(s => s.artist).filter(Boolean))];

    let newCount = 0;
    for (let i = 0; i < audioFiles.length; i++) {
      const f = audioFiles[i];
      const pct = Math.round(((i + 1) / audioFiles.length) * 100);

      const existing = await idbGetSong(f.id);
      if (existing) {
        emit('ds:import-progress', { pct, msg: `Skipping: ${existing.title}` });
        continue;
      }

      emit('ds:import-progress', { pct, msg: `Reading tags: ${f.name}` });
      let id3 = await readID3Tags(f.id, f._folderId);
      const fromFile = parseFilename(f.name, knownArtists);

      let title = id3?.title || fromFile.title;
      let artist = id3?.artist || fromFile.artist;
      let album = id3?.album || '';
      let year = id3?.year || '';
      let coverArt = id3?.coverArt || null;
      let metaSource = id3?.title ? 'id3' : 'filename';
      let genre = id3?.genre || '';
      let disc = id3?.disc || '';
      let track = id3?.track || null;

      let duration = null;
      const forceOnline = localStorage.getItem('ds_force_online_meta') === 'true';
      
      // If we are missing key metadata (like cover art, album, or year), let's ask iTunes!
      if (forceOnline || !coverArt || !album || !year) {
        log(`Fetching missing metadata online: ${title}…`);
        const itunes = await fetchFuzzyMetadata(artist, title);
        if (itunes) {
          // STRICT RULE: Only fill in what is MISSING. Never overwrite what we already have!
          title = title ? title : itunes.title;
          artist = (artist && artist !== 'Unknown Artist') ? artist : (itunes.artist || 'Unknown Artist');
          album = album ? album : (itunes.album || '');
          year = year ? year : (itunes.year || '');
          coverArt = coverArt ? coverArt : (itunes.coverArt || null);
          disc = disc ? disc : (itunes.disc || '');
          track = track ? track : (itunes.track || null);
          genre = genre ? genre : (itunes.genre || '');
          duration = duration ? duration : (itunes.durationMs ? itunes.durationMs / 1000 : null);
          
          if (!metaSource.includes('fuzzy')) {
            metaSource = metaSource === 'filename' ? 'fuzzy' : `id3+fuzzy`;
          }
        }
      }

      if (!track) {
        const match = f.name.match(/^\s*0*(\d+)/);
        if (match) track = parseInt(match[1], 10);
      }

      // Since we tagged each file in the scan loop, we can just use f._folderId
      const saveFolderId = f._folderId;

      await idbPutSong({
        fileId: f.id, title, artist, album, year, genre, disc, track, coverArt, metaSource, duration,
        fileName: f.name, mimeType: f.mimeType, size: parseInt(f.size) || 0,
        folderId: saveFolderId, addedAt: new Date().toISOString()
      });
      newCount++;
      emit('ds:import-progress', { pct, msg: `${metaSource === 'id3' ? '🎵' : '📄'} ${title}` });
    }

    log(`✓ ${newCount} new songs imported.`, 'ok');
    emit('ds:import-done', { count: newCount, total: allFiles.length });
  } catch (err) {
    log('Import error: ' + err.message, 'err');
    emit('ds:import-error', { error: err.message });
    const { showErrorModal } = await import('./utils.js');
    showErrorModal(err);
  }
}

export async function refreshMetadata() {
  try {
    const { idbGetAllSongs } = await import('./db.js');
    const songs = await idbGetAllSongs();
    const knownArtists = [...new Set(songs.map(s => s.artist).filter(Boolean))];
    let updatedCount = 0;
    
    emit('ds:import-start');
    
    for (let i = 0; i < songs.length; i++) {
      let s = songs[i];
      let updated = false;
      const pct = Math.round(((i + 1) / songs.length) * 100);
      emit('ds:import-progress', { pct, msg: `Checking metadata: ${s.title}` });

      const forceOnline = localStorage.getItem('ds_force_online_meta') === 'true';
      const needsFuzzy = forceOnline || !s.coverArt || s.artist === 'Unknown Artist' || !s.album || s.album === 'Unknown Album' || !s.track;
      
      if (needsFuzzy) {
        // Fallback 1: Extract from filename
        if (!forceOnline) {
          const fromFile = parseFilename(s.fileName, knownArtists);
          const match = s.fileName.match(/^\s*0*(\d+)/);
          if (match && !s.track) { s.track = parseInt(match[1], 10); updated = true; }
          if (fromFile.artist !== 'Unknown Artist' && s.artist === 'Unknown Artist') {
            s.artist = fromFile.artist; s.title = fromFile.title; updated = true;
          }
        }
        
        // Fallback 2 / Force: Fuzzy API
        if (forceOnline || !s.coverArt || !s.album) {
          const itunes = await fetchFuzzyMetadata(s.artist, s.title);
          if (itunes) {
            if (forceOnline || !s.track) { s.track = itunes.track || s.track; }
            if (forceOnline || !s.disc) { s.disc = itunes.disc || s.disc; }
            if (forceOnline || !s.album) { s.album = itunes.album || s.album; }
            if (forceOnline || !s.coverArt) { s.coverArt = itunes.coverArt || s.coverArt; }
            if (forceOnline || !s.genre) { s.genre = itunes.genre || s.genre; }
            if (forceOnline || !s.duration) { s.duration = (itunes.durationMs ? itunes.durationMs / 1000 : s.duration); }
            if (forceOnline) s.metaSource = `${itunes.source} (forced)`;
            updated = true;
          }
        }
      }

      if (updated) {
        await idbPutSong(s);
        updatedCount++;
        log(`Updated metadata for: ${s.title}`, 'ok');
      }
    }

    log(`✓ Refreshed metadata for ${updatedCount} songs.`, 'ok');
    emit('ds:import-done', { count: updatedCount, total: songs.length });
    emit('ds:library-updated');
  } catch (err) {
    emit('ds:import-error', { error: err.message });
  }
}

// ─── Import Shared Playlist ──────────────────────
export async function importSharedPlaylist(fileId) {
  emit('ds:import-start');
  emit('ds:import-progress', { pct: 10, msg: `Fetching playlist...` });
  
  try {
    const token = getToken();
    const url = token ? 
      `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media` : 
      `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&key=${API_KEY}`;
    const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
    
    const resp = await fetch(url, { headers });
    if (!resp.ok) throw new Error(`Failed to fetch playlist JSON: ${resp.status}`);
    
    const playlist = await resp.json();
    if (!playlist || !playlist.songs || !playlist.name) {
      throw new Error('Invalid playlist file format.');
    }
    
    emit('ds:import-progress', { pct: 50, msg: `Importing ${playlist.songs.length} songs...` });
    
    // We need to add the songs to the local DB if they don't exist
    for (const song of playlist.songs) {
      const existing = await idbGetSong(song.fileId);
      if (!existing) {
        // Since we are fetching a shared playlist, it belongs to the shared folder 
        // We'll just save it as is.
        await idbPutSong({
          ...song,
          addedAt: new Date().toISOString()
        });
      }
    }
    
    // Add the playlist to the local DB
    const { idbPutPlaylist, idbGetPlaylist } = await import('./db.js');
    const newPlaylist = {
      id: Date.now(),
      name: `${playlist.name} (Shared)`,
      songs: playlist.songs.map(s => s.fileId)
    };
    
    await idbPutPlaylist(newPlaylist);
    
    emit('ds:import-progress', { pct: 100, msg: `Playlist imported!` });
    log(`✓ Imported shared playlist: ${playlist.name}`, 'ok');
    
    // Slight delay so user sees 100%
    setTimeout(() => {
      emit('ds:import-done', { count: playlist.songs.length, total: playlist.songs.length });
      emit('ds:playlists-updated');
      emit('ds:library-updated');
      window.location.hash = '#/playlists';
    }, 1000);
    
  } catch (err) {
    log('Playlist import error: ' + err.message, 'err');
    emit('ds:import-error', { error: err.message });
    const { showErrorModal } = await import('./utils.js');
    showErrorModal(err);
  }
}

export async function revertMetadata() {
  const { showPrompt, showToast, parseFilename, emit } = await import('./utils.js');
  const countStr = await showPrompt('How many of the most recently added songs do you want to revert? (Enter "all" for your entire library)');
  if (countStr === null) return;
  
  let limit = parseInt(countStr);
  let revertAll = countStr.trim().toLowerCase() === 'all';
  if (!revertAll && (isNaN(limit) || limit <= 0)) {
    showToast('Invalid number. Revert cancelled.');
    return;
  }
  
  let songs = await idbGetAllSongs();
  
  // Sort by addedAt descending (newest first)
  songs.sort((a, b) => {
    const aTime = a.addedAt ? new Date(a.addedAt).getTime() : 0;
    const bTime = b.addedAt ? new Date(b.addedAt).getTime() : 0;
    return bTime - aTime;
  });
  
  if (!revertAll) {
    songs = songs.slice(0, limit);
  }
  
  let count = 0;
  for (const song of songs) {
    showToast(`Reverting ${song.title}...`);
    const id3 = await readID3Tags(song.fileId, song.folderId);
    const fromFile = parseFilename(song.fileName, []);
    
    let changed = false;
    
    const newTitle = id3?.title || fromFile.title || song.fileName;
    const newArtist = id3?.artist || (fromFile.artist !== 'Unknown Artist' ? fromFile.artist : 'Unknown Artist');
    const newAlbum = id3?.album || '';
    const newYear = id3?.year || '';
    const newCover = id3?.coverArt || null;
    const newTrack = id3?.track || null;
    
    if (song.title !== newTitle || song.artist !== newArtist || song.album !== newAlbum || song.coverArt !== newCover) {
      song.title = newTitle;
      song.artist = newArtist;
      song.album = newAlbum;
      song.year = newYear;
      song.coverArt = newCover;
      song.track = newTrack;
      song.metaSource = id3?.title ? 'id3 (reverted)' : 'filename (reverted)';
      
      await idbPutSong(song);
      count++;
    }
  }
  
  const { log } = await import('./utils.js');
  log(`Bulk reverted metadata for ${count} songs.`, 'bio');
  showToast(`✅ Restored metadata for ${count} songs.`);
  emit('ds:library-updated');
}

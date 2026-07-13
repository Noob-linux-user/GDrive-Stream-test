// ═══════════════════════════════════════════════════════════════
//  VIEWS-HOME.JS — Home view (Recently Added grid)
// ═══════════════════════════════════════════════════════════════
import { esc, $ } from './utils.js';
import { idbGetAllSongs } from './db.js';
import * as player from './player.js';

let recentExpanded = false;
let playedExpanded = false;

export async function renderHome() {
  const containerRecent = $('home-recent');
  const containerPlayed = $('home-played');
  if (!containerRecent || !containerPlayed) return;

  const { getUserProfile } = await import('./config.js');
  const profile = getUserProfile();
  
  // 1. Update Greeting
  const hr = new Date().getHours();
  let greeting = 'Good evening';
  if (hr >= 5 && hr < 12) greeting = 'Good morning';
  else if (hr >= 12 && hr < 17) greeting = 'Good afternoon';
  else if (hr >= 22 || hr < 5) greeting = 'Late night vibes';
  
  const greetingEl = $('home-greeting');
  if (greetingEl) {
    greetingEl.textContent = profile.name && profile.name !== 'Amlan' ? `${greeting}, ${profile.name.split(' ')[0]}` : greeting;
  }

  let songs = await idbGetAllSongs();
  songs = songs.filter(s => !s.excludeFromLibrary);
  if (!songs.length) {
    containerRecent.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><h3>Your Library is Empty</h3><p style="margin-top:0.5rem">Upload music from the Settings page, or click a shared library link to stream music from your friends!</p></div>';
    containerPlayed.innerHTML = '';
    return;
  }

  // Helper to render a song card
  const renderCard = (song) => {
    const el = document.createElement('div');
    el.className = 'album-card';
    el.dataset.fileId = song.fileId;
    el.onclick = () => {
      player.setSongsList(songs);
      player.playSong(song);
    };

    const artHtml = song.coverArt
      ? `<img class="ac-art" src="${song.coverArt}" alt="" loading="lazy" />`
      : `<div class="ac-art ac-art-placeholder">♪</div>`;

    el.innerHTML = `
      <div class="ac-art-wrap">
        ${artHtml}
        <div class="ac-overlay">
          <button class="ac-play-btn">
            <svg viewBox="0 0 24 24"><polygon points="5,3 19,12 5,21" fill="currentColor"/></svg>
          </button>
        </div>
      </div>
      <div class="ac-name">${esc(song.title)}</div>
      <div class="ac-meta">${esc(song.artist || 'Unknown Artist')}</div>`;

    el.querySelector('.ac-play-btn').onclick = (e) => {
      e.stopPropagation();
      if (player.getCurrentSong()?.fileId === song.fileId) {
        player.togglePlay();
      } else {
        player.setSongsList(songs);
        player.playSong(song);
      }
    };
    return el;
  };

  // 2. Render Recently Added
  const addedSongs = [...songs].sort((a, b) => new Date(b.addedAt || 0) - new Date(a.addedAt || 0));
  containerRecent.innerHTML = '';
  addedSongs.slice(0, recentExpanded ? 20 : 10).forEach(s => containerRecent.appendChild(renderCard(s)));
  
  const btnRecent = $('btn-toggle-recent');
  if (btnRecent) {
    btnRecent.textContent = recentExpanded ? 'Show Less' : 'Show More';
    btnRecent.onclick = () => { 
      recentExpanded = !recentExpanded; 
      containerRecent.className = recentExpanded ? 'album-grid scroller-expanded' : 'album-grid scroller-collapsed';
      renderHome(); 
    };
  }

  // 3. Render Recently Played
  const playedSongs = [...songs].filter(s => s.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed);
  containerPlayed.innerHTML = '';
  if (playedSongs.length > 0) {
    playedSongs.slice(0, playedExpanded ? 20 : 10).forEach(s => containerPlayed.appendChild(renderCard(s)));
    containerPlayed.parentElement.style.display = 'block';
  } else {
    containerPlayed.parentElement.style.display = 'none';
  }

  const btnPlayed = $('btn-toggle-played');
  if (btnPlayed) {
    btnPlayed.textContent = playedExpanded ? 'Show Less' : 'Show More';
    btnPlayed.onclick = () => { 
      playedExpanded = !playedExpanded; 
      containerPlayed.className = playedExpanded ? 'album-grid scroller-expanded' : 'album-grid scroller-collapsed';
      renderHome(); 
    };
  }

  // 4. Featured Artist & Album (Of the Day)
  const artistCounts = {};
  const albumCounts = {};
  songs.forEach(s => {
    if (s.artist && s.artist !== 'Unknown Artist') artistCounts[s.artist] = (artistCounts[s.artist] || 0) + 1;
    if (s.album && s.album !== 'Unknown Album') albumCounts[s.album] = (albumCounts[s.album] || 0) + 1;
  });

  const pickOfTheDay = (type, countsObj) => {
    const today = new Date().toISOString().split('T')[0];
    const storageKey = `ds_oftheday_${type}`;
    let history = JSON.parse(localStorage.getItem(storageKey) || '{"history": [], "date": "", "current": ""}');

    if (history.date === today && history.current) return history.current;

    const validItems = Object.keys(countsObj);
    const candidates = validItems.filter(item => countsObj[item] >= 5);
    if (!candidates.length && validItems.length) candidates.push(validItems[0]); 
    if (!candidates.length) return null;

    let available = candidates.filter(item => !history.history.includes(item));
    if (!available.length) available = candidates; 

    // Simple deterministic hash based on date string
    let hash = 0;
    for (let i = 0; i < today.length; i++) hash = Math.imul(31, hash) + today.charCodeAt(i) | 0;
    const selected = available[Math.abs(hash) % available.length];

    history.current = selected;
    history.date = today;
    history.history.unshift(selected);
    if (history.history.length > 2) history.history.length = 2; // 2 day gap
    localStorage.setItem(storageKey, JSON.stringify(history));

    return selected;
  };

  const featuredArtist = pickOfTheDay('artist', artistCounts);
  const featuredAlbum = pickOfTheDay('album', albumCounts);

  const artistEl = $('home-artist');
  if (artistEl && featuredArtist) {
    const artistSongs = songs.filter(s => s.artist === featuredArtist);
    const artSong = artistSongs.find(s => s.coverArt);
    artistEl.innerHTML = `
      ${artSong ? `<img src="${artSong.coverArt}" style="width: 50px; height: 50px; border-radius: 50%; object-fit: cover;">` : `<div style="width:50px;height:50px;border-radius:50%;background:var(--bg-hover);display:flex;align-items:center;justify-content:center;">👤</div>`}
      <div>
        <div style="font-weight: 600; font-size: 1.1rem;">${esc(featuredArtist)}</div>
        <div style="font-size: 0.8rem; color: var(--text-muted);">${artistSongs.length} songs</div>
      </div>
    `;
    artistEl.onclick = () => { window.location.hash = `#/artists?q=${encodeURIComponent(featuredArtist)}`; };
    artistEl.parentElement.style.display = 'block';
  } else if (artistEl) artistEl.parentElement.style.display = 'none';

  const albumEl = $('home-album');
  if (albumEl && featuredAlbum) {
    const albumSongs = songs.filter(s => s.album === featuredAlbum);
    const artSong = albumSongs.find(s => s.coverArt);
    albumEl.innerHTML = `
      ${artSong ? `<img src="${artSong.coverArt}" style="width: 50px; height: 50px; border-radius: 6px; object-fit: cover;">` : `<div style="width:50px;height:50px;border-radius:6px;background:var(--bg-hover);display:flex;align-items:center;justify-content:center;">💿</div>`}
      <div>
        <div style="font-weight: 600; font-size: 1.1rem;">${esc(featuredAlbum)}</div>
        <div style="font-size: 0.8rem; color: var(--text-muted);">${albumSongs.length} tracks</div>
      </div>
    `;
    albumEl.onclick = () => { window.location.hash = `#/albums?q=${encodeURIComponent(featuredAlbum)}`; };
    albumEl.parentElement.style.display = 'block';
  } else if (albumEl) albumEl.parentElement.style.display = 'none';
}

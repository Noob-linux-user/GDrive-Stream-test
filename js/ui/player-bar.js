import { $, esc, formatTime } from '../utils.js';
import * as player from '../player.js';

// ═══════════════════════════════════════════════════════════════
//  PLAYER BAR UI
// ═══════════════════════════════════════════════════════════════
export function updatePlayerBar(song) {
  if (!song) return;
  $('pb-title').textContent = song.title;
  $('pb-artist').textContent = song.artist;
  const artEl = $('pb-art');
  if (song.coverArt) { artEl.src = song.coverArt; artEl.style.display = ''; $('pb-art-ph').style.display = 'none'; }
  else { artEl.style.display = 'none'; $('pb-art-ph').style.display = ''; }
  $('btn-like').classList.toggle('liked', !!song.liked);
  $('np-title').textContent = song.title;
  $('np-artist').textContent = song.artist + (song.album ? ' · ' + song.album : '');
  const npArt = $('np-art');
  const npFull = $('now-playing-full');
  if (song.coverArt) { 
    npArt.src = song.coverArt; npArt.style.display = ''; $('np-art-ph').style.display = 'none'; 
    if (npFull) npFull.style.setProperty('--bg-art', `url('${song.coverArt}')`);
  } else { 
    npArt.style.display = 'none'; $('np-art-ph').style.display = ''; 
    if (npFull) npFull.style.removeProperty('--bg-art');
  }
  $('np-btn-like').classList.toggle('liked', !!song.liked);
}

export function updatePlayIcon(playing, loading = false) {
  const loadSvg = '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="20 30" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.8s" repeatCount="indefinite"/></circle>';
  const pauseSvg = '<rect x="6" y="4" width="4" height="16" fill="currentColor"/><rect x="14" y="4" width="4" height="16" fill="currentColor"/>';
  const playSvg = '<polygon points="5,3 19,12 5,21" fill="currentColor"/>';
  const currentSvg = loading ? loadSvg : (playing ? pauseSvg : playSvg);
  document.querySelectorAll('.play-icon-svg').forEach(el => el.innerHTML = currentSvg);
  const currentSong = player.getCurrentSong();
  document.querySelectorAll('.album-card').forEach(card => {
    const btnSvg = card.querySelector('.ac-play-btn svg');
    if (!btnSvg) return;
    if (currentSong && card.dataset.fileId === currentSong.fileId) { btnSvg.innerHTML = currentSvg; card.classList.add('playing'); }
    else { btnSvg.innerHTML = playSvg; card.classList.remove('playing'); }
  });
}


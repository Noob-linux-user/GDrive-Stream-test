import { $, on, formatTime } from './utils.js';
import * as player from './player.js';

let currentLyrics = []; // Array of { time: seconds, text: string }
let currentPlainLyrics = '';
let lyricOffset = 0; // seconds to offset
let isAutoSync = true;
let lyricsContainers = [];
let lastActiveIndex = -1;

export function initLyrics() {
  lyricsContainers = document.querySelectorAll('.lyrics-container');
  
  // Tab Switching
  document.querySelectorAll('.np-tab').forEach(tab => {
    tab.addEventListener('click', (e) => {
      document.querySelectorAll('.np-tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.np-view').forEach(v => v.classList.remove('active'));
      e.target.classList.add('active');
      const targetId = `np-view-${e.target.dataset.target}`;
      const view = $(targetId);
      if (view) view.classList.add('active');
      
      // If switching to Up Next, render the list
      if (e.target.dataset.target === 'upnext') {
        renderUpNext();
      }
      
      // Scroll to active lyric if lyrics tab is opened
      if (e.target.dataset.target === 'lyrics' && lastActiveIndex >= 0) {
        scrollToLyric(lastActiveIndex);
      }
    });
  });

  // Controls
  document.querySelectorAll('.btn-lyric-mode').forEach(modeBtn => {
    modeBtn.addEventListener('click', (e) => {
      isAutoSync = !isAutoSync;
      document.querySelectorAll('.btn-lyric-mode').forEach(btn => {
        btn.textContent = isAutoSync ? 'Enabled' : 'Disabled';
        btn.classList.toggle('active-mode', isAutoSync);
      });
      if (!isAutoSync) {
        updateActiveLyric(-1);
      } else if (lastActiveIndex >= 0) {
        scrollToLyric(lastActiveIndex);
      }
    });
  });
  
  document.querySelectorAll('.btn-lyric-settings').forEach(settingsBtn => {
    settingsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const menu = settingsBtn.parentElement.querySelector('.lyric-settings-menu');
      if (menu) {
        menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
      }
    });
  });

  document.addEventListener('click', () => {
    document.querySelectorAll('.lyric-settings-menu').forEach(menu => {
      menu.style.display = 'none';
    });
  });
  
  document.querySelectorAll('.lyric-settings-menu').forEach(menu => {
    menu.addEventListener('click', e => e.stopPropagation());
  });

  function updateOffsetUI() {
    document.querySelectorAll('.lyric-offset-display').forEach(d => {
      d.textContent = (lyricOffset > 0 ? '+' : '') + lyricOffset.toFixed(1) + 's';
    });
  }

  document.querySelectorAll('.btn-lyric-back').forEach(btn => {
    btn.addEventListener('click', () => { lyricOffset -= 0.5; updateOffsetUI(); });
  });
  document.querySelectorAll('.btn-lyric-fwd').forEach(btn => {
    btn.addEventListener('click', () => { lyricOffset += 0.5; updateOffsetUI(); });
  });

  document.querySelectorAll('.lyric-source-select').forEach(sourceSelect => {
    sourceSelect.addEventListener('change', (e) => {
      const source = e.target.value;
      // Sync all selects
      document.querySelectorAll('.lyric-source-select').forEach(s => s.value = source);
      const song = player.getCurrentSong();
      if (song) fetchLyrics(song, source);
    });
  });

  // Update lyrics on time change
  on('ds:time-update', ({ current }) => {
    if (!isAutoSync || currentLyrics.length === 0) return;
    const adjustedTime = current + lyricOffset;
    
    // Find current lyric index
    let activeIdx = -1;
    for (let i = 0; i < currentLyrics.length; i++) {
      if (adjustedTime >= currentLyrics[i].time) {
        activeIdx = i;
      } else {
        break;
      }
    }
    
    if (activeIdx !== lastActiveIndex) {
      updateActiveLyric(activeIdx);
    }
  });

  // Fetch lyrics on song change
  on('ds:song-changed', ({ song }) => {
    const selects = document.querySelectorAll('.lyric-source-select');
    const source = selects.length > 0 ? selects[0].value : 'auto';
    fetchLyrics(song, source);
    renderUpNext();
  });
}

function updateActiveLyric(index) {
  lyricsContainers.forEach(container => {
    const lines = container.querySelectorAll('.lyric-line');
    if (lastActiveIndex >= 0 && lines[lastActiveIndex]) {
      lines[lastActiveIndex].classList.remove('active');
    }
    if (index >= 0 && lines[index]) {
      lines[index].classList.add('active');
    }
  });
  if (index >= 0) {
    scrollToLyric(index);
  }
  lastActiveIndex = index;
}

function scrollToLyric(index) {
  lyricsContainers.forEach(container => {
    const lines = container.querySelectorAll('.lyric-line');
    if (lines[index]) {
      const el = lines[index];
      const containerHeight = container.clientHeight;
      const scrollTarget = el.offsetTop - (containerHeight / 2) + (el.clientHeight / 2);
      container.scrollTo({ top: Math.max(0, scrollTarget), behavior: 'smooth' });
    }
  });
}

function parseLRC(lrcText) {
  const lines = lrcText.split('\n');
  const result = [];
  const timeRegex = /\[(\d{2}):(\d{2}\.\d{2})\]/;
  for (const line of lines) {
    const match = line.match(timeRegex);
    if (match) {
      const min = parseInt(match[1], 10);
      const sec = parseFloat(match[2]);
      const time = min * 60 + sec;
      const text = line.replace(timeRegex, '').trim();
      if (text) {
        result.push({ time, text });
      }
    }
  }
  return result;
}

async function fetchLyrics(song, forceSource = 'auto') {
  lyricsContainers.forEach(container => {
    container.innerHTML = '<div class="lyrics-placeholder">Loading lyrics<span class="loading-dots"></span></div>';
  });
  currentLyrics = [];
  currentPlainLyrics = '';
  lyricOffset = 0;
  lastActiveIndex = -1;
  document.querySelectorAll('.lyric-offset-display').forEach(d => {
    d.textContent = '0.0s';
  });

  if (!song.title || !song.artist) {
    lyricsContainers.forEach(c => c.innerHTML = '<div class="lyrics-placeholder">We have to guess these lyrics...</div>');
    return;
  }

  if (song.lyricsData && forceSource === 'auto') {
    if (song.lyricsData.syncedLyrics) {
      currentLyrics = parseLRC(song.lyricsData.syncedLyrics);
      renderLyricsUI();
      return;
    } else if (song.lyricsData.plainLyrics) {
      currentPlainLyrics = song.lyricsData.plainLyrics;
      renderPlainLyricsUI();
      return;
    }
  }

  if (forceSource === 'auto' || forceSource === 'lrclib') {
    try {
    const url = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(song.artist)}&track_name=${encodeURIComponent(song.title)}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (data.syncedLyrics) {
        currentLyrics = parseLRC(data.syncedLyrics);
        renderLyricsUI();
        saveLyricsToSong(song, { syncedLyrics: data.syncedLyrics });
        return;
      } else if (data.plainLyrics) {
        currentPlainLyrics = data.plainLyrics;
        renderPlainLyricsUI();
        saveLyricsToSong(song, { plainLyrics: data.plainLyrics });
        return;
      }
    }
    } catch (e) {
      console.warn('lrclib fetch failed, falling back', e);
    }
  }

  if (forceSource === 'auto' || forceSource === 'ovh') {
    // Backup Provider
    try {
    const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(song.artist)}/${encodeURIComponent(song.title)}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (data.lyrics) {
        currentPlainLyrics = data.lyrics;
        renderPlainLyricsUI();
        saveLyricsToSong(song, { plainLyrics: data.lyrics });
        return;
      }
    }
    } catch (e) {
      console.warn('lyrics.ovh fetch failed', e);
    }
  }

  lyricsContainers.forEach(c => c.innerHTML = '<div class="lyrics-placeholder">No lyrics found. We have to guess these lyrics.</div>');
  lyricsContainers.forEach(c => c.innerHTML = '<div class="lyrics-placeholder">No lyrics found. We have to guess these lyrics.</div>');
}

async function saveLyricsToSong(song, lyricsData) {
  song.lyricsData = lyricsData;
  const { idbPutSong } = await import('./db.js');
  await idbPutSong(song);
}

function renderLyricsUI() {
  lyricsContainers.forEach(container => {
    container.innerHTML = '';
    currentLyrics.forEach((lyric, idx) => {
      const p = document.createElement('p');
      p.className = 'lyric-line';
      p.textContent = lyric.text;
      p.onclick = () => {
        player.seekToTime(Math.max(0, lyric.time - lyricOffset));
      };
      container.appendChild(p);
    });
  });
}

function renderPlainLyricsUI() {
  lyricsContainers.forEach(container => {
    container.innerHTML = '';
    const lines = currentPlainLyrics.split('\n');
    lines.forEach(line => {
      const p = document.createElement('p');
      p.className = 'lyric-line static';
      p.textContent = line.trim() || '\u00A0';
      container.appendChild(p);
    });
  });
}

// ─── UP NEXT QUEUE RENDERER ───
function renderUpNext() {
  const container = $('np-upnext-list');
  if (!container) return;
  const current = player.getCurrentSong();
  const queue = player.getSongsList();
  const manualQ = player.getQueue();
  
  container.innerHTML = '';
  
  if ((!manualQ || manualQ.length === 0) && (!queue || queue.length === 0)) {
    container.innerHTML = '<div style="padding:1rem;color:var(--text-muted);text-align:center;">End of queue</div>';
    return;
  }

  let draggedIdx = null;

  const buildRow = (song, index, isManual) => {
    const el = document.createElement('div');
    el.className = 'song-row';
    
    if (isManual) {
      el.draggable = true;
      el.ondragstart = (e) => {
        draggedIdx = index;
        e.dataTransfer.effectAllowed = 'move';
        el.style.opacity = '0.5';
      };
      el.ondragover = (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        el.style.borderTop = '2px solid var(--accent)';
      };
      el.ondragleave = (e) => { el.style.borderTop = 'none'; };
      el.ondrop = (e) => {
        e.preventDefault();
        el.style.borderTop = 'none';
        if (draggedIdx !== null && draggedIdx !== index) {
          player.moveInQueue(draggedIdx, index);
        }
      };
      el.ondragend = () => { el.style.opacity = '1'; draggedIdx = null; };
    }

    el.onclick = () => player.playSong(song);

    let durText = '--:--';
    if (song.duration) durText = formatTime(song.duration);
    
    const artHtml = song.coverArt
      ? `<img class="sr-art" src="${song.coverArt}" alt="" loading="lazy" style="width: 40px; height: 40px; border-radius: 6px;" />`
      : `<div class="sr-art sr-art-placeholder" style="width: 40px; height: 40px; border-radius: 6px;">♪</div>`;

    const menuBtnHtml = isManual
      ? `<button class="sr-menu-btn" onclick="event.stopPropagation(); window.__showQueueMenu(event, ${index})" title="Queue options"><svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="2" fill="currentColor" stroke="none"/></svg></button>`
      : `<button class="sr-menu-btn" onclick="event.stopPropagation(); window.__showMenu(event, '${song.fileId}')" title="More options"><svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="2" fill="currentColor" stroke="none"/></svg></button>`;

    const gripHtml = isManual ? `<div class="queue-drag-handle" style="cursor: grab; color: var(--text-muted); padding: 0 0.5rem; display: flex; align-items: center;"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/></svg></div>` : '';

    el.innerHTML = `
      ${gripHtml}
      ${!isManual ? `<span class="sr-num">${index + 1}</span>` : ''}
      ${artHtml}
      <div class="sr-info">
        <div class="sr-title-text">${song.title || 'Unknown Title'}</div>
        <div class="sr-artist-text">${song.artist || 'Unknown Artist'}</div>
      </div>
      <span class="sr-dur">${durText}</span>
      ${menuBtnHtml}
    `;
    return el;
  };

  // 1. Render Manual Queue Section
  if (manualQ && manualQ.length > 0) {
    const qHeader = document.createElement('div');
    qHeader.style = 'font-size:0.75rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.08em;padding:1rem 1rem 0.5rem;';
    qHeader.textContent = 'Next In Queue';
    container.appendChild(qHeader);
    
    manualQ.forEach((song, i) => container.appendChild(buildRow(song, i, true)));
  }

  // 2. Render Upcoming Playlist/Album Section
  if (queue && queue.length > 0) {
    const pIdx = player.getCurrentIdx();
    let startIndex = pIdx >= 0 ? pIdx + 1 : 0;
    const upcomingQueue = queue.slice(startIndex, startIndex + 50);
    
    if (upcomingQueue.length > 0) {
      const pHeader = document.createElement('div');
      pHeader.style = 'font-size:0.75rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.08em;padding:1rem 1rem 0.5rem;';
      pHeader.textContent = current && current.album ? `Next From: ${current.album}` : 'Up Next';
      container.appendChild(pHeader);

      upcomingQueue.forEach((song, i) => container.appendChild(buildRow(song, startIndex + i, false)));
    }
  }
}

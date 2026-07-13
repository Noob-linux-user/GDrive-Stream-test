import { $, esc } from '../utils.js';
import * as player from '../player.js';

// ═══════════════════════════════════════════════════════════════
//  QUEUE DRAWER
// ═══════════════════════════════════════════════════════════════
export function toggleQueueDrawer() {
  $('queue-drawer').classList.toggle('open');
  if ($('queue-drawer').classList.contains('open')) renderQueueDrawer();
}
export function renderQueueDrawer() {
  const manualQ = player.getQueue();
  const fullQueue = player.getSongsList();
  const current = player.getCurrentSong();
  const queueList = $('queue-list');
  if (current) {
    const artHtml = current.coverArt ? `<img class="qi-art" src="${current.coverArt}" alt="" />` : `<div class="qi-art-ph">♪</div>`;
    queueList.innerHTML = `<div style="font-size:0.72rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.06em;padding:0.25rem 0.5rem 0.5rem;">Now Playing</div>
      <div class="queue-item" style="background:var(--tint-glow,rgba(29,185,84,0.08))">${artHtml}<div class="qi-info"><div class="qi-title" style="color:var(--accent)">${esc(current.title)}</div><div class="qi-artist">${esc(current.artist)}</div></div></div>`;
  } else {
    queueList.innerHTML = '<div class="empty-state" style="padding:1rem">Nothing playing</div>';
  }
  let upcoming = [...(manualQ || [])];
  if (fullQueue?.length) {
    const pIdx = player.getCurrentIdx();
    upcoming = upcoming.concat(fullQueue.slice(pIdx >= 0 ? pIdx + 1 : 0, (pIdx >= 0 ? pIdx + 1 : 0) + 50));
  }
  const nextList = $('queue-next-list');
  const nextLabel = $('queue-next-label');
  if (upcoming.length) {
    nextLabel.style.display = '';
    nextLabel.textContent = 'Up Next';
    nextList.innerHTML = '';
    upcoming.forEach((song, i) => {
      const isManual = i < manualQ.length;
      const artHtml = song.coverArt ? `<img class="qi-art" src="${song.coverArt}" alt="" />` : `<div class="qi-art-ph">♪</div>`;
      const el = document.createElement('div');
      el.className = 'queue-item';
      
      const menuBtnHtml = isManual
        ? `<button class="sr-menu-btn" style="background:none;border:none;color:var(--text-muted);cursor:pointer;padding:0.25rem;" onclick="event.stopPropagation(); window.__showQueueMenu(event, ${i})"><svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="5" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="2" fill="currentColor" stroke="none"/></svg></button>`
        : `<button class="sr-menu-btn" style="background:none;border:none;color:var(--text-muted);cursor:pointer;padding:0.25rem;" onclick="event.stopPropagation(); window.__showMenu(event, '${song.fileId}')"><svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="5" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="2" fill="currentColor" stroke="none"/></svg></button>`;

      const gripHtml = isManual ? `<div class="queue-drag-handle" style="cursor: grab; color: var(--text-muted); padding: 0 0.5rem; display: flex; align-items: center;"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/></svg></div>` : '';

      el.innerHTML = `
        ${gripHtml}
        ${artHtml}
        <div class="qi-info"><div class="qi-title">${esc(song.title)}</div><div class="qi-artist">${esc(song.artist)}</div></div>
        ${menuBtnHtml}
      `;
      
      // Drag and drop logic
      if (isManual) {
        el.draggable = true;
        el.ondragstart = (e) => {
          window.__draggedQueueIdx = i;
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
          if (window.__draggedQueueIdx !== undefined && window.__draggedQueueIdx !== i) {
            player.moveInQueue(window.__draggedQueueIdx, i);
          }
        };
        el.ondragend = () => { el.style.opacity = '1'; window.__draggedQueueIdx = undefined; };
      }
      
      el.onclick = () => { if (isManual) player.removeFromQueue(i); player.playSong(song); };
      nextList.appendChild(el);
    });
  } else {
    nextLabel.style.display = 'none';
    nextList.innerHTML = '<div style="padding:1rem;color:var(--text-muted);text-align:center;font-size:0.85rem;">End of queue</div>';
  }
}


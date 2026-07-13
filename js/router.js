// ═══════════════════════════════════════════════════════════════
//  ROUTER.JS — Hash-based SPA routing + mobile tab management
// ═══════════════════════════════════════════════════════════════
import { $ } from './utils.js';
import { renderHome, renderLibrary, renderDownloads, renderPlaylists, renderAlbums, renderArtists, renderSharedLibrariesSidebar } from './library.js';
import { renderSearch } from './views-library.js';

export const views = ['home', 'library', 'downloads', 'playlists', 'albums', 'artists', 'search', 'settings', 'help'];

export const TABS_CONFIG = [
  { id: 'home', title: 'Home', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>' },
  { id: 'library', title: 'Library', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>' },
  { id: 'downloads', title: 'Downloads', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' },
  { id: 'playlists', title: 'Playlists', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>' },
  { id: 'albums', title: 'Albums', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>' },
  { id: 'artists', title: 'Artists', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>' },
  { id: 'search', title: 'Search', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' },
  { id: 'settings', title: 'Settings', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>' },
  { id: 'help', title: 'Help & Features', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>' }
];

export function updateMobileTabs() {
  const nav = $('mobile-tab-nav');
  if (!nav) return;

  let pinned = [];
  try { pinned = JSON.parse(localStorage.getItem('ds_mobile_pinned')); } catch (e) {}
  if (!Array.isArray(pinned) || pinned.length === 0) {
    pinned = ['home', 'search', 'library', 'playlists'];
  }

  let html = '';
  pinned.forEach(id => {
    const conf = TABS_CONFIG.find(t => t.id === id);
    if (conf) {
      html += `<a href="#/${id}" class="tab-item" data-view="${id}">
        ${conf.icon} ${conf.title}
      </a>`;
    }
  });
  html += `<a href="javascript:void(0)" class="tab-item" id="tab-more" onclick="document.getElementById('mobile-more-menu').classList.add('open')">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>
    More
  </a>`;
  nav.innerHTML = html;

  const unpinnedList = $('mm-unpinned-list');
  if (unpinnedList) {
    let unpinnedHtml = '';
    TABS_CONFIG.forEach(t => {
      if (!pinned.includes(t.id)) {
        unpinnedHtml += `<a href="#/${t.id}" class="mm-item" data-view="${t.id}" onclick="document.getElementById('mobile-more-menu').classList.remove('open')">
          ${t.icon} ${t.title}
        </a>`;
      }
    });
    unpinnedList.innerHTML = unpinnedHtml;
  }
}

// Lazily import renderSettings to avoid circular deps
let _renderSettings = null;
async function getSettingsRenderer() {
  if (!_renderSettings) {
    const mod = await import('./settings.js');
    _renderSettings = mod.renderSettings;
  }
  return _renderSettings;
}

export async function navigate(hash) {
  let view = (hash || '').replace('#/', '') || 'home';
  if (view.includes('?')) view = view.split('?')[0];
  views.forEach(v => {
    const el = $(`view-${v}`);
    if (el) el.classList.toggle('active', v === view);
  });
  document.querySelectorAll('[data-view]').forEach(el => {
    el.classList.toggle('active', el.dataset.view === view);
  });

  if (view.startsWith('shared/')) {
    const parts = view.split('/');
    if (parts.length === 2) {
      $('view-library').classList.add('active');
      renderLibrary(parts[1]);
    }
  } else if (view === 'home') renderHome();
  else if (view === 'library') renderLibrary();
  else if (view === 'downloads') renderDownloads();
  else if (view === 'playlists') renderPlaylists();
  else if (view === 'albums') renderAlbums();
  else if (view === 'artists') renderArtists();
  else if (view === 'settings') {
    const fn = await getSettingsRenderer();
    fn();
  }

  // Save location state for cross-device sync
  if (view !== 'settings' && view !== 'search') {
    localStorage.setItem('ds_last_location', window.location.hash);
    import('./sync.js').then(m => m.scheduleStateSync());
  }
}

window.addEventListener('hashchange', () => navigate(location.hash));

// ═══════════════════════════════════════════════════════════════
//  MOBILE-NAV.JS — Customisable bottom nav editor
// ═══════════════════════════════════════════════════════════════
import { $ } from './utils.js';
import { TABS_CONFIG, updateMobileTabs } from './router.js';

export function initMobileNavEditor() {
  const editBtn = $('mm-edit-btn');
  const closeBtn = $('mm-close');
  const saveBtn = $('mm-save-btn');
  const unpinnedList = $('mm-unpinned-list');
  const editMode = $('mm-edit-mode');
  const editList = $('mm-edit-list');
  if (!editBtn || !saveBtn) return;

  let currentOrder = [];
  let currentPinned = new Set();

  function renderEditList() {
    let html = '';
    currentOrder.forEach((id, index) => {
      const t = TABS_CONFIG.find(x => x.id === id);
      const isPinned = currentPinned.has(id);
      html += `
        <div class="mm-item" style="opacity: ${isPinned ? '1' : '0.5'}">
          <label style="display:flex; align-items:center; gap:1rem; flex:1; cursor:pointer;">
            <input type="checkbox" onchange="window.toggleNavPin('${id}')" ${isPinned ? 'checked' : ''} style="width:20px;height:20px;">
            <span style="display:flex;align-items:center;gap:0.5rem;">${t.icon} ${t.title}</span>
          </label>
          <div style="display:flex; gap:0.25rem;">
            <button class="btn" style="padding:0.4rem 0.6rem;" onclick="moveNavItem(${index}, -1)" ${index === 0 ? 'disabled' : ''}>▲</button>
            <button class="btn" style="padding:0.4rem 0.6rem;" onclick="moveNavItem(${index}, 1)" ${index === currentOrder.length - 1 ? 'disabled' : ''}>▼</button>
          </div>
        </div>
      `;
    });
    editList.innerHTML = html;
  }

  window.toggleNavPin = (id) => {
    if (currentPinned.has(id)) currentPinned.delete(id);
    else currentPinned.add(id);
    renderEditList();
  };

  window.moveNavItem = (index, dir) => {
    const newIdx = index + dir;
    if (newIdx < 0 || newIdx >= currentOrder.length) return;
    const temp = currentOrder[index];
    currentOrder[index] = currentOrder[newIdx];
    currentOrder[newIdx] = temp;
    renderEditList();
  };

  editBtn.addEventListener('click', () => {
    unpinnedList.style.display = 'none';
    const sharedWrap = $('mm-shared-libraries-wrap');
    if (sharedWrap) sharedWrap.style.display = 'none';
    editMode.style.display = 'flex';
    editBtn.style.display = 'none';

    let pinned = [];
    try { pinned = JSON.parse(localStorage.getItem('ds_mobile_pinned')); } catch (e) {}
    if (!Array.isArray(pinned) || pinned.length === 0) pinned = ['home', 'search', 'library', 'playlists'];

    currentPinned = new Set(pinned);
    const unpinned = TABS_CONFIG.map(t => t.id).filter(id => !currentPinned.has(id));
    currentOrder = [...pinned, ...unpinned];
    renderEditList();
  });

  closeBtn.addEventListener('click', () => {
    $('mobile-more-menu').classList.remove('open');
    setTimeout(() => {
      unpinnedList.style.display = 'flex';
      const sharedWrap = $('mm-shared-libraries-wrap');
      if (sharedWrap) sharedWrap.style.display = 'block';
      editMode.style.display = 'none';
      editBtn.style.display = 'block';
    }, 300);
  });

  saveBtn.addEventListener('click', () => {
    const newPinned = currentOrder.filter(id => currentPinned.has(id));
    localStorage.setItem('ds_mobile_pinned', JSON.stringify(newPinned));
    updateMobileTabs();
    $('mobile-more-menu').classList.remove('open');
    setTimeout(() => {
      unpinnedList.style.display = 'flex';
      const sharedWrap = $('mm-shared-libraries-wrap');
      if (sharedWrap) sharedWrap.style.display = 'block';
      editMode.style.display = 'none';
      editBtn.style.display = 'block';
    }, 300);
  });
}

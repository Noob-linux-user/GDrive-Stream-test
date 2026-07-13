import { $, showToast } from './utils.js';

// ═══════════════════════════════════════════════════════════════
//  SERVICE WORKER — registration + update detection
// ═══════════════════════════════════════════════════════════════
let swRegistration = null;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(reg => {
    swRegistration = reg;

    // Check for a waiting worker on every page load
    if (reg.waiting) showUpdateBanner();

    reg.addEventListener('updatefound', () => {
      const newWorker = reg.installing;
      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdateBanner();
        }
      });
    });
  });

  // When skipWaiting is triggered, reload to pick up the new version
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload());
}

function showUpdateBanner() {
  const banner = $('update-banner');
  if (banner) banner.style.display = 'block';
  showToast('🎉 App update ready — go to Settings to apply!');
}

export function applyUpdate() {
  if (swRegistration?.waiting) {
    swRegistration.waiting.postMessage('SKIP_WAITING');
  } else {
    // No waiting SW — just check for a new one
    if (swRegistration) {
      swRegistration.update().then(() => showToast('✓ Already on the latest version.'));
    } else {
      location.reload();
    }
  }
}



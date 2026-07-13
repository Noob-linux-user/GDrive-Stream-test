// ═══════════════════════════════════════════════════════════════
//  AUTH — Google Identity Services OAuth
// ═══════════════════════════════════════════════════════════════
import { log, emit } from './utils.js';

const CLIENT_ID = '952131559349-74c3j73ep2ni05kfrad5higg9tgsl2n5.apps.googleusercontent.com';
const SCOPES = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata';
const REFRESH_BEFORE_MS = 5 * 60 * 1000;
const TOKEN_LIFETIME_MS = 60 * 60 * 1000;

let tokenClient = null;
let accessToken = null;
let tokenExpiresAt = 0;
let refreshTimer = null;
let silentTimer = null;
let isAutoLoginAttempt = false;

export function getToken() { return accessToken; }
export function isSignedIn() { return !!accessToken; }

export function initGIS() {
  if (typeof google === 'undefined') { setTimeout(initGIS, 300); return; }
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID, scope: SCOPES, callback: onTokenResponse,
    error_callback: err => {
      if (err.type === 'popup_closed' && isAutoLoginAttempt) {
        log('Auto-login unavailable — sign in manually.', 'warn');
        isAutoLoginAttempt = false; return;
      }
      log('Token error: ' + JSON.stringify(err), 'err');
    }
  });
  log('GIS ready.');
  if (localStorage.getItem('ds_has_consent')) {
    log('Attempting silent re-auth …');
    isAutoLoginAttempt = true;
    const hint = localStorage.getItem('ds_auth_email');
    tokenClient.requestAccessToken(hint ? { prompt: '', login_hint: hint } : { prompt: '' });
  }
}

function onTokenResponse(resp) {
  if (resp.error) { log('Auth error: ' + resp.error, 'err'); return; }
  accessToken = resp.access_token;
  tokenExpiresAt = Date.now() + TOKEN_LIFETIME_MS;
  isAutoLoginAttempt = false;
  localStorage.setItem('ds_has_consent', 'true');
  log('✓ Signed in.', 'ok');

  emit('ds:auth-changed', { signedIn: true });
  scheduleSilentRefresh();
  startCountdown();
  
  // Fetch email and profile to use as login_hint and for the Public Profile
  fetch('https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink)', {
    headers: { Authorization: `Bearer ${accessToken}` }
  })
  .then(r => r.json())
  .then(data => {
    if (data.user) {
      if (data.user.emailAddress) localStorage.setItem('ds_auth_email', data.user.emailAddress);
      localStorage.setItem('ds_google_profile', JSON.stringify({
        name: data.user.displayName || 'Amlan',
        email: data.user.emailAddress || '',
        photoUrl: data.user.photoLink || ''
      }));
      import('./utils.js').then(({ emit }) => emit('ds:profile-updated'));
    }
  })
  .catch(() => {});
}

export function handleSignIn() {
  if (!tokenClient) { log('GIS not ready.', 'warn'); return; }
  tokenClient.requestAccessToken({ prompt: 'consent' });
}

export function handleSignOut() {
  if (accessToken) google.accounts.oauth2.revoke(accessToken, () => {});
  accessToken = null;
  localStorage.removeItem('ds_has_consent');

  clearInterval(refreshTimer); clearTimeout(silentTimer);
  emit('ds:auth-changed', { signedIn: false });
  log('Signed out.');
}

function scheduleSilentRefresh() {
  clearTimeout(silentTimer);
  silentTimer = setTimeout(() => {
    log('⏱ Silent refresh …', 'warn');
    const hint = localStorage.getItem('ds_auth_email');
    tokenClient.requestAccessToken(hint ? { prompt: '', login_hint: hint } : { prompt: '' });
  }, TOKEN_LIFETIME_MS - REFRESH_BEFORE_MS);
}

// Returns remaining seconds for UI countdown
let countdownCb = null;
export function onCountdownTick(cb) { countdownCb = cb; }

function startCountdown() {
  clearInterval(refreshTimer);
  refreshTimer = setInterval(() => {
    const r = tokenExpiresAt - Date.now();
    if (r <= 0) { clearInterval(refreshTimer); return; }
    if (countdownCb) countdownCb(r);
  }, 1000);
}

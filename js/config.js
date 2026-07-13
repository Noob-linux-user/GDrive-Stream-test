import { showPrompt } from './utils.js';

export const API_KEY = 'AIzaSyDCPMmHKCYuU5iEEEEy6uK8AppemmHVDNM';

export function getPersonalFolderId() {
  return localStorage.getItem('ds_personal_folder') || null;
}
export function setPersonalFolderId(id) {
  localStorage.setItem('ds_personal_folder', id);
}

export function getUserProfile() {
  const manualData = localStorage.getItem('ds_user_profile');
  const googleData = localStorage.getItem('ds_google_profile');
  
  const profile = { name: 'Amlan', bio: '', photoUrl: '', email: '' };
  if (googleData) Object.assign(profile, JSON.parse(googleData));
  if (manualData) Object.assign(profile, JSON.parse(manualData));
  
  return profile;
}
export function setUserProfile(profile) {
  localStorage.setItem('ds_user_profile', JSON.stringify(profile));
}

export function getSharedFolders() {
  const data = localStorage.getItem('ds_shared_folders');
  if (data) return JSON.parse(data);
  return []; 
}
export function addSharedFolder(id, name = 'Shared Library') {
  const folders = getSharedFolders();
  if (!folders.find(f => f.id === id)) {
    folders.push({ id, name });
    localStorage.setItem('ds_shared_folders', JSON.stringify(folders));
  }
}
export function removeSharedFolder(id) {
  const folders = getSharedFolders();
  const newFolders = folders.filter(f => f.id !== id);
  localStorage.setItem('ds_shared_folders', JSON.stringify(newFolders));
}
export function getAllImportFolderIds() {
  const personal = getPersonalFolderId();
  const shared = getSharedFolders().map(f => f.id);
  if (personal) return [personal, ...shared];
  return shared;
}

// Parse URL for ?library=XYZ or ?playlist=XYZ on startup
export async function initURLRouting() {
  const params = new URLSearchParams(window.location.search);
  const libIdRaw = params.get('library');
  const playlistId = params.get('playlist');
  const songId = params.get('song');
  const albumName = params.get('album');
  const artistName = params.get('artist');

  if (libIdRaw) {
    // Parse our new Clean Share Link format: SlugName-Library---FolderID (or fallback to old formats)
    const parts = libIdRaw.split('---');
    let actualFolderId = parts[0];
    let namePart = "Shared Library";
    
    if (parts.length > 1) {
      actualFolderId = parts[1];
      namePart = decodeURIComponent(parts[0]).replace(/-Library/g, '').replace(/-/g, ' ');
    }
    
    // Check for duplicates
    const existingFolders = getSharedFolders();
    if (existingFolders.find(f => f.id === actualFolderId)) {
       import('./utils.js').then(({ showToast }) => showToast(`Library already exists: ${namePart}'s Library`));
       window.history.replaceState({}, document.title, location.pathname + location.hash);
       return null;
    }
    
    addSharedFolder(actualFolderId, `${namePart}'s Library`);
    import('./utils.js').then(({ showToast }) => showToast(`Added ${namePart}'s Library! Click Sync to import.`));

    // Remove query params to clean up URL
    const newUrl = window.location.protocol + "//" + window.location.host + window.location.pathname + window.location.hash;
    window.history.replaceState({path: newUrl}, '', newUrl);
    return { type: 'library', id: actualFolderId, song: songId, album: albumName, artist: artistName };
  } else if (playlistId) {
    const newUrl = window.location.protocol + "//" + window.location.host + window.location.pathname + window.location.hash;
    window.history.replaceState({path: newUrl}, '', newUrl);
    return { type: 'playlist', id: playlistId };
  }
  return null;
}

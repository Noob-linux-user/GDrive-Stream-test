import { getToken } from './auth.js';
import { getPersonalFolderId, setPersonalFolderId } from './config.js';
import { log } from './utils.js';

export async function ensurePersonalFolder() {
  const existingId = getPersonalFolderId();
  if (existingId) return existingId;

  const token = getToken();
  if (!token) throw new Error('Not signed in');

  // Step 1: Check if the folder already exists
  const q = encodeURIComponent(`name='DriveStream Music' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const searchResp = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  
  if (searchResp.ok) {
    const searchData = await searchResp.json();
    if (searchData.files && searchData.files.length > 0) {
      const foundId = searchData.files[0].id;
      setPersonalFolderId(foundId);
      log(`Found existing personal folder: ${foundId}`, 'ok');
      return foundId;
    }
  }

  // Step 2: Create if it doesn't exist
  const metadata = {
    name: 'DriveStream Music',
    mimeType: 'application/vnd.google-apps.folder'
  };

  const resp = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(metadata)
  });

  if (!resp.ok) throw new Error('Failed to create folder');
  const data = await resp.json();
  setPersonalFolderId(data.id);
  log(`Created personal folder: ${data.id}`, 'ok');
  return data.id;
}

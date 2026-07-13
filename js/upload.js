// ═══════════════════════════════════════════════════════════════
//  UPLOAD — Upload music files directly to Google Drive
// ═══════════════════════════════════════════════════════════════
import { log, emit, showToast } from './utils.js';
import { getToken } from './auth.js';
import { ensurePersonalFolder } from './folder.js';

const ALLOWED_TYPES = ['audio/mpeg', 'audio/flac', 'audio/wav', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/aac'];
const ALLOWED_EXTENSIONS = ['.mp3', '.flac', '.wav', '.ogg', '.m4a', '.aac', '.mp4'];

// ─── Upload a single file ────────────────────────
async function uploadFileToDrive(file, onProgress) {
  const token = getToken();
  if (!token) throw new Error('Not signed in');

  const folderId = await ensurePersonalFolder();

  // Step 1: Initiate resumable upload
  const metadata = {
    name: file.name,
    parents: [folderId],
    mimeType: file.type || 'audio/mpeg'
  };

  const initResp = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Upload-Content-Type': file.type || 'audio/mpeg',
        'X-Upload-Content-Length': file.size
      },
      body: JSON.stringify(metadata)
    }
  );

  if (!initResp.ok) throw new Error('Upload init failed: ' + initResp.status);
  const uploadUrl = initResp.headers.get('Location');

  // Step 2: Upload the file in chunks (for progress tracking)
  const CHUNK_SIZE = 256 * 1024 * 5; // 1.25MB chunks
  let offset = 0;

  while (offset < file.size) {
    const end = Math.min(offset + CHUNK_SIZE, file.size);
    const chunk = file.slice(offset, end);
    const contentRange = `bytes ${offset}-${end - 1}/${file.size}`;

    const chunkResp = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Range': contentRange,
        'Content-Type': file.type || 'audio/mpeg'
      },
      body: chunk
    });

    if (chunkResp.status === 200 || chunkResp.status === 201) {
      // Upload complete
      const result = await chunkResp.json();
      if (onProgress) onProgress(100);
      return result;
    } else if (chunkResp.status === 308) {
      // Chunk received, continue
      offset = end;
      if (onProgress) onProgress(Math.round((offset / file.size) * 100));
    } else {
      throw new Error('Chunk upload failed: ' + chunkResp.status);
    }
  }
}

// ─── Public API ───────────────────────────────────
export async function uploadFiles(fileList) {
  const token = getToken();
  if (!token) { showToast('Sign in first to upload.'); return; }

  const validFiles = [];
  for (const file of fileList) {
    const ext = '.' + file.name.split('.').pop().toLowerCase();
    if (ALLOWED_TYPES.includes(file.type) || ALLOWED_EXTENSIONS.includes(ext)) {
      validFiles.push(file);
    } else {
      log(`Skipped: ${file.name} (not audio)`, 'warn');
    }
  }

  if (!validFiles.length) {
    showToast('No valid audio files selected.');
    return;
  }

  emit('ds:upload-start', { count: validFiles.length });
  log(`Uploading ${validFiles.length} file(s) to Drive…`);

  let uploaded = 0;
  for (const file of validFiles) {
    try {
      emit('ds:upload-progress', {
        current: uploaded + 1,
        total: validFiles.length,
        name: file.name,
        pct: 0
      });

      await uploadFileToDrive(file, (pct) => {
        emit('ds:upload-progress', {
          current: uploaded + 1,
          total: validFiles.length,
          name: file.name,
          pct
        });
      });

      uploaded++;
      log(`✓ Uploaded: ${file.name}`, 'ok');
    } catch (err) {
      log(`Upload failed: ${file.name} — ${err.message}`, 'err');
    }
  }

  if (uploaded > 0) {
    showToast(`${uploaded} file(s) uploaded! Syncing library...`);
    const { scanAndImport } = await import('./import.js');
    await scanAndImport();
  } else {
    showToast('No files were uploaded.');
  }
  emit('ds:upload-done', { uploaded, total: validFiles.length });
}

// ─── Upload Virtual Playlist ─────────────────────
export async function uploadPlaylistFile(playlist) {
  try {
    const fileName = `DriveStream_Playlist_${playlist.name.replace(/[^a-zA-Z0-9]/g, '_')}.json`;
    const jsonStr = JSON.stringify(playlist, null, 2);
    const file = new File([jsonStr], fileName, { type: 'application/json' });
    
    // We can reuse the uploadFileToDrive logic, but it needs to return the fileId
    // uploadFileToDrive doesn't return fileId currently, let's just do a quick fetch
    const token = getToken();
    const folderId = await ensurePersonalFolder();
    
    const metadata = { name: fileName, parents: [folderId], mimeType: 'application/json' };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', file);
    
    log(`Uploading playlist file: ${fileName}...`);
    const resp = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form
    });
    
    if (!resp.ok) throw new Error(`Failed to upload playlist: ${resp.status}`);
    const data = await resp.json();
    return data.id;
  } catch (err) {
    log(err.message, 'err');
    showToast('Failed to upload playlist.');
    return null;
  }
}

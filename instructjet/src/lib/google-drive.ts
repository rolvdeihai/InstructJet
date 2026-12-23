// src/lib/google-drive.ts
//
// Reads videos that workers share as Google Drive links. Uses a Google Cloud
// API key with the Drive API enabled (GOOGLE_DRIVE_API_KEY), which can read
// any file shared as "Anyone with the link can view". Server-only.

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number | null;
  durationSeconds: number | null;
}

export class DriveAccessError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

function apiKey(): string {
  const key = process.env.GOOGLE_DRIVE_API_KEY;
  if (!key) throw new Error('GOOGLE_DRIVE_API_KEY is not configured');
  return key;
}

export function driveConfigured(): boolean {
  return !!process.env.GOOGLE_DRIVE_API_KEY;
}

export async function getDriveFileMeta(fileId: string): Promise<DriveFileMeta> {
  const params = new URLSearchParams({
    fields: 'id,name,mimeType,size,videoMediaMetadata(durationMillis)',
    supportsAllDrives: 'true',
    key: apiKey(),
  });
  const res = await fetch(`${DRIVE_API}/${encodeURIComponent(fileId)}?${params}`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 404 || res.status === 403 || res.status === 401) {
    throw new DriveAccessError(
      'We could not open this Google Drive link. In Drive, click Share → General access → "Anyone with the link" (Viewer), then try again.',
      res.status
    );
  }
  if (!res.ok) {
    throw new DriveAccessError(`Google Drive returned an error (${res.status}). Please try again.`, res.status);
  }
  const data = await res.json();
  const millis = Number(data.videoMediaMetadata?.durationMillis);
  const size = Number(data.size);
  return {
    id: data.id,
    name: data.name || 'video',
    mimeType: data.mimeType || 'application/octet-stream',
    sizeBytes: Number.isFinite(size) && size > 0 ? size : null,
    durationSeconds: Number.isFinite(millis) && millis > 0 ? millis / 1000 : null,
  };
}

/** Opens a download stream for the file's bytes. */
export async function openDriveDownload(fileId: string): Promise<Response> {
  const params = new URLSearchParams({ alt: 'media', supportsAllDrives: 'true', key: apiKey() });
  const res = await fetch(`${DRIVE_API}/${encodeURIComponent(fileId)}?${params}`, {
    signal: AbortSignal.timeout(240_000), // covers streaming the body too
  });
  if (!res.ok || !res.body) {
    throw new DriveAccessError(
      `Could not download the video from Google Drive (${res.status}). Make sure the link is shared as "Anyone with the link".`,
      res.status
    );
  }
  return res;
}

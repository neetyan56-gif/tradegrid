import type { PhotoStorage } from '@tradegrid/shared';
import type { Env } from './env';

/** Private file storage. Nothing here has a public address: files leave only through a route that checked who is asking. */
export interface PhotoStore {
  put(key: string, bytes: Uint8Array): Promise<void>;
  get(key: string): Promise<ReadableStream | null>;
  remove(keys: string[]): Promise<void>;
}
/** Cloudflare R2, or its local simulation under "wrangler dev". Null where no bucket is bound, as on staging today. */
export const photoStore = ({ PHOTOS: bucket }: Env['Bindings']): PhotoStore | null => (bucket ? {
  put: async (key, bytes) => { await bucket.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } }); },
  get: async key => (await bucket.get(key))?.body ?? null,
  remove: keys => bucket.delete(keys),
} : null);
export const storageKind = (env: Env['Bindings']): PhotoStorage => (!env.PHOTOS ? 'none' : env.APP_ORIGIN.startsWith('http://localhost') ? 'local' : 'cloud');

/**
 * Checks by content, not by name, that this is a whole JPEG, and drops the parts that can hold a location, a device name
 * or a comment. Returns null for anything else. The picture itself is not touched.
 */
export function cleanJpeg(bytes: Uint8Array): Uint8Array | null {
  const pair = (i: number) => (bytes[i]! << 8) | bytes[i + 1]!;
  if (bytes.length < 4 || pair(0) !== 0xffd8 || pair(bytes.length - 2) !== 0xffd9) return null;
  const parts = [bytes.subarray(0, 2)];
  let sized = false;
  for (let i = 2; i + 4 <= bytes.length;) {
    const marker = bytes[i + 1]!;
    if (bytes[i] !== 0xff) return null;
    if (marker === 0xff) { i++; continue; } // padding
    const end = i + 2 + pair(i + 2);
    if (end < i + 4 || end > bytes.length) return null;
    if (marker === 0xda) { // the picture data starts here and runs to the end
      if (!sized) return null;
      parts.push(bytes.subarray(i));
      const clean = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const part of parts) { clean.set(part, at); at += part.length; }
      return clean;
    }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) sized = i + 9 <= end && pair(i + 5) > 0 && pair(i + 7) > 0;
    // Application data (EXIF, XMP, IPTC) and comments go. The colour profile (e2) and Adobe colour marker (ee) are needed to draw it.
    const personal = marker === 0xfe || (marker >= 0xe1 && marker <= 0xef && marker !== 0xe2 && marker !== 0xee);
    if (!personal) parts.push(bytes.subarray(i, end));
    i = end;
  }
  return null;
}

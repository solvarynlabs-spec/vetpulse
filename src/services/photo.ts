// A photo leaves the phone only in a small embedded version that the other person can open.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const MAX = 190_000; // the server refuses more than 200 000 characters

export async function smallPhoto(uri: string): Promise<string | undefined> {
  if (!uri || /^(asset:|https?:)/.test(uri)) return uri || undefined;
  if (uri.startsWith('data:image/') && uri.length <= MAX) return uri;
  for (const [width, compress] of [[900, 0.6], [640, 0.5], [420, 0.4]]) {
    try {
      const img = await ImageManipulator.manipulate(uri).resize({ width }).renderAsync();
      const r = await img.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
      const data = r.base64 ? `data:image/jpeg;base64,${r.base64.replace(/^data:[^,]*,/, '')}` : '';
      if (data && data.length <= MAX) return data;
    } catch { return undefined; } // file deleted since
  }
  return undefined;
}

/** Body of a request, with its `photo` / `image` made small. */
export async function withSmallPhoto(body: unknown) {
  if (!body || typeof body !== 'object') return body;
  const b = { ...(body as Record<string, unknown>) };
  for (const k of ['photo', 'image']) if (typeof b[k] === 'string') b[k] = await smallPhoto(b[k] as string);
  return b;
}

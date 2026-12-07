import { fail, ok, requireUser } from "../../_lib/http";
import type { Env } from "../../_lib/db";

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

const starts = (b: Uint8Array, bytes: number[], at = 0) => bytes.every((v, i) => b[at + i] === v);

/** The image type judged from the file's own first bytes, never from what the client claims. */
export function sniffImage(b: Uint8Array): string | null {
  if (starts(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts(b, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (starts(b, [0x52, 0x49, 0x46, 0x46]) && starts(b, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

/** POST <image> — store a JPEG, PNG, GIF or WebP (up to 8 MB) for a signed-in user; returns the path to read it back. */
export const onRequestPost = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  if (!request.body) return fail("No file sent", 400);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_PHOTO_BYTES) return fail("Photo too large", 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length === 0) return fail("No file sent", 400);
  if (bytes.length > MAX_PHOTO_BYTES) return fail("Photo too large", 413);
  const type = sniffImage(bytes);
  if (!type) return fail("Only JPEG, PNG, GIF or WebP pictures are allowed", 415);
  const id = crypto.randomUUID();
  try {
    await env.PHOTOS.put(`photos/${id}`, bytes.buffer, { httpMetadata: { contentType: type } });
  } catch (e) {
    console.error(e);
    return fail("Could not save the photo", 500);
  }
  return ok({ url: `/api/photo/${id}` });
};

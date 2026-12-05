import { fail, requireUser } from "../../_lib/http";
import type { Env } from "../../_lib/db";

/**
 * GET — a stored photo for a signed-in user. Files can be any type, so they are served so that
 * a non-image can never run as part of the app: no sniffing, and a sandbox with no scripts.
 */
export const onRequestGet = async ({ request, env, params }: { request: Request; env: Env; params: { id: string } }): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const object = await env.PHOTOS.get(`photos/${params.id}`);
  if (!object) return fail("Not found", 404);
  return new Response(object.body, {
    headers: {
      "content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "content-length": String(object.size),
      // The key is random and never reused, so the file never changes.
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'; img-src 'self' data:",
    },
  });
};

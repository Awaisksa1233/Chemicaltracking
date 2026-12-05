import { fail, ok, requireUser } from "../../_lib/http";
import type { Env } from "../../_lib/db";

/** POST <file> — store a photo for a signed-in user and return the path to read it back. Any type and size. */
export const onRequestPost = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  if (!request.body) return fail("No file sent", 400);
  const id = crypto.randomUUID();
  try {
    await env.PHOTOS.put(`photos/${id}`, request.body, {
      httpMetadata: { contentType: request.headers.get("content-type") ?? "application/octet-stream" },
    });
  } catch {
    return fail("Could not save the photo", 500);
  }
  return ok({ url: `/api/photo/${id}` });
};

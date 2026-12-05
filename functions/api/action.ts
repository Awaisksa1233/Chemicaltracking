import { applyAction, isAction, type Env } from "../_lib/store";

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Body must be JSON" }, { status: 400 });
  }
  if (!isAction(body)) return Response.json({ error: "Unknown action" }, { status: 400 });
  try {
    const snapshot = await applyAction(env.DB, body);
    return Response.json(snapshot, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const conflict = e instanceof Error && e.message === "conflict";
    return Response.json({ error: conflict ? "Busy, try again" : "Could not save" }, { status: conflict ? 409 : 500 });
  }
};

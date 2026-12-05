import { readSnapshot, type Env } from "../_lib/store";

export const onRequestGet = async ({ env }: { env: Env }): Promise<Response> => {
  const snapshot = await readSnapshot(env.DB);
  return Response.json(snapshot, { headers: { "cache-control": "no-store" } });
};

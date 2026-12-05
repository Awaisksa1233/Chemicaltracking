import { describe, expect, it } from "vitest";
import { testEnv } from "../_lib/testdb";
import { onRequestPost as login } from "./login";
import { onRequestGet as getPhoto } from "./photo/[id]";
import { onRequestPost as upload } from "./photo/index";

const URL_ = "https://app.test";

async function signedIn() {
  const env = testEnv({ ADMIN_PASSWORD: "admin-pass-1" });
  const res = await login({
    request: new Request(URL_ + "/api/login", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "admin-pass-1" }),
    }), env,
  });
  return { env, cookie: res.headers.get("set-cookie")!.split(";")[0] };
}

const send = (body: BodyInit, type: string, cookie = "") =>
  new Request(URL_ + "/api/photo", { method: "POST", headers: { "content-type": type, cookie }, body });

describe("photos", () => {
  it("refuses upload and read without signing in", async () => {
    const { env } = await signedIn();
    expect((await upload({ request: send("x", "image/jpeg"), env })).status).toBe(401);
    expect((await getPhoto({ request: new Request(URL_ + "/api/photo/abc"), env, params: { id: "abc" } })).status).toBe(401);
  });

  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const png = (size: number) => { const u = new Uint8Array(size).fill(7); u.set(PNG); return u as unknown as BodyInit; };

  it("stores an image and reads it back with the type found from its bytes", async () => {
    const { env, cookie } = await signedIn();
    const res = await upload({ request: send(png(2_000_000), "text/html", cookie), env });
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    expect(url).toMatch(/^\/api\/photo\/[0-9a-f-]{36}$/);
    const id = url.split("/").pop()!;
    const back = await getPhoto({ request: new Request(URL_ + url, { headers: { cookie } }), env, params: { id } });
    expect(back.headers.get("content-type")).toBe("image/png");
    expect((await back.arrayBuffer()).byteLength).toBe(2_000_000);
  });

  it("refuses files that are not images, and images that are too large", async () => {
    const { env, cookie } = await signedIn();
    expect((await upload({ request: send("<script>alert(1)</script>", "image/jpeg", cookie), env })).status).toBe(415);
    expect((await upload({ request: send(png(9_000_000), "image/png", cookie), env })).status).toBe(413);
  });

  it("serves files with no sniffing and a sandbox", async () => {
    const { env, cookie } = await signedIn();
    const res = await upload({ request: send(png(100), "image/png", cookie), env });
    const id = ((await res.json()) as { url: string }).url.split("/").pop()!;
    const back = await getPhoto({ request: new Request(URL_ + "/api/photo/" + id, { headers: { cookie } }), env, params: { id } });
    expect(back.headers.get("x-content-type-options")).toBe("nosniff");
    expect(back.headers.get("content-security-policy")).toMatch(/sandbox/);
  });

  it("returns 404 for a missing photo", async () => {
    const { env, cookie } = await signedIn();
    const res = await getPhoto({ request: new Request(URL_ + "/api/photo/none", { headers: { cookie } }), env, params: { id: "none" } });
    expect(res.status).toBe(404);
  });
});

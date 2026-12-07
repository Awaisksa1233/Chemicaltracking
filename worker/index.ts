/**
 * Worker entry: /api/* goes to the handlers in functions/, everything else is the built app
 * (served by the assets binding before this code runs).
 */
import * as action from "../functions/api/action";
import * as data from "../functions/api/data";
import * as login from "../functions/api/login";
import * as logout from "../functions/api/logout";
import * as me from "../functions/api/me";
import * as opsAttachments from "../functions/api/ops/attachments";
import * as opsChecklistItems from "../functions/api/ops/checklist-items";
import * as opsChecklistTemplates from "../functions/api/ops/checklist-templates";
import * as opsChecklists from "../functions/api/ops/checklists";
import * as opsComments from "../functions/api/ops/comments";
import * as opsInspectionItems from "../functions/api/ops/inspection-items";
import * as opsInspectionTemplates from "../functions/api/ops/inspection-templates";
import * as opsInspections from "../functions/api/ops/inspections";
import * as opsIssues from "../functions/api/ops/issues";
import * as opsSummary from "../functions/api/ops/summary";
import * as opsSupplies from "../functions/api/ops/supplies";
import * as opsSupplyOrders from "../functions/api/ops/supply-orders";
import * as opsTasks from "../functions/api/ops/tasks";
import * as photoById from "../functions/api/photo/[id]";
import * as photo from "../functions/api/photo/index";
import * as userById from "../functions/api/users/[id]";
import * as users from "../functions/api/users/index";
import type { Env } from "../functions/_lib/db";

type Ctx = { request: Request; env: Env; params: { id: string } };
type Handler = (ctx: Ctx) => Promise<Response>;
type Module = Partial<Record<"onRequestGet" | "onRequestPost" | "onRequestPatch" | "onRequestDelete", Handler>>;

const ROUTES: [RegExp, Module][] = [
  [/^\/api\/action$/, action as Module],
  [/^\/api\/data$/, data as Module],
  [/^\/api\/login$/, login as Module],
  [/^\/api\/logout$/, logout as Module],
  [/^\/api\/me$/, me as Module],
  [/^\/api\/photo$/, photo as Module],
  [/^\/api\/photo\/([0-9a-f-]{36})$/, photoById as Module],
  [/^\/api\/ops\/attachments(?:\/(\d+))?$/, opsAttachments as Module],
  [/^\/api\/ops\/checklists$/, opsChecklists as Module],
  [/^\/api\/ops\/checklist-items\/(\d+)$/, opsChecklistItems as Module],
  [/^\/api\/ops\/checklist-templates(?:\/(\d+))?$/, opsChecklistTemplates as Module],
  [/^\/api\/ops\/comments(?:\/(\d+))?$/, opsComments as Module],
  [/^\/api\/ops\/inspections(?:\/(\d+))?$/, opsInspections as Module],
  [/^\/api\/ops\/inspection-items\/(\d+)$/, opsInspectionItems as Module],
  [/^\/api\/ops\/inspection-templates(?:\/(\d+))?$/, opsInspectionTemplates as Module],
  [/^\/api\/ops\/issues(?:\/(\d+))?$/, opsIssues as Module],
  [/^\/api\/ops\/summary$/, opsSummary as Module],
  [/^\/api\/ops\/supplies(?:\/(\d+))?$/, opsSupplies as Module],
  [/^\/api\/ops\/supply-orders(?:\/(\d+))?$/, opsSupplyOrders as Module],
  [/^\/api\/ops\/tasks(?:\/(\d+))?$/, opsTasks as Module],
  [/^\/api\/users$/, users as Module],
  [/^\/api\/users\/(\d+)$/, userById as Module],
];

const METHOD: Record<string, keyof Module> = {
  GET: "onRequestGet", POST: "onRequestPost", PATCH: "onRequestPatch", DELETE: "onRequestDelete",
};

const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=31536000",
  "permissions-policy": "camera=(self), microphone=(), geolocation=()",
};

function secured(res: Response): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}

/** A state-changing request must come from this app's own origin. */
function crossOrigin(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return false;
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return true;
  const origin = request.headers.get("origin");
  return origin !== null && origin !== new URL(request.url).origin;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return secured(await route(request, env));
  },
};

async function route(request: Request, env: Env): Promise<Response> {
  {
    if (crossOrigin(request)) return Response.json({ error: "Cross-site request refused" }, { status: 403 });
    const path = new URL(request.url).pathname;
    // TEMPORARY: checks that Cloudflare Issues records a 5xx. Remove after the test.
    if (path === "/api/test-error-7f3a91") throw new Error("Deliberate test error for Cloudflare Issues");
    for (const [pattern, mod] of ROUTES) {
      const match = pattern.exec(path);
      if (!match) continue;
      const handler = mod[METHOD[request.method]];
      if (!handler) return Response.json({ error: "Method not allowed" }, { status: 405 });
      return handler({ request, env, params: { id: match[1] ?? "" } });
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  }
}

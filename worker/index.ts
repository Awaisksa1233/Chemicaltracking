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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    for (const [pattern, mod] of ROUTES) {
      const match = pattern.exec(path);
      if (!match) continue;
      const handler = mod[METHOD[request.method]];
      if (!handler) return Response.json({ error: "Method not allowed" }, { status: 405 });
      return handler({ request, env, params: { id: match[1] ?? "" } });
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  },
};

import { NextRequest } from "next/server";
import {
  consumeIssuedToken,
  currentActor,
  runWithAuthContext,
  AppError,
  fail,
  rateLimit,
  networkScope,
  csrfToken,
  previewSessionEnvelope,
  validateCsrf,
  pruneSecurityRecords,
  type Actor,
} from "@/lib/server-auth";
import {
  adminData,
  supportTicketDetail,
  bookingDetail,
  runAction,
  workspace,
} from "@/lib/platform";
import {
  ensureDemoAdminActor,
  ensureDemoCarrierActor,
  isPreviewSandboxEnv,
} from "@/lib/sandbox-switcher";
import { securityOverview, securityAction } from "@/lib/account-security";
import { searchCatalog } from "@/lib/catalog";
import {
  boundedJson,
  requestOrigin,
  PRIVATE_HEADERS,
} from "@/lib/request-security";
import { privateIndex } from "@/lib/private-crypto";

export const dynamic = "force-dynamic";

const accountActions = new Set([
  "mfaBegin",
  "mfaConfirm",
  "mfaDisable",
  "changePassword",
  "revokeSessions",
]);

async function json(value: unknown, cleared = false) {
  const freshToken = cleared ? null : consumeIssuedToken();
  const t = cleared ? null : await csrfToken(freshToken);
  const preview = cleared ? "" : await previewSessionEnvelope(freshToken);
  const payload =
    value && typeof value === "object" && !Array.isArray(value)
      ? {
          ...(value as Record<string, unknown>),
          ...(t ? { _tpCsrf: t } : {}),
          ...(preview !== null ? { _tpPreviewSession: preview } : {}),
        }
      : value;

  return Response.json(payload, {
    headers: {
      ...PRIVATE_HEADERS,
      ...(!process.env.APP_URL
        ? {
            "Access-Control-Expose-Headers":
              "X-TransPace-CSRF, X-TransPace-Preview-Session",
          }
        : {}),
      ...(t ? { "X-TransPace-CSRF": t } : {}),
      ...(preview !== null ? { "X-TransPace-Preview-Session": preview } : {}),
    },
  });
}

function error(e: unknown) {
  if (e instanceof AppError) {
    return Response.json(
      { error: e.message, code: e.code },
      {
        status: e.status,
        headers: {
          ...PRIVATE_HEADERS,
          ...(e.status === 429 ? { "Retry-After": "600" } : {}),
        },
      },
    );
  }
  const reference = crypto.randomUUID().slice(0, 8);
  console.error(`TransPort request failed [${reference}]`);
  return Response.json(
    { error: `Не удалось выполнить запрос. Код обращения: ${reference}.` },
    { status: 500, headers: PRIVATE_HEADERS },
  );
}

async function resolveSandboxOrLiveActor(
  asRole: string | null | undefined,
  allowCreateGuest: boolean,
): Promise<Actor | null> {
  if (isPreviewSandboxEnv()) {
    if (asRole === "admin") return ensureDemoAdminActor();
    if (asRole === "carrier") return ensureDemoCarrierActor();
  }
  return currentActor(allowCreateGuest || isPreviewSandboxEnv());
}

export async function OPTIONS(req: NextRequest) {
  if (process.env.APP_URL) {
    return new Response(null, { status: 204, headers: PRIVATE_HEADERS });
  }
  const origin = req.headers.get("origin") || "*";
  return new Response(null, {
    status: 204,
    headers: {
      ...PRIVATE_HEADERS,
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type, X-TransPace-CSRF, X-TransPace-Preview-Session",
      "Access-Control-Expose-Headers":
        "X-TransPace-CSRF, X-TransPace-Preview-Session",
    },
  });
}

export async function GET(req: NextRequest) {
  return runWithAuthContext(req.nextUrl.searchParams.get("_tp"), async () => {
    try {
      const mode = req.nextUrl.searchParams.get("mode") || "state";
      if (mode === "catalog") {
        return Response.json(
          { carriers: await searchCatalog() },
          { headers: PRIVATE_HEADERS },
        );
      }
      if (
        process.env.APP_URL &&
        req.headers.get("sec-fetch-site") === "cross-site"
      ) {
        fail("Откройте личный кабинет на площадке.", 403);
      }

      const requestedRole =
        req.nextUrl.searchParams.get("_role") ||
        (mode === "admin" && isPreviewSandboxEnv() ? "admin" : null);

      const a = await resolveSandboxOrLiveActor(
        requestedRole,
        ["state", "session", "security"].includes(mode),
      );
      if (!a) fail("Сеанс завершён. Войдите заново.", 401, "SESSION_EXPIRED");
      if (mode === "session") return json({ ok: true });
      if (mode === "security") return json(await securityOverview(a));
      if (mode === "supportTicket") {
        return json(
          await supportTicketDetail(a, req.nextUrl.searchParams.get("id")),
        );
      }
      if (mode === "booking") {
        return json(await bookingDetail(a, req.nextUrl.searchParams.get("id")));
      }
      if (mode === "admin") return json(await adminData(a));
      if (mode !== "state") fail("Раздел не найден.", 404);
      return json(await workspace(a));
    } catch (e) {
      return error(e);
    }
  });
}

export async function POST(req: NextRequest) {
  try {
    const base = requestOrigin(req);
    const b = await boundedJson(req);
    const hinted =
      typeof b._tpSession === "string"
        ? b._tpSession
        : req.nextUrl.searchParams.get("_tp");

    return await runWithAuthContext(hinted, async () => {
      const action = String(b.action || "");
      const sandbox = isPreviewSandboxEnv();

      // In production (APP_URL or PLATFORM_ADMIN_KEY set), enforce strict CSRF token binding.
      // In the managed preview sandbox, avoid false SESSION_CHANGED rejections when iframe proxy strips cookies.
      if (!sandbox) {
        const csrfVal =
          (typeof b._tpCsrf === "string" && b._tpCsrf) ||
          req.headers.get("x-transpace-csrf");
        await validateCsrf(csrfVal);
      }

      const requestedRole =
        typeof b._role === "string" ? b._role : req.nextUrl.searchParams.get("_role");

      const a = await resolveSandboxOrLiveActor(requestedRole, false);
      if (!a) {
        fail(
          "Сеанс завершён. Обновите страницу и войдите заново.",
          401,
          "SESSION_EXPIRED",
        );
      }
      await rateLimit(`session:${a.sessionId}`, 180);
      const network = await networkScope();
      if (
        ["login", "register", "registerCarrier", "ownerLogin"].includes(action)
      ) {
        await rateLimit(`auth:${network}`, 90, 10 * 60000);
      }
      if (action === "login") {
        await rateLimit(
          `login:${privateIndex("login-attempt", String(b.email || "").trim().toLowerCase().slice(0, 240))}`,
          12,
          10 * 60000,
        );
      }
      if (action === "ownerLogin") {
        await rateLimit(`owner-login:${network}`, 20, 10 * 60000);
      }
      if (["support", "book", "claim"].includes(action)) {
        await rateLimit(`submit:${a.id}:${action}`, 20, 60000);
      }
      const data = accountActions.has(action)
        ? await securityAction(a, b)
        : await runAction(a, b, base);
      if (Math.random() < 0.01) {
        await pruneSecurityRecords().catch(() =>
          console.error("TransPort maintenance deferred"),
        );
      }
      return json(data, action === "logout");
    });
  } catch (e) {
    return error(e);
  }
}

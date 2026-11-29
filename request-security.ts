import { fail } from "./server-auth";

export async function boundedJson(
  req: Request,
  maxBytes = 3100000,
): Promise<Record<string, unknown>> {
  if (
    !req.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  ) {
    fail("Требуется JSON.", 415);
  }
  const length = Number(req.headers.get("content-length") || 0);
  if (length > maxBytes) fail("Слишком большой запрос.", 413);
  const reader = req.body?.getReader();
  if (!reader) fail("Пустой запрос.");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > maxBytes) {
        await reader.cancel();
        fail("Слишком большой запрос.", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  let data: unknown;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    fail("Некорректный JSON.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    fail("Некорректный запрос.");
  }
  return data as Record<string, unknown>;
}

export function requestOrigin(req: Request) {
  const canonical = process.env.APP_URL
    ? new URL(process.env.APP_URL).origin
    : null;
  const origin = req.headers.get("origin"),
    url = new URL(req.url);

  if (canonical) {
    if (req.headers.get("sec-fetch-site") === "cross-site") {
      fail("Запрос с другого сайта отклонён.", 403);
    }
    if (origin) {
      let parsed: URL;
      try {
        parsed = new URL(origin);
      } catch {
        fail("Некорректный источник запроса.", 403);
      }
      if (
        parsed.username ||
        parsed.password ||
        !["http:", "https:"].includes(parsed.protocol) ||
        parsed.origin !== canonical
      ) {
        fail("Источник запроса не совпадает с площадкой.", 403);
      }
    }
    return canonical;
  }

  // Managed preview / local sandbox: Origin can be "null" (srcdoc iframe) or the preview proxy host.
  if (origin && origin !== "null") {
    try {
      const parsed = new URL(origin);
      if (["http:", "https:"].includes(parsed.protocol)) {
        return parsed.origin;
      }
    } catch {
      // Fall back to request URL origin
    }
  }
  return url.origin;
}

export const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie, X-TransPace-Preview-Session",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
};

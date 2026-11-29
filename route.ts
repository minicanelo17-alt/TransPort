import { db } from "@/db";
import { bookings, carriers, documents } from "@/db/schema";
import { and, eq, or } from "drizzle-orm";
import {
  currentActor,
  audit,
  rateLimit,
  runWithAuthContext,
  AppError,
} from "@/lib/server-auth";
import { PRIVATE_HEADERS } from "@/lib/request-security";

const SAFE_DOWNLOAD_MIMES = new Set([
  "application/pdf",
  "text/plain; charset=utf-8",
  "text/plain",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return runWithAuthContext(
    new URL(req.url).searchParams.get("_tp"),
    async () => {
      try {
        const a = await currentActor(false);
    if (!a) {
      return new Response("Сеанс завершён", {
        status: 401,
        headers: PRIVATE_HEADERS,
      });
    }
    const id = Number((await params).id);
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
      return new Response("Документ не найден", {
        status: 404,
        headers: PRIVATE_HEADERS,
      });
    }
    await rateLimit(`documents:${a.id}`, 60);
    // Authorization is applied as a SQL predicate before file bytes are read or decrypted.
    const [file] = await db
      .select({
        name: documents.name,
        content: documents.content,
        mime: documents.mime,
      })
      .from(documents)
      .innerJoin(bookings, eq(bookings.id, documents.bookingId))
      .innerJoin(carriers, eq(carriers.id, bookings.carrierId))
      .where(
        and(
          eq(documents.id, id),
          a.role === "admin"
            ? undefined
            : or(
                eq(bookings.accountId, a.id),
                eq(carriers.ownerId, a.id),
                eq(bookings.delegateId, a.id),
              ),
        ),
      )
      .limit(1);
    if (!file) {
      return new Response("Документ не найден", {
        status: 404,
        headers: PRIVATE_HEADERS,
      });
    }
    await audit(a.id, "document_opened");
    const safeMime = SAFE_DOWNLOAD_MIMES.has(file.mime)
      ? file.mime
      : "application/octet-stream";

    return new Response(new Uint8Array(Buffer.from(file.content, "base64")), {
      headers: {
        ...PRIVATE_HEADERS,
        "Content-Type": safeMime,
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name.replace(/[\r\n\\/]/g, "_"))}`,
        "Content-Security-Policy":
          "default-src 'none'; sandbox; frame-ancestors 'none'",
        "X-Frame-Options": "DENY",
      },
    });
  } catch (e) {
    return new Response(
      e instanceof AppError ? e.message : "Документ временно недоступен",
      {
        status: e instanceof AppError ? e.status : 503,
        headers: PRIVATE_HEADERS,
      },
    );
  }
    },
  );
}

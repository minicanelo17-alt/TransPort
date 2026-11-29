import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierMedia } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return new Response("Not found", { status: 404 });
  }
  const [item] = await db
    .select({ mime: carrierMedia.mime, bytesBase64: carrierMedia.bytesBase64 })
    .from(carrierMedia)
    .where(eq(carrierMedia.id, id))
    .limit(1);

  if (!item) return new Response("Not found", { status: 404 });

  return new Response(new Uint8Array(Buffer.from(item.bytesBase64, "base64")), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}

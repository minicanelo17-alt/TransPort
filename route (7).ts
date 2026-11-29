import { db } from "@/db";
import { carrierReviews } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
export const dynamic = "force-dynamic";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647)
    return Response.json({ error: "Перевозчик не найден" }, { status: 404 });
  const rows = await db
    .select({
      id: carrierReviews.id,
      author: carrierReviews.author,
      stars: carrierReviews.stars,
      message: carrierReviews.message,
      createdAt: carrierReviews.createdAt,
    })
    .from(carrierReviews)
    .where(eq(carrierReviews.carrierId, id))
    .orderBy(desc(carrierReviews.createdAt))
    .limit(100);
  return Response.json({ reviews: rows });
}

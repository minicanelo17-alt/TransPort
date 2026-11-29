import { timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { ensureDatabaseSchema } from "@/db/bootstrap";
import { storageManifest } from "@/db/schema";
import { openPrivate, privateIndex, sealPrivate } from "./private-crypto";

export const MANIFEST_ID = "transpace-v1";

export function verifyManifest(row: {
  cipherProbe: string;
  indexProbe: string;
}) {
  const expected = Buffer.from(
    privateIndex("storage-manifest", MANIFEST_ID),
    "hex",
  );
  const saved = Buffer.from(row.indexProbe, "hex");
  if (
    openPrivate(row.cipherProbe, "storage-manifest") !== MANIFEST_ID ||
    saved.length !== expected.length ||
    !timingSafeEqual(saved, expected)
  ) {
    throw new Error("Private storage configuration mismatch");
  }
}

let ready: Promise<void> | undefined;

/** Check both persisted keys before this process may read or write private records. */
export function assertPrivateStore() {
  if (!ready) {
    ready = (async () => {
      await ensureDatabaseSchema();
      let [row] = await db
        .select()
        .from(storageManifest)
        .where(eq(storageManifest.id, MANIFEST_ID))
        .limit(1);

      if (!row) {
        const counts = await db.execute(
          sql`select (select count(*)::int from accounts) as a, (select count(*)::int from bookings) as b`,
        );
        const existing = counts.rows[0] as { a?: number; b?: number } | undefined;
        if ((existing?.a ?? 0) > 0 || (existing?.b ?? 0) > 0) {
          throw new Error("Private storage has not been initialized");
        }
        await db
          .insert(storageManifest)
          .values({
            id: MANIFEST_ID,
            cipherProbe: sealPrivate(MANIFEST_ID, "storage-manifest"),
            indexProbe: privateIndex("storage-manifest", MANIFEST_ID),
          })
          .onConflictDoNothing({ target: storageManifest.id });
        [row] = await db
          .select()
          .from(storageManifest)
          .where(eq(storageManifest.id, MANIFEST_ID))
          .limit(1);
      }

      if (!row) throw new Error("Private storage has not been initialized");
      verifyManifest(row);
    })().catch((error) => {
      ready = undefined;
      throw error;
    });
  }
  return ready;
}

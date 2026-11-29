import "dotenv/config";
import { sql, eq } from "drizzle-orm";
import { storageManifest } from "../src/db/schema";
import { MANIFEST_ID, verifyManifest } from "../src/lib/storage-guard";
import { privateIndex } from "../src/lib/private-crypto";
import { db, pool } from "../src/db";
import {
  ENVELOPE,
  emailIndex,
  openPrivate,
  sealPrivate,
} from "../src/lib/private-crypto";
// Run after schema push, during a maintenance window with old writers stopped.
// All data changes are atomic. Column/table identifiers below are static.
const fields: Record<string, Record<string, string>> = {
  accounts: { name: "account.name", email: "account.email" },
  bookings: {
    origin: "booking.origin",
    destination: "booking.destination",
    pickup: "booking.pickup",
    contact_name: "booking.contact",
    phone: "booking.phone",
    email: "booking.email",
    organization: "booking.organization",
    notes: "booking.notes",
    payment_url: "booking.payment-link",
  },
  trip_documents: { name: "document.name", content: "document.content" },
  support_tickets: { email: "support.email", message: "support.message" },
};
async function run() {
  // Validate keys even for an empty database, before any writes.
  if (
    openPrivate(sealPrivate("check", "migration-check"), "migration-check") !==
    "check"
  )
    throw new Error("Key verification failed");
  emailIndex("setup-check");
  let records = 0;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(85024911)`);
    const [manifest] = await tx
      .select()
      .from(storageManifest)
      .where(eq(storageManifest.id, MANIFEST_ID))
      .limit(1);
    if (manifest) verifyManifest(manifest);
    else
      await tx
        .insert(storageManifest)
        .values({
          id: MANIFEST_ID,
          cipherProbe: sealPrivate(MANIFEST_ID, "storage-manifest"),
          indexProbe: privateIndex("storage-manifest", MANIFEST_ID),
        });
    for (const [table, columns] of Object.entries(fields)) {
      await tx.execute(
        sql`lock table ${sql.identifier(table)} in share row exclusive mode`,
      );
      let cursor: string | number | null = null;
      for (;;) {
        const rows: Record<string, unknown>[] = (
          await tx.execute(
            sql`select * from ${sql.identifier(table)} ${cursor === null ? sql`` : sql`where id > ${cursor}`} order by id limit 32`,
          )
        ).rows;
        if (!rows.length) break;
        for (const row of rows) {
          const assignments = [];
          let email: string | null = null;
          for (const [column, purpose] of Object.entries(columns)) {
            const val = row[column];
            if (val === null) continue;
            if (typeof val !== "string") throw new Error("Invalid column data");
            const plain = val.startsWith(ENVELOPE)
              ? openPrivate(val, purpose)
              : val;
            if (!val.startsWith(ENVELOPE))
              assignments.push(
                sql`${sql.identifier(column)} = ${sealPrivate(plain, purpose)}`,
              );
            if (table === "accounts" && column === "email") email = plain;
          }
          if (email && row.email_key !== emailIndex(email))
            assignments.push(sql`email_key = ${emailIndex(email)}`);
          if (assignments.length) {
            await tx.execute(
              sql`update ${sql.identifier(table)} set ${sql.join(assignments, sql`, `)} where id = ${row.id}`,
            );
            records++;
          }
          cursor = row.id as string | number;
        }
      }
    }
    // Old elevated accounts must prove the owner key again. Ordinary accounts and bookings are retained.
    await tx.execute(
      sql`update accounts set role=case when password_hash is null then 'guest' else 'passenger' end where role='admin'`,
    );
    await tx.execute(
      sql`update bookings set access_hash=null where access_hash is not null and access_expires_at is null`,
    );
  });
  console.log(
    `Private data migration completed. Updated records: ${records}. No personal data logged.`,
  );
}
run()
  .catch(() => {
    console.error(
      "Private data migration stopped. The transaction was rolled back. Check schema and saved keys.",
    );
    process.exitCode = 1;
  })
  .finally(() => pool.end());

import "dotenv/config";
import { db, pool } from "../src/db";
import { sql } from "drizzle-orm";
// Add unique fields explicitly. Never truncate a populated session/account table.
async function prepare() {
  await db.transaction(async (tx) => {
    const existing = await tx.execute(
      sql`select to_regclass('public.accounts') as accounts,to_regclass('public.sessions') as sessions`,
    );
    if (existing.rows[0]?.accounts) {
      await tx.execute(
        sql`alter table accounts add column if not exists email_key text`,
      );
      await tx.execute(
        sql`do $$ begin if not exists(select 1 from pg_constraint where conname='accounts_email_key_unique' and conrelid='accounts'::regclass) then alter table accounts add constraint accounts_email_key_unique unique(email_key);end if;end $$`,
      );
    }
    if (existing.rows[0]?.sessions) {
      await tx.execute(
        sql`alter table sessions add column if not exists id uuid default gen_random_uuid() not null`,
      );
      await tx.execute(
        sql`do $$ begin if not exists(select 1 from pg_constraint where conname='sessions_id_unique' and conrelid='sessions'::regclass) then alter table sessions add constraint sessions_id_unique unique(id);end if;end $$`,
      );
    }
  });
  console.log("Additive migration prepared. No data removed.");
}
prepare()
  .catch(() => {
    console.error("Preparation stopped; existing records preserved.");
    process.exitCode = 1;
  })
  .finally(() => pool.end());

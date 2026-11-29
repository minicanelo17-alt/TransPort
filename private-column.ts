import { customType } from "drizzle-orm/pg-core";
import { openPrivate, sealPrivate } from "../lib/private-crypto";

/** Only use this type for values that do not need SQL text comparison. */
export const privateText = (column: string, purpose: string) =>
  customType<{ data: string; driverData: string }>({
    dataType: () => "text",
    toDriver: (plain) => sealPrivate(plain, purpose),
    fromDriver: (cipher) => openPrivate(cipher, purpose),
  })(column);

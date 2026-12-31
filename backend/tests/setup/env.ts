import crypto from "node:crypto";
import { inject } from "vitest";

const pgConfig = inject("pgConfig");

if (process.env.NODE_ENV === "production") {
  throw new Error("ABORTADO: los tests de integración no pueden correr con NODE_ENV=production");
}

if (pgConfig.host !== "127.0.0.1" && pgConfig.host !== "localhost") {
  throw new Error(`ABORTADO: host de PostgreSQL no permitido en tests: ${pgConfig.host}`);
}

const poolId = process.env.VITEST_POOL_ID ?? "1";
const dbName = `fedtucgym_w${poolId}_${crypto.randomBytes(4).toString("hex")}`;

process.env.PGHOST = pgConfig.host;
process.env.PGPORT = String(pgConfig.port);
process.env.PGUSER = pgConfig.user;
process.env.PGPASSWORD = pgConfig.password;
process.env.PGDATABASE = dbName;
process.env.PGSCHEMA = pgConfig.schema;

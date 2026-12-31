import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import pool from "../../src/database/db.config";
import { sheetsFetchMock } from "../helpers/fakes";

vi.mock("morgan", () => {
  const morgan = () => (_req: unknown, _res: unknown, next: () => void) => next();
  morgan.token = vi.fn();
  return { default: morgan };
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaSql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");

const dbName = process.env.PGDATABASE!;
const baseConnConfig = {
  host: process.env.PGHOST!,
  port: Number(process.env.PGPORT!),
  user: process.env.PGUSER!,
  password: process.env.PGPASSWORD!,
  database: "postgres",
};

beforeAll(async () => {
  const adminClient = new Client(baseConnConfig);
  await adminClient.connect();
  try {
    await adminClient.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await adminClient.end();
  }

  const workerClient = new Client({
    ...baseConnConfig,
    database: dbName,
  });
  await workerClient.connect();
  try {
    await workerClient.query(schemaSql);
  } finally {
    await workerClient.end();
  }
});

beforeEach(() => {
  vi.stubGlobal("fetch", sheetsFetchMock);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await pool.query(
    "TRUNCATE TABLE members_tournaments, members, tournaments, refresh_tokens, login_attempts, users RESTART IDENTITY CASCADE",
  );
});

afterAll(async () => {
  await pool.end();
  const adminClient = new Client(baseConnConfig);
  await adminClient.connect();
  try {
    await adminClient.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  } finally {
    await adminClient.end();
  }
});

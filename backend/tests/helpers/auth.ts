import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../../src/app";
import { Role } from "../../src/constants/const";
import pool from "../../src/database/db.config";

export const ROLE_IDS = {
  ADMIN: 1,
  JUEZ: 2,
  GIMNASIO: 3,
} as const;

export const ROLE_BY_ID: Record<number, Role> = {
  [ROLE_IDS.ADMIN]: Role.ADMIN,
  [ROLE_IDS.JUEZ]: Role.JUEZ,
  [ROLE_IDS.GIMNASIO]: Role.GIMNASIO,
};

export const ROLE_ID_BY_NAME: Record<Role, number> = {
  [Role.ADMIN]: ROLE_IDS.ADMIN,
  [Role.JUEZ]: ROLE_IDS.JUEZ,
  [Role.GIMNASIO]: ROLE_IDS.GIMNASIO,
};

let userSeq = 0;

export interface SeedUserOptions {
  full_name?: string;
  password?: string;
  id_role?: number;
  role?: Role;
  id_category?: number;
}

export interface SeededUser {
  id: number;
  full_name: string;
  password: string;
  id_role: number;
  role: Role;
  id_category: number;
}

export const seedUser = async (
  overrides: SeedUserOptions = {},
): Promise<SeededUser> => {
  userSeq += 1;
  const id_role =
    overrides.id_role ??
    (overrides.role ? ROLE_ID_BY_NAME[overrides.role] : ROLE_IDS.GIMNASIO);
  const role = ROLE_BY_ID[id_role];
  const full_name = overrides.full_name ?? `Usuario ${role} ${userSeq}`;
  const password = overrides.password ?? "Password123!";
  const id_category = overrides.id_category ?? 1;
  const hashedPassword = await bcrypt.hash(password, 4);

  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO users (full_name, password, id_role, id_category)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [full_name, hashedPassword, id_role, id_category],
  );

  return {
    id: rows[0].id,
    full_name,
    password,
    id_role,
    role,
    id_category,
  };
};

export const loginAs = async (
  roleOrOverrides: Role | SeedUserOptions,
) => {
  const options: SeedUserOptions =
    typeof roleOrOverrides === "string"
      ? { role: roleOrOverrides }
      : roleOrOverrides;
  const user = await seedUser(options);
  const agent = request.agent(app);
  const res = await agent
    .post("/api/users/login")
    .send({ full_name: user.full_name, password: user.password });

  if (res.status !== 200) {
    throw new Error(`No se pudo iniciar sesión en test (${res.status}): ${JSON.stringify(res.body)}`);
  }

  return { agent, user, password: user.password, res };
};

export const signCookieValue = (value: string, secret: string): string => {
  const signature = crypto
    .createHmac("sha256", secret)
    .update(value)
    .digest("base64")
    .replace(/=+$/, "");
  return `s:${value}.${signature}`;
};

export const cookieHeader = (name: string, value: string): string =>
  `${name}=${encodeURIComponent(value)}`;

export const makeExpiredToken = (
  payload: Record<string, unknown>,
  secret: string,
): string =>
  jwt.sign({ ...payload, jti: crypto.randomUUID() }, secret, {
    algorithm: "HS256",
    expiresIn: -10,
  });

export const makeWrongSecretToken = (
  payload: Record<string, unknown>,
  secret = "otro-secreto-completamente-distinto-123",
): string =>
  jwt.sign({ ...payload, jti: crypto.randomUUID() }, secret, {
    algorithm: "HS256",
    expiresIn: 3600,
  });

export const makeAlgNoneToken = (payload: Record<string, unknown>): string => {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");
  return `${header}.${body}.`;
};

import { DatabaseError } from "pg";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../../src/app";
import { Role } from "../../src/constants/const";
import pool from "../../src/database/db.config";
import { hashToken } from "../../src/utils/bcrypt";
import { seedUser, loginAs } from "../helpers/auth";
import { seedLoginAttempt } from "../helpers/factories";

const getSetCookies = (res: request.Response): string[] => {
  const header = res.headers["set-cookie"];
  if (!header) return [];
  return Array.isArray(header) ? header : [header];
};

const extractCookieValue = (cookies: string[], name: string): string => {
  const prefix = `${name}=`;
  const match = cookies.find((c) => c.startsWith(prefix));
  if (!match) throw new Error(`Cookie ${name} no encontrada`);
  return decodeURIComponent(match.slice(prefix.length).split(";")[0]);
};

const extractRawJwtFromSigned = (signedCookie: string): string => {
  // formato: s:<jwt>.<hmac>
  const withoutPrefix = signedCookie.slice(2);
  return withoutPrefix.slice(0, withoutPrefix.lastIndexOf("."));
};

describe("Autenticación, sesiones, rotación y rate limit", () => {
  describe("POST /api/users/login", () => {
    it("inicia sesión, setea cookies HttpOnly/SameSite=Lax y guarda el refresh token hasheado SHA-256", async () => {
      const user = await seedUser({ role: Role.GIMNASIO, full_name: "Gimnasio Sol" });

      const res = await request(app)
        .post("/api/users/login")
        .send({ full_name: user.full_name, password: user.password });

      expect(res.status).toBe(200);
      expect(res.body.userInfo).toEqual({
        userId: user.id,
        role: Role.GIMNASIO,
        full_name: user.full_name,
        category: "Sin categoría",
        id_category: 1,
      });
      expect(res.body.userInfo).not.toHaveProperty("password");

      const cookies = getSetCookies(res);
      const accessCookie = cookies.find((c) => c.startsWith("accessToken="))!;
      const refreshCookie = cookies.find((c) => c.startsWith("refreshToken="))!;
      expect(accessCookie).toMatch(/HttpOnly/i);
      expect(accessCookie).toMatch(/SameSite=Lax/i);
      expect(refreshCookie).toMatch(/HttpOnly/i);
      expect(refreshCookie).toMatch(/SameSite=Lax/i);

      const rawRefresh = extractRawJwtFromSigned(
        extractCookieValue(cookies, "refreshToken"),
      );
      const { rows } = await pool.query<{ token: string; id_user: number }>(
        "SELECT token, id_user FROM refresh_tokens WHERE id_user = $1",
        [user.id],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].token).toBe(hashToken(rawRefresh));
      expect(rows[0].token).not.toBe(rawRefresh);
    });

    it("devuelve el mismo error 401 para usuario inexistente y contraseña incorrecta (sin enumeración)", async () => {
      const user = await seedUser({ role: Role.GIMNASIO });

      const unknownRes = await request(app)
        .post("/api/users/login")
        .send({ full_name: "No Existe", password: "Password123!" });
      const wrongPassRes = await request(app)
        .post("/api/users/login")
        .send({ full_name: user.full_name, password: "OtraPassword!" });

      expect(unknownRes.status).toBe(401);
      expect(wrongPassRes.status).toBe(401);
      expect(unknownRes.body).toEqual(wrongPassRes.body);
      expect(unknownRes.body.error).toBe(
        "Nombre de usuario y/o contraseña incorrectos",
      );
    });
  });

  describe("Rate limiting de login (S5)", () => {
    it("bloquea el 6° intento con 429 tras 5 fallos por cuenta+IP incluso con contraseña correcta", async () => {
      const user = await seedUser({ role: Role.GIMNASIO, full_name: "Gym Bloqueo" });

      for (let i = 0; i < 5; i += 1) {
        const failRes = await request(app)
          .post("/api/users/login")
          .set("X-Forwarded-For", "203.0.113.10")
          .send({ full_name: user.full_name, password: "WrongPassword!" });
        expect(failRes.status).toBe(401);
      }

      const { rows } = await pool.query<{ attempts: number }>(
        "SELECT attempts FROM login_attempts WHERE key = $1",
        ["ip:203.0.113.10|gym bloqueo"],
      );
      expect(rows[0].attempts).toBe(5);

      const blockedRes = await request(app)
        .post("/api/users/login")
        .set("X-Forwarded-For", "203.0.113.10")
        .send({ full_name: user.full_name, password: user.password });

      expect(blockedRes.status).toBe(429);
      expect(blockedRes.body.error).toMatch(/Demasiados intentos fallidos/i);
    });

    it("permite volver a intentar cuando venció la ventana de 15 minutos", async () => {
      const user = await seedUser({ role: Role.GIMNASIO, full_name: "Gym Ventana" });
      await seedLoginAttempt({
        key: "ip:203.0.113.11|gym ventana",
        attempts: 5,
        windowStart: new Date(Date.now() - 16 * 60 * 1000),
      });

      const res = await request(app)
        .post("/api/users/login")
        .set("X-Forwarded-For", "203.0.113.11")
        .send({ full_name: user.full_name, password: user.password });

      expect(res.status).toBe(200);
    });

    it("reinicia el contador de la cuenta al iniciar sesión correctamente antes del 5° fallo", async () => {
      const user = await seedUser({ role: Role.GIMNASIO, full_name: "Gym Reset" });
      const ip = "203.0.113.12";

      await request(app)
        .post("/api/users/login")
        .set("X-Forwarded-For", ip)
        .send({ full_name: user.full_name, password: "WrongPassword!" });
      await request(app)
        .post("/api/users/login")
        .set("X-Forwarded-For", ip)
        .send({ full_name: user.full_name, password: "WrongPassword!" });

      const okRes = await request(app)
        .post("/api/users/login")
        .set("X-Forwarded-For", ip)
        .send({ full_name: user.full_name, password: user.password });
      expect(okRes.status).toBe(200);

      const { rows } = await pool.query(
        "SELECT 1 FROM login_attempts WHERE key = $1",
        [`ip:${ip}|gym reset`],
      );
      expect(rows).toHaveLength(0);
    });

    it("bloquea la IP tras 20 fallos en cuentas distintas", async () => {
      const ip = "203.0.113.13";
      await seedLoginAttempt({
        key: `ip:${ip}`,
        attempts: 20,
      });

      const user = await seedUser({ role: Role.GIMNASIO, full_name: "Gym Limpio" });
      const res = await request(app)
        .post("/api/users/login")
        .set("X-Forwarded-For", ip)
        .send({ full_name: user.full_name, password: user.password });

      expect(res.status).toBe(429);
    });

    it("no rompe el login si falta la tabla login_attempts (código PG 42P01)", async () => {
      const user = await seedUser({ role: Role.GIMNASIO, full_name: "Gym Sin Tabla" });
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const missingTableError = new DatabaseError("relation does not exist", 0, "error");
      missingTableError.code = "42P01";

      const originalQuery = pool.query.bind(pool);
      const querySpy = vi.spyOn(pool, "query").mockImplementation((async (
        text: unknown,
        values?: unknown,
      ) => {
        if (
          typeof text === "string" &&
          text.includes("login_attempts") &&
          !text.includes("TRUNCATE")
        ) {
          throw missingTableError;
        }
        return (originalQuery as (...args: unknown[]) => unknown)(text, values);
      }) as typeof pool.query);

      try {
        const failRes = await request(app)
          .post("/api/users/login")
          .send({ full_name: user.full_name, password: "WrongPassword!" });
        expect(failRes.status).toBe(401);

        const okRes = await request(app)
          .post("/api/users/login")
          .send({ full_name: user.full_name, password: user.password });
        expect(okRes.status).toBe(200);
        expect(errSpy).toHaveBeenCalled();
      } finally {
        querySpy.mockRestore();
      }
    });

    it("relanza errores de PostgreSQL distintos de 42P01 en login_attempts y responde 503", async () => {
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const connError = new DatabaseError("connection failure", 0, "error");
      connError.code = "08006";

      const originalQuery = pool.query.bind(pool);
      const querySpy = vi.spyOn(pool, "query").mockImplementation((async (
        text: unknown,
        values?: unknown,
      ) => {
        if (
          typeof text === "string" &&
          text.includes("login_attempts") &&
          !text.includes("TRUNCATE")
        ) {
          throw connError;
        }
        return (originalQuery as (...args: unknown[]) => unknown)(text, values);
      }) as typeof pool.query);

      try {
        const res = await request(app)
          .post("/api/users/login")
          .send({ full_name: "Cualquier Gym", password: "Password123!" });

        expect(res.status).toBe(503);
        expect(errSpy).toHaveBeenCalled();
      } finally {
        querySpy.mockRestore();
      }
    });
  });

  describe("Rotación de refresh token y ventana de concurrencia (S7)", () => {
    it("rota el refresh token en DB y emite nuevo accessToken", async () => {
      const { agent, user, res: loginRes } = await loginAs(Role.GIMNASIO);
      const oldSignedRefresh = extractCookieValue(
        getSetCookies(loginRes),
        "refreshToken",
      );
      const oldHash = hashToken(extractRawJwtFromSigned(oldSignedRefresh));

      const refreshRes = await agent.post("/api/users/refresh-token");
      expect(refreshRes.status).toBe(200);

      const newSignedRefresh = extractCookieValue(
        getSetCookies(refreshRes),
        "refreshToken",
      );
      const newHash = hashToken(extractRawJwtFromSigned(newSignedRefresh));
      expect(newHash).not.toBe(oldHash);

      const { rows } = await pool.query<{
        token: string;
        expires_at: Date;
      }>(
        "SELECT token, expires_at FROM refresh_tokens WHERE id_user = $1 ORDER BY id",
        [user.id],
      );
      expect(rows).toHaveLength(2);
      const oldRow = rows.find((r) => r.token === oldHash)!;
      const newRow = rows.find((r) => r.token === newHash)!;
      const oldTtlMs = new Date(oldRow.expires_at).getTime() - Date.now();
      const newTtlMs = new Date(newRow.expires_at).getTime() - Date.now();
      expect(oldTtlMs).toBeLessThanOrEqual(31_000);
      expect(newTtlMs).toBeLessThanOrEqual(24 * 60 * 60 * 1000 + 5_000);
    });

    it("permite dos refreshes concurrentes con el mismo token gracias a la ventana de 30 s", async () => {
      const { res: loginRes } = await loginAs(Role.GIMNASIO);
      const refreshCookie = `refreshToken=${encodeURIComponent(
        extractCookieValue(getSetCookies(loginRes), "refreshToken"),
      )}`;

      const [r1, r2] = await Promise.all([
        request(app).post("/api/users/refresh-token").set("Cookie", refreshCookie),
        request(app).post("/api/users/refresh-token").set("Cookie", refreshCookie),
      ]);

      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
    });

    it("rechaza con 401 redirect:true un refresh token revocado y limpia cookies", async () => {
      const { res: loginRes } = await loginAs(Role.GIMNASIO);
      const refreshCookie = `refreshToken=${encodeURIComponent(
        extractCookieValue(getSetCookies(loginRes), "refreshToken"),
      )}`;

      await pool.query("DELETE FROM refresh_tokens");

      const res = await request(app)
        .post("/api/users/refresh-token")
        .set("Cookie", refreshCookie);

      expect(res.status).toBe(401);
      expect(res.body.redirect).toBe(true);
      const resCookies = getSetCookies(res);
      const clearedAccess = resCookies.find((c) => c.startsWith("accessToken="))!;
      const clearedRefresh = resCookies.find((c) => c.startsWith("refreshToken="))!;
      expect(clearedAccess).toMatch(/Expires=Thu, 01 Jan 1970 00:00:00 GMT/i);
      expect(clearedRefresh).toMatch(/Expires=Thu, 01 Jan 1970 00:00:00 GMT/i);
    });
  });

  describe("POST /api/users/logout", () => {
    it("revoca el refresh token en DB y limpia cookies", async () => {
      const { agent, res: loginRes } = await loginAs(Role.GIMNASIO);
      const refreshCookie = `refreshToken=${encodeURIComponent(
        extractCookieValue(getSetCookies(loginRes), "refreshToken"),
      )}`;

      const logoutRes = await agent.post("/api/users/logout");
      expect(logoutRes.status).toBe(200);

      const { rows } = await pool.query("SELECT * FROM refresh_tokens");
      expect(rows).toHaveLength(0);

      const reuseRes = await request(app)
        .post("/api/users/refresh-token")
        .set("Cookie", refreshCookie);
      expect(reuseRes.status).toBe(401);
    });

    it("responde 200 y limpia cookies aunque falle la revocación en BD", async () => {
      const { agent } = await loginAs(Role.GIMNASIO);
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const originalQuery = pool.query.bind(pool);
      vi.spyOn(pool, "query").mockImplementation((async (
        text: unknown,
        values?: unknown,
      ) => {
        if (typeof text === "string" && text.includes("DELETE FROM refresh_tokens")) {
          throw new Error("db down");
        }
        return (originalQuery as (...args: unknown[]) => unknown)(text, values);
      }) as typeof pool.query);

      const res = await agent.post("/api/users/logout");
      expect(res.status).toBe(200);
      expect(errSpy).toHaveBeenCalled();
    });
  });

  describe("GET /api/users/me", () => {
    it("devuelve el usuario actual sin password", async () => {
      const { agent, user } = await loginAs(Role.ADMIN);
      const res = await agent.get("/api/users/me");

      expect(res.status).toBe(200);
      expect(res.body.user.id).toBe(user.id);
      expect(res.body.user.role).toBe(Role.ADMIN);
      expect(res.body.user).not.toHaveProperty("password");
    });

    it("responde 401 sin cookie de sesión", async () => {
      const res = await request(app).get("/api/users/me");
      expect(res.status).toBe(401);
    });

    it("responde 404 si el usuario ya no existe en BD", async () => {
      const { agent, user } = await loginAs(Role.GIMNASIO);
      await pool.query("DELETE FROM users WHERE id = $1", [user.id]);

      const res = await agent.get("/api/users/me");
      expect(res.status).toBe(404);
    });
  });
});

import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app";
import { env } from "../../src/config/env";
import { Role } from "../../src/constants/const";
import { generateToken } from "../../src/utils/jwt.config";
import {
  cookieHeader,
  loginAs,
  makeAlgNoneToken,
  makeExpiredToken,
  makeWrongSecretToken,
  signCookieValue,
} from "../helpers/auth";
import { MISSING_ID, seedTournament } from "../helpers/factories";
import { mockSheetsSuccess } from "../helpers/fakes";

type HttpMethod = "get" | "post" | "put" | "patch" | "delete";

interface RouteEntry {
  method: HttpMethod;
  label: string;
  path: (ctx: { userId: number; tournamentId: number }) => string;
  allowedRoles: Role[];
  body?: (ctx: { userId: number }) => Record<string, unknown>;
}

const ALL_ROLES: Role[] = [Role.ADMIN, Role.GIMNASIO, Role.JUEZ];

const ROUTES: RouteEntry[] = [
  // /api/users
  { method: "get", label: "GET /api/users", path: () => "/api/users", allowedRoles: [Role.ADMIN] },
  {
    method: "get",
    label: "GET /api/users/:id",
    path: ({ userId }) => `/api/users/${userId}`,
    // Refleja la definición actual de users.routes.ts (ADMIN duplicado, sin GIMNASIO)
    allowedRoles: [Role.ADMIN, Role.JUEZ],
  },
  {
    method: "get",
    label: "GET /api/users/role/:rid",
    path: () => "/api/users/role/3",
    allowedRoles: [Role.ADMIN],
  },
  {
    method: "post",
    label: "POST /api/users",
    path: () => "/api/users",
    allowedRoles: [Role.ADMIN],
    body: () => ({}),
  },
  {
    method: "patch",
    label: "PATCH /api/users/:id",
    path: ({ userId }) => `/api/users/${userId}`,
    allowedRoles: [Role.ADMIN, Role.GIMNASIO, Role.JUEZ],
    body: () => ({}),
  },
  {
    method: "delete",
    label: "DELETE /api/users/:id",
    // ID no numérico valida autorización antes del SQL (evita deuda conocida id_user)
    path: () => "/api/users/abc",
    allowedRoles: [Role.ADMIN],
  },
  // /api/members
  {
    method: "get",
    label: "GET /api/members/:gid",
    path: ({ userId }) => `/api/members/${userId}?page=1`,
    allowedRoles: [Role.ADMIN, Role.GIMNASIO],
  },
  {
    method: "get",
    label: "GET /api/members/:gid/:mid",
    path: ({ userId }) => `/api/members/${userId}/${MISSING_ID}`,
    allowedRoles: [Role.ADMIN, Role.GIMNASIO],
  },
  {
    method: "post",
    label: "POST /api/members",
    path: () => "/api/members",
    allowedRoles: [Role.ADMIN, Role.GIMNASIO],
    body: () => ({}),
  },
  {
    method: "post",
    label: "POST /api/members/:mid/tournament/:tid",
    path: ({ tournamentId }) => `/api/members/${MISSING_ID}/tournament/${tournamentId}`,
    allowedRoles: [Role.ADMIN, Role.GIMNASIO],
  },
  {
    method: "patch",
    label: "PATCH /api/members/:id",
    path: () => `/api/members/${MISSING_ID}`,
    allowedRoles: [Role.ADMIN, Role.GIMNASIO],
    body: () => ({}),
  },
  {
    method: "delete",
    label: "DELETE /api/members/:id",
    path: () => `/api/members/${MISSING_ID}`,
    allowedRoles: [Role.ADMIN, Role.GIMNASIO],
  },
  // /api/tournaments
  {
    method: "get",
    label: "GET /api/tournaments/date",
    path: () => "/api/tournaments/date",
    allowedRoles: [Role.ADMIN, Role.GIMNASIO, Role.JUEZ],
  },
  {
    method: "get",
    label: "GET /api/tournaments/date/past",
    path: () => "/api/tournaments/date/past?page=1",
    allowedRoles: [Role.ADMIN, Role.GIMNASIO, Role.JUEZ],
  },
  {
    method: "get",
    label: "GET /api/tournaments/:tid/category/:cid/level/:lid/gym/:gid",
    path: ({ userId, tournamentId }) =>
      `/api/tournaments/${tournamentId}/category/1/level/1/gym/${userId}?page=1`,
    allowedRoles: [Role.ADMIN, Role.GIMNASIO],
  },
  {
    method: "get",
    label: "GET /api/tournaments/:tid/category/:cid/level/:lid",
    path: ({ tournamentId }) => `/api/tournaments/${tournamentId}/category/1/level/1?page=1`,
    allowedRoles: [Role.ADMIN, Role.JUEZ],
  },
  {
    method: "get",
    label: "GET /api/tournaments/:tid/sheets",
    path: ({ tournamentId }) => `/api/tournaments/${tournamentId}/sheets`,
    allowedRoles: [Role.ADMIN, Role.GIMNASIO, Role.JUEZ],
  },
  {
    method: "post",
    label: "POST /api/tournaments/:tid/sheets",
    path: ({ tournamentId }) => `/api/tournaments/${tournamentId}/sheets`,
    allowedRoles: [Role.ADMIN],
  },
  {
    method: "get",
    label: "GET /api/tournaments/not-in/:tid/category/:cid/level/:lid/gym/:gid",
    path: ({ userId, tournamentId }) =>
      `/api/tournaments/not-in/${tournamentId}/category/1/level/1/gym/${userId}?page=1`,
    allowedRoles: [Role.ADMIN, Role.GIMNASIO],
  },
  {
    method: "get",
    label: "GET /api/tournaments/:id",
    path: ({ tournamentId }) => `/api/tournaments/${tournamentId}`,
    allowedRoles: [Role.ADMIN, Role.GIMNASIO],
  },
  {
    method: "post",
    label: "POST /api/tournaments",
    path: () => "/api/tournaments",
    allowedRoles: [Role.ADMIN],
    body: () => ({}),
  },
  {
    method: "put",
    label: "PUT /api/tournaments/:id",
    path: ({ tournamentId }) => `/api/tournaments/${tournamentId}`,
    allowedRoles: [Role.ADMIN],
    body: () => ({}),
  },
  {
    method: "delete",
    label: "DELETE /api/tournaments/:tid/member/:mid",
    path: ({ tournamentId }) => `/api/tournaments/${tournamentId}/member/${MISSING_ID}`,
    allowedRoles: [Role.ADMIN, Role.GIMNASIO],
  },
  {
    method: "delete",
    label: "DELETE /api/tournaments/:id",
    path: () => `/api/tournaments/${MISSING_ID}`,
    allowedRoles: [Role.ADMIN],
  },
];

const sendRequest = (
  client: ReturnType<typeof request.agent> | ReturnType<typeof request>,
  route: RouteEntry,
  ctx: { userId: number; tournamentId: number },
) => {
  const url = route.path(ctx);
  const req = client[route.method](url);
  return route.body ? req.send(route.body(ctx)) : req;
};

describe("Matriz de autorización de endpoints", () => {
  describe.each(ROUTES)("$label", (route) => {
    it("responde 401 sin sesión", async () => {
      const tournament = await seedTournament();
      const res = await sendRequest(request(app), route, {
        userId: 1,
        tournamentId: tournament.id,
      });
      expect(res.status).toBe(401);
    });

    it.each(ALL_ROLES)("evalúa permisos para el rol %s", async (role) => {
      const tournament = await seedTournament();
      mockSheetsSuccess();
      const { agent, user } = await loginAs(role);
      const res = await sendRequest(agent, route, {
        userId: user.id,
        tournamentId: tournament.id,
      });

      if (route.allowedRoles.includes(role)) {
        expect([401, 403]).not.toContain(res.status);
      } else {
        expect(res.status).toBe(403);
      }
    });
  });

  describe("POST /api/users/refresh-token", () => {
    it("responde 401 sin cookie de refresh", async () => {
      const res = await request(app).post("/api/users/refresh-token");
      expect(res.status).toBe(401);
      expect(res.body.redirect).toBe(true);
    });

    it.each(ALL_ROLES)("permite renovar sesión al rol %s", async (role) => {
      const { agent } = await loginAs(role);
      const res = await agent.post("/api/users/refresh-token");
      expect(res.status).toBe(200);
    });
  });

  describe("Ataques sobre JWT y cookies firmadas", () => {
    const basePayload = {
      userId: 1,
      role: Role.ADMIN,
      full_name: "Admin",
    };

    it.each([
      {
        name: "cookie sin firma",
        cookie: cookieHeader(
          "accessToken",
          generateToken(basePayload, env.JWT_SECRET),
        ),
        expectedStatus: 401,
      },
      {
        name: "cookie con firma adulterada",
        cookie: cookieHeader(
          "accessToken",
          signCookieValue(
            generateToken(basePayload, env.JWT_SECRET),
            env.COOKIE_SECRET,
          ).slice(0, -2) + "XX",
        ),
        expectedStatus: 401,
      },
      {
        name: "JWT expirado",
        cookie: cookieHeader(
          "accessToken",
          signCookieValue(
            makeExpiredToken(basePayload, env.JWT_SECRET),
            env.COOKIE_SECRET,
          ),
        ),
        expectedStatus: 401,
      },
      {
        name: "JWT firmado con otro secreto",
        cookie: cookieHeader(
          "accessToken",
          signCookieValue(makeWrongSecretToken(basePayload), env.COOKIE_SECRET),
        ),
        expectedStatus: 401,
      },
      {
        name: "refreshToken usado como accessToken",
        cookie: cookieHeader(
          "accessToken",
          signCookieValue(
            generateToken(basePayload, env.JWT_REFRESH_SECRET),
            env.COOKIE_SECRET,
          ),
        ),
        expectedStatus: 401,
      },
      {
        name: "JWT con alg: none",
        cookie: cookieHeader(
          "accessToken",
          signCookieValue(makeAlgNoneToken(basePayload), env.COOKIE_SECRET),
        ),
        expectedStatus: 401,
      },
      {
        name: "JWT válido con rol inexistente",
        cookie: cookieHeader(
          "accessToken",
          signCookieValue(
            generateToken({ ...basePayload, role: "SuperHeroe" }, env.JWT_SECRET),
            env.COOKIE_SECRET,
          ),
        ),
        expectedStatus: 403,
      },
    ])("rechaza $name con $expectedStatus", async ({ cookie, expectedStatus }) => {
      const res = await request(app)
        .get("/api/tournaments/date")
        .set("Cookie", cookie);

      expect(res.status).toBe(expectedStatus);
    });
  });

  describe("Autenticación Bearer en /api/cron/*", () => {
    it.each(["/api/cron/ping", "/api/cron/export", "/api/cron/categories"])(
      "protege %s contra accesos sin secreto o con secreto inválido",
      async (path) => {
        const noHeader = await request(app).get(path);
        expect(noHeader.status).toBe(401);

        const wrongSameLength = await request(app)
          .get(path)
          .set("Authorization", `Bearer ${"x".repeat(env.CRON_SECRET.length)}`);
        expect(wrongSameLength.status).toBe(401);

        const wrongLength = await request(app)
          .get(path)
          .set("Authorization", "Bearer corto");
        expect(wrongLength.status).toBe(401);

        const valid = await request(app)
          .get(path)
          .set("Authorization", `Bearer ${env.CRON_SECRET}`);
        expect(valid.status).toBe(200);
      },
    );
  });
});

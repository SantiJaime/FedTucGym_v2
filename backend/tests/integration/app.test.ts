import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app";

describe("App transversal (seguridad, CORS, parsers y rutas retiradas)", () => {
  it("aplica headers de seguridad Helmet y oculta x-powered-by", async () => {
    const res = await request(app).get("/api/users/me");

    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBeDefined();
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  describe("CORS en entorno no productivo", () => {
    it("permite el origen http://localhost:5173 con credenciales", async () => {
      const res = await request(app)
        .get("/api/users/me")
        .set("Origin", "http://localhost:5173");

      expect(res.headers["access-control-allow-origin"]).toBe(
        "http://localhost:5173",
      );
      expect(res.headers["access-control-allow-credentials"]).toBe("true");
    });

    it("no refleja orígenes no permitidos en access-control-allow-origin", async () => {
      const res = await request(app)
        .get("/api/users/me")
        .set("Origin", "https://evil.example");

      expect(res.headers["access-control-allow-origin"]).toBe(
        "http://localhost:5173",
      );
      expect(res.headers["access-control-allow-origin"]).not.toBe(
        "https://evil.example",
      );
    });

    it("funciona normalmente sin header Origin", async () => {
      const res = await request(app).get("/api/users/me");

      expect(res.status).toBe(401);
      expect(res.headers["access-control-allow-origin"]).toBe(
        "http://localhost:5173",
      );
    });
  });

  it("responde 400 ante JSON mal formado", async () => {
    const res = await request(app)
      .post("/api/users/login")
      .set("Content-Type", "application/json")
      .send('{"full_name": "roto"');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      status: "fail",
      error: "El cuerpo de la petición no es válido",
    });
  });

  it("responde 413 cuando el cuerpo excede el límite de express.json", async () => {
    const oversized = "a".repeat(120 * 1024);
    const res = await request(app)
      .post("/api/users/login")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ full_name: oversized, password: "Password123!" }));

    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      status: "fail",
      error: "El cuerpo de la petición es demasiado grande",
    });
  });

  it.each([
    ["GET", "/api/no-existe"],
    ["GET", "/api/puntajes/1"],
    ["GET", "/api/members"],
    ["GET", "/api/tournaments"],
  ])("responde 404 para %s %s (inexistente o retirado)", async (method, path) => {
    const req = method === "GET" ? request(app).get(path) : request(app).post(path);
    const res = await req;

    expect(res.status).toBe(404);
  });
});

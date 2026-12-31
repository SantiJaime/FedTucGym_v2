import jwt from "jsonwebtoken";
import { describe, expect, it, vi } from "vitest";
import { generateToken, verifyToken } from "../../../src/utils/jwt.config";

const SECRET = "unit-jwt-secret-key-32-characters!!";
const payload = { userId: 7, role: "Administrador", full_name: "Admin Test" };

describe("jwt.config", () => {
  it("genera tokens HS256 con jti únicos incluso en el mismo instante", () => {
    const t1 = generateToken(payload, SECRET);
    const t2 = generateToken(payload, SECRET);

    expect(t1).not.toBe(t2);
    const d1 = jwt.decode(t1, { complete: true })!;
    const d2 = jwt.decode(t2, { complete: true })!;
    expect(d1.header.alg).toBe("HS256");
    expect((d1.payload as jwt.JwtPayload).jti).not.toBe(
      (d2.payload as jwt.JwtPayload).jti,
    );
  });

  it("verifica un token válido y devuelve el payload", () => {
    const token = generateToken(payload, SECRET, 120);
    const decoded = verifyToken(token, SECRET);

    expect(decoded.userId).toBe(payload.userId);
    expect(decoded.role).toBe(payload.role);
    expect(decoded.full_name).toBe(payload.full_name);
  });

  it("rechaza tokens expirados", () => {
    const token = generateToken(payload, SECRET, -5);
    expect(() => verifyToken(token, SECRET)).toThrow(jwt.TokenExpiredError);
  });

  it("rechaza tokens firmados con otro secreto", () => {
    const token = generateToken(payload, "otro-secreto");
    expect(() => verifyToken(token, SECRET)).toThrow(jwt.JsonWebTokenError);
  });

  it("rechaza tokens con alg: none", () => {
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    expect(() => verifyToken(`${header}.${body}.`, SECRET)).toThrow(
      jwt.JsonWebTokenError,
    );
  });

  it("lanza error si jwt.verify devuelve un string", () => {
    vi.spyOn(jwt, "verify").mockReturnValueOnce("raw-string" as never);
    expect(() => verifyToken("fake", SECRET)).toThrow("Error desconocido de JWT");
  });
});

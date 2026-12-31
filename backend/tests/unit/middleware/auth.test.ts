import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { describe, expect, it, vi } from "vitest";
import { env } from "../../../src/config/env";
import { Role } from "../../../src/constants/const";
import { authMiddleware } from "../../../src/middleware/auth";
import { refreshAuthMiddleware } from "../../../src/middleware/refreshAuth";
import { generateToken } from "../../../src/utils/jwt.config";

const createMockRes = () => {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
};

describe("authMiddleware y refreshAuthMiddleware", () => {
  describe("authMiddleware", () => {
    it("responde 401 si no existe cookie accessToken", () => {
      const req = { signedCookies: {} } as unknown as Request;
      const res = createMockRes();
      const next = vi.fn() as unknown as NextFunction;

      authMiddleware([Role.ADMIN])(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it("asigna req.user y llama next() cuando el rol está permitido", () => {
      const token = generateToken(
        { userId: 5, role: Role.GIMNASIO, full_name: "Gym 5" },
        env.JWT_SECRET,
      );
      const req = { signedCookies: { accessToken: token } } as unknown as Request;
      const res = createMockRes();
      const next = vi.fn() as unknown as NextFunction;

      authMiddleware([Role.GIMNASIO, Role.ADMIN])(req, res, next);
      expect(next).toHaveBeenCalledTimes(1);
      expect(req.user?.userId).toBe(5);
      expect(req.user?.role).toBe(Role.GIMNASIO);
    });

    it("responde 403 si el rol no está permitido o es desconocido", () => {
      const judgeToken = generateToken(
        { userId: 2, role: Role.JUEZ, full_name: "Juez" },
        env.JWT_SECRET,
      );
      const res1 = createMockRes();
      const next1 = vi.fn() as unknown as NextFunction;
      authMiddleware([Role.ADMIN])(
        { signedCookies: { accessToken: judgeToken } } as unknown as Request,
        res1,
        next1,
      );
      expect(res1.status).toHaveBeenCalledWith(403);
      expect(next1).not.toHaveBeenCalled();

      const fakeRoleToken = generateToken(
        { userId: 2, role: "Desconocido", full_name: "Fake" },
        env.JWT_SECRET,
      );
      const res2 = createMockRes();
      authMiddleware([Role.ADMIN])(
        { signedCookies: { accessToken: fakeRoleToken } } as unknown as Request,
        res2,
        vi.fn(),
      );
      expect(res2.status).toHaveBeenCalledWith(403);
    });

    it("propaga JsonWebTokenError si el token es inválido", () => {
      const req = {
        signedCookies: { accessToken: "invalido" },
      } as unknown as Request;
      expect(() =>
        authMiddleware([Role.ADMIN])(req, createMockRes(), vi.fn()),
      ).toThrow(jwt.JsonWebTokenError);
    });
  });

  describe("refreshAuthMiddleware", () => {
    it("responde 401 con redirect:true si no existe cookie refreshToken", () => {
      const req = { signedCookies: {} } as unknown as Request;
      const res = createMockRes();
      const next = vi.fn() as unknown as NextFunction;

      refreshAuthMiddleware([Role.ADMIN])(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ redirect: true }),
      );
      expect(next).not.toHaveBeenCalled();
    });

    it("asigna req.user y llama next() cuando el refreshToken es válido", () => {
      const token = generateToken(
        { userId: 9, role: Role.ADMIN, full_name: "Admin 9" },
        env.JWT_REFRESH_SECRET,
      );
      const req = { signedCookies: { refreshToken: token } } as unknown as Request;
      const res = createMockRes();
      const next = vi.fn() as unknown as NextFunction;

      refreshAuthMiddleware([Role.ADMIN])(req, res, next);
      expect(next).toHaveBeenCalledTimes(1);
      expect(req.user?.userId).toBe(9);
    });

    it("responde 403 si el rol del refreshToken no está permitido", () => {
      const token = generateToken(
        { userId: 9, role: Role.GIMNASIO, full_name: "Gym 9" },
        env.JWT_REFRESH_SECRET,
      );
      const res = createMockRes();
      refreshAuthMiddleware([Role.ADMIN])(
        { signedCookies: { refreshToken: token } } as unknown as Request,
        res,
        vi.fn(),
      );
      expect(res.status).toHaveBeenCalledWith(403);
    });
  });
});

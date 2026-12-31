import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { DatabaseError } from "pg";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AppError } from "../../../src/errors/app.error";
import { errorHandler } from "../../../src/errors/error.middleware";

const createMockRes = (headersSent = false) => {
  const res = {
    headersSent,
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
};

describe("errorHandler y AppError", () => {
  const req = {} as Request;

  it("delega a next(err) cuando los headers ya fueron enviados", () => {
    const res = createMockRes(true);
    const next = vi.fn() as unknown as NextFunction;
    const err = new Error("ya enviado");

    errorHandler(err, req, res, next);
    expect(next).toHaveBeenCalledWith(err);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("traduce ZodError a 400 con mensaje unido", () => {
    const res = createMockRes();
    const parsed = z.object({ page: z.number().min(1) }).safeParse({ page: 0 });
    expect(parsed.success).toBe(false);

    errorHandler(parsed.error!, req, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "fail" }),
    );
  });

  it.each([
    [AppError.badRequest("bad"), 400, "fail"],
    [AppError.unauthorized("unauth"), 401, "fail"],
    [AppError.forbidden("forb"), 403, "fail"],
    [AppError.notFound("nf"), 404, "fail"],
    [AppError.conflict("conf"), 409, "fail"],
    [AppError.internal("boom"), 500, "error"],
    [AppError.badGateway("gw"), 502, "error"],
  ])("maneja AppError con status $1", (err, status, bodyStatus) => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = createMockRes();

    errorHandler(err, req, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(status);
    expect(res.json).toHaveBeenCalledWith({
      status: bodyStatus,
      error: err.message,
    });
    if (status >= 500) expect(errSpy).toHaveBeenCalled();
  });

  it.each([
    ["23505", 409, "Ya existe un registro con esos datos"],
    ["23503", 409, "La operación referencia un registro inexistente o que está en uso"],
    ["23P01", 409, "Los datos se superponen con otro registro"],
    ["23502", 400, "Falta un dato obligatorio"],
    ["23514", 400, "Los datos enviados no son válidos"],
    ["22001", 400, "Uno de los valores es demasiado largo"],
    ["22003", 400, "Uno de los valores numéricos está fuera de rango"],
    ["22007", 400, "La fecha no es válida"],
    ["22008", 400, "La fecha no es válida"],
    ["22P02", 400, "Los datos enviados no son válidos"],
    ["08006", 503, "El servicio no está disponible, intente nuevamente en unos minutos"],
    ["53300", 503, "El servicio no está disponible, intente nuevamente en unos minutos"],
    ["57014", 503, "El servicio no está disponible, intente nuevamente en unos minutos"],
    ["XX000", 500, "Algo salió muy mal en el servidor"],
  ])(
    "traduce DatabaseError %s a %d sin registrar err.detail",
    (code, expectedStatus, expectedError) => {
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const dbErr = new DatabaseError("db error", 0, "error");
      dbErr.code = code;
      dbErr.detail = "Key (dni)=(40123456) already exists.";

      const res = createMockRes();
      errorHandler(dbErr, req, res, vi.fn());

      expect(res.status).toHaveBeenCalledWith(expectedStatus);
      expect(res.json).toHaveBeenCalledWith({
        status: expectedStatus >= 500 ? "error" : "fail",
        error: expectedError,
      });
      const loggedText = JSON.stringify(errSpy.mock.calls);
      expect(loggedText).not.toContain("40123456");
    },
  );

  it("traduce errores de JWT (inválido y expirado) a 401", () => {
    const res1 = createMockRes();
    errorHandler(new jwt.JsonWebTokenError("invalid"), req, res1, vi.fn());
    expect(res1.status).toHaveBeenCalledWith(401);

    const res2 = createMockRes();
    errorHandler(new jwt.TokenExpiredError("expired", new Date()), req, res2, vi.fn());
    expect(res2.status).toHaveBeenCalledWith(401);
  });

  it("traduce errores de body parser (413 y 400)", () => {
    const resLarge = createMockRes();
    errorHandler({ status: 413, type: "entity.too.large" }, req, resLarge, vi.fn());
    expect(resLarge.status).toHaveBeenCalledWith(413);
    expect(resLarge.json).toHaveBeenCalledWith({
      status: "fail",
      error: "El cuerpo de la petición es demasiado grande",
    });

    const resParse = createMockRes();
    errorHandler({ status: 400, type: "entity.parse.failed" }, req, resParse, vi.fn());
    expect(resParse.status).toHaveBeenCalledWith(400);
    expect(resParse.json).toHaveBeenCalledWith({
      status: "fail",
      error: "El cuerpo de la petición no es válido",
    });
  });

  it("traduce URIError a 400 y errores desconocidos a 500 genérico", () => {
    const resUri = createMockRes();
    errorHandler(new URIError("bad uri"), req, resUri, vi.fn());
    expect(resUri.status).toHaveBeenCalledWith(400);

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const resUnknown = createMockRes();
    errorHandler(new Error("secreto interno"), req, resUnknown, vi.fn());
    expect(resUnknown.status).toHaveBeenCalledWith(500);
    expect(resUnknown.json).toHaveBeenCalledWith({
      status: "error",
      error: "Algo salió muy mal en el servidor",
    });
    expect(errSpy).toHaveBeenCalled();
  });
});

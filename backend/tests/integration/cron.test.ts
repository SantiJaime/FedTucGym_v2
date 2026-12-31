import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../../src/app";
import { env } from "../../src/config/env";
import { Role } from "../../src/constants/const";
import pool from "../../src/database/db.config";
import { seedUser } from "../helpers/auth";
import {
  dateOffsetArgentina,
  futureDate,
  seedMember,
  seedTournament,
} from "../helpers/factories";
import { mockSheetsHttpError, mockSheetsSuccess, sheetsFetchMock } from "../helpers/fakes";

const authHeader = `Bearer ${env.CRON_SECRET}`;

describe("Tareas programadas (/api/cron)", () => {
  it("GET /ping verifica que la base de datos responde", async () => {
    const res = await request(app)
      .get("/api/cron/ping")
      .set("Authorization", authHeader);

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Base de datos activa");
  });

  it("GET /export exporta solo cerrados sin exported_at y tolera fallas parciales", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const openT = await seedTournament({
      name: "Abierto",
      inscription_date_end: futureDate(5),
    });
    const alreadyExported = await seedTournament({
      name: "Ya Exportado",
      startDate: dateOffsetArgentina(-10),
      endDate: dateOffsetArgentina(-8),
      inscription_date_end: dateOffsetArgentina(-20),
      exported_at: new Date(),
    });
    const pendingFail = await seedTournament({
      name: "Falla Export",
      startDate: dateOffsetArgentina(5),
      endDate: dateOffsetArgentina(7),
      inscription_date_end: dateOffsetArgentina(-2),
    });
    const pendingOk = await seedTournament({
      name: "OK Export",
      startDate: dateOffsetArgentina(6),
      endDate: dateOffsetArgentina(8),
      inscription_date_end: dateOffsetArgentina(-1),
    });

    mockSheetsHttpError(500);
    mockSheetsSuccess("https://docs.google.com/spreadsheets/d/ok");

    const res = await request(app)
      .get("/api/cron/export")
      .set("Authorization", authHeader);

    expect(res.status).toBe(200);
    expect(sheetsFetchMock).toHaveBeenCalledTimes(2);
    expect(errSpy).toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalled();

    const { rows } = await pool.query<{ id: number; exported_at: Date | null }>(
      "SELECT id, exported_at FROM tournaments ORDER BY id",
    );
    const byId = new Map(rows.map((r) => [r.id, r.exported_at]));
    expect(byId.get(openT.id)).toBeNull();
    expect(byId.get(alreadyExported.id)).not.toBeNull();
    expect(byId.get(pendingFail.id)).toBeNull();
    expect(byId.get(pendingOk.id)).not.toBeNull();
  });

  it("GET /export registra error 'desconocido' y no marca exported_at ante rechazo no-Error", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const pending = await seedTournament({
      name: "Rechazo Plano",
      startDate: dateOffsetArgentina(5),
      endDate: dateOffsetArgentina(7),
      inscription_date_end: dateOffsetArgentina(-1),
    });

    sheetsFetchMock.mockRejectedValueOnce("timeout plano");

    const res = await request(app)
      .get("/api/cron/export")
      .set("Authorization", authHeader);

    expect(res.status).toBe(200);
    expect(errSpy).toHaveBeenCalledWith(
      `Error al exportar el torneo ${pending.id}:`,
      "desconocido",
    );

    const { rows } = await pool.query<{ exported_at: Date | null }>(
      "SELECT exported_at FROM tournaments WHERE id = $1",
      [pending.id],
    );
    expect(rows[0].exported_at).toBeNull();
  });

  it("GET /categories recalcula edad y categoría en BD mediante el procedimiento SQL", async () => {
    const gym = await seedUser({ role: Role.GIMNASIO });
    const currentYear = Number(
      new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Argentina/Buenos_Aires",
      }).slice(0, 4),
    );
    const birthYear = currentYear - 12; // Infantil (4)
    const member = await seedMember({
      id_gym: gym.id,
      birth_date: `${birthYear}-05-10`,
      age: 5,
      id_category: 7,
    });

    const res = await request(app)
      .get("/api/cron/categories")
      .set("Authorization", authHeader);

    expect(res.status).toBe(200);

    const { rows } = await pool.query<{ age: number; id_category: number }>(
      "SELECT age, id_category FROM members WHERE id = $1",
      [member.id],
    );
    expect(rows[0]).toEqual({ age: 12, id_category: 4 });
  });
});

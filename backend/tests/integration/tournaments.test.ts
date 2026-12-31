import { describe, expect, it, vi } from "vitest";
import { env } from "../../src/config/env";
import { Role } from "../../src/constants/const";
import pool from "../../src/database/db.config";
import { loginAs, seedUser } from "../helpers/auth";
import {
  MISSING_ID,
  createTournamentBody,
  dateOffsetArgentina,
  futureDate,
  seedMember,
  seedRegistration,
  seedTournament,
} from "../helpers/factories";
import {
  getLastSheetsPayload,
  mockSheetsHttpError,
  mockSheetsRejectedBody,
  mockSheetsSuccess,
  sheetsFetchMock,
} from "../helpers/fakes";

describe("Torneos, inscriptos y Google Sheets (/api/tournaments)", () => {
  describe("CRUD y reglas de fechas", () => {
    it("crea un torneo válido con date_range inclusivo [start,end] y persiste en BD", async () => {
      const { agent } = await loginAs(Role.ADMIN);
      const payload = createTournamentBody({
        name: "Torneo Provincial 2027",
        startDate: futureDate(30),
        endDate: futureDate(32),
        inscription_date_end: futureDate(15),
      });

      const res = await agent.post("/api/tournaments").send(payload);
      expect(res.status).toBe(201);
      expect(res.body.tournament.name).toBe("Torneo Provincial 2027");

      const { rows } = await pool.query<{ date_range: string }>(
        "SELECT date_range::text FROM tournaments WHERE id = $1",
        [res.body.tournament.id],
      );
      expect(rows[0].date_range).toBe(
        `[${payload.startDate},${futureDate(33)})`,
      );
    });

    it.each([
      {
        label: "endDate anterior a startDate",
        overrides: {
          startDate: futureDate(20),
          endDate: futureDate(18),
          inscription_date_end: futureDate(10),
        },
      },
      {
        label: "inscription_date_end igual a startDate",
        overrides: {
          startDate: futureDate(20),
          endDate: futureDate(22),
          inscription_date_end: futureDate(20),
        },
      },
      {
        label: "inscription_date_end posterior a startDate",
        overrides: {
          startDate: futureDate(20),
          endDate: futureDate(22),
          inscription_date_end: futureDate(21),
        },
      },
    ])("rechaza torneo cuando $label", async ({ overrides }) => {
      const { agent } = await loginAs(Role.ADMIN);
      const res = await agent
        .post("/api/tournaments")
        .send(createTournamentBody(overrides));

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/fechas no son/i);
    });

    it("actualiza y elimina torneos existentes y devuelve 404 para inexistentes", async () => {
      const { agent } = await loginAs(Role.ADMIN);
      const tournament = await seedTournament({ name: "Original" });

      const getMissing = await agent.get(`/api/tournaments/${MISSING_ID}`);
      expect(getMissing.status).toBe(404);

      const getOk = await agent.get(`/api/tournaments/${tournament.id}`);
      expect(getOk.status).toBe(200);
      expect(getOk.body.tournament.name).toBe("Original");

      const updateBody = createTournamentBody({ name: "Renombrado" });
      const putRes = await agent
        .put(`/api/tournaments/${tournament.id}`)
        .send(updateBody);
      expect(putRes.status).toBe(200);
      expect(putRes.body.tournament.name).toBe("Renombrado");

      const putMissing = await agent
        .put(`/api/tournaments/${MISSING_ID}`)
        .send(updateBody);
      expect(putMissing.status).toBe(404);

      const delRes = await agent.delete(`/api/tournaments/${tournament.id}`);
      expect(delRes.status).toBe(200);

      const delMissing = await agent.delete(`/api/tournaments/${MISSING_ID}`);
      expect(delMissing.status).toBe(404);
    });
  });

  describe("Listados por fecha (vigentes y pasados paginados)", () => {
    it("GET /date devuelve solo torneos con inscripción abierta ordenados ascendentemente", async () => {
      const { agent } = await loginAs(Role.GIMNASIO);
      await seedTournament({
        name: "Cerrado",
        inscription_date_end: dateOffsetArgentina(-1),
      });
      await seedTournament({
        name: "Tardio",
        inscription_date_end: dateOffsetArgentina(10),
      });
      await seedTournament({
        name: "Hoy",
        inscription_date_end: dateOffsetArgentina(0),
      });

      const res = await agent.get("/api/tournaments/date");
      expect(res.status).toBe(200);
      expect(res.body.tournaments.map((t: { name: string }) => t.name)).toEqual([
        "Hoy",
        "Tardio",
      ]);
    });

    it("GET /date/past pagina torneos cerrados de a 10 en orden descendente por inicio", async () => {
      const { agent } = await loginAs(Role.JUEZ);
      await seedTournament({
        name: "Abierto",
        inscription_date_end: dateOffsetArgentina(5),
      });
      for (let i = 1; i <= 12; i += 1) {
        await seedTournament({
          name: `Pasado ${String(i).padStart(2, "0")}`,
          startDate: dateOffsetArgentina(-100 + i),
          endDate: dateOffsetArgentina(-99 + i),
          inscription_date_end: dateOffsetArgentina(-120 + i),
        });
      }

      const page1 = await agent.get("/api/tournaments/date/past?page=1");
      expect(page1.status).toBe(200);
      expect(page1.body.tournaments).toHaveLength(10);
      expect(page1.body.tournaments[0].name).toBe("Pasado 12");
      expect(page1.body.paginationInfo).toEqual({
        totalCount: 12,
        hasMore: true,
        page: 1,
      });

      const page2 = await agent.get("/api/tournaments/date/past?page=2");
      expect(page2.status).toBe(200);
      expect(page2.body.tournaments).toHaveLength(2);
      expect(page2.body.paginationInfo).toEqual({
        totalCount: 12,
        hasMore: false,
        page: 2,
      });
    });
  });

  describe("Inscriptos, disponibles y bajas", () => {
    it("consulta inscriptos por categoría y nivel con orden estable y 404 cuando está vacío", async () => {
      const { agent: juezAgent } = await loginAs(Role.JUEZ);
      const gym = await seedUser({ role: Role.GIMNASIO, full_name: "Gym Norte" });
      const tournament = await seedTournament();
      const m2 = await seedMember({
        id_gym: gym.id,
        full_name: "Zoe Alba",
        id_category: 2,
        id_level: 3,
      });
      const m1 = await seedMember({
        id_gym: gym.id,
        full_name: "Ana Diaz",
        id_category: 2,
        id_level: 3,
      });
      await seedRegistration({ id_member: m2.id, id_tournament: tournament.id });
      await seedRegistration({ id_member: m1.id, id_tournament: tournament.id });

      const res = await juezAgent.get(
        `/api/tournaments/${tournament.id}/category/2/level/3?page=1`,
      );
      expect(res.status).toBe(200);
      expect(
        res.body.membersTournaments.map((m: { full_name: string }) => m.full_name),
      ).toEqual(["Ana Diaz", "Zoe Alba"]);

      const empty = await juezAgent.get(
        `/api/tournaments/${tournament.id}/category/6/level/10?page=1`,
      );
      expect(empty.status).toBe(404);
    });

    it("separa inscriptos y disponibles por gimnasio y bloquea acceso ajeno con 403", async () => {
      const { agent: agentA, user: gymA } = await loginAs({
        role: Role.GIMNASIO,
        full_name: "Gym A",
      });
      const gymB = await seedUser({ role: Role.GIMNASIO, full_name: "Gym B" });
      const tournament = await seedTournament();
      const inscripta = await seedMember({
        id_gym: gymA.id,
        full_name: "Inscripta",
        id_category: 1,
        id_level: 1,
      });
      const disponible = await seedMember({
        id_gym: gymA.id,
        full_name: "Disponible",
        id_category: 1,
        id_level: 1,
      });
      await seedRegistration({
        id_member: inscripta.id,
        id_tournament: tournament.id,
      });

      const forbiddenGym = await agentA.get(
        `/api/tournaments/${tournament.id}/category/1/level/1/gym/${gymB.id}?page=1`,
      );
      expect(forbiddenGym.status).toBe(403);

      const forbiddenNotIn = await agentA.get(
        `/api/tournaments/not-in/${tournament.id}/category/1/level/1/gym/${gymB.id}?page=1`,
      );
      expect(forbiddenNotIn.status).toBe(403);

      const registeredRes = await agentA.get(
        `/api/tournaments/${tournament.id}/category/1/level/1/gym/${gymA.id}?page=1`,
      );
      expect(registeredRes.status).toBe(200);
      expect(registeredRes.body.membersTournaments).toHaveLength(1);
      expect(registeredRes.body.membersTournaments[0].id_member).toBe(
        inscripta.id,
      );

      const availableRes = await agentA.get(
        `/api/tournaments/not-in/${tournament.id}/category/1/level/1/gym/${gymA.id}?page=1`,
      );
      expect(availableRes.status).toBe(200);
      expect(availableRes.body.members).toHaveLength(1);
      expect(availableRes.body.members[0].id).toBe(disponible.id);

      const emptyGymRes = await agentA.get(
        `/api/tournaments/${tournament.id}/category/6/level/12/gym/${gymA.id}?page=1`,
      );
      expect(emptyGymRes.status).toBe(200);
      expect(emptyGymRes.body.membersTournaments).toEqual([]);
      expect(emptyGymRes.body.pagination.total).toBe(0);
    });

    it("aplica propiedad y cierre de inscripción en DELETE /:tid/member/:mid", async () => {
      const { agent: agentA, user: gymA } = await loginAs(Role.GIMNASIO);
      const { agent: adminAgent } = await loginAs(Role.ADMIN);
      const gymB = await seedUser({ role: Role.GIMNASIO });
      const memberA = await seedMember({ id_gym: gymA.id });
      const memberB = await seedMember({ id_gym: gymB.id });

      const openT = await seedTournament({
        inscription_date_end: futureDate(5),
      });
      const closedT = await seedTournament({
        startDate: dateOffsetArgentina(5),
        endDate: dateOffsetArgentina(7),
        inscription_date_end: dateOffsetArgentina(-1),
      });

      await seedRegistration({ id_member: memberA.id, id_tournament: openT.id });
      await seedRegistration({ id_member: memberB.id, id_tournament: openT.id });
      await seedRegistration({ id_member: memberA.id, id_tournament: closedT.id });

      // Otro gym → 404 y sigue inscripto
      const wrongGym = await agentA.delete(
        `/api/tournaments/${openT.id}/member/${memberB.id}`,
      );
      expect(wrongGym.status).toBe(404);

      // Torneo cerrado para gimnasio → 404 y sigue inscripto
      const closedGym = await agentA.delete(
        `/api/tournaments/${closedT.id}/member/${memberA.id}`,
      );
      expect(closedGym.status).toBe(404);

      // Propio gym en torneo abierto → 200
      const okGym = await agentA.delete(
        `/api/tournaments/${openT.id}/member/${memberA.id}`,
      );
      expect(okGym.status).toBe(200);

      // Admin puede dar de baja aún con torneo cerrado → 200
      const okAdmin = await adminAgent.delete(
        `/api/tournaments/${closedT.id}/member/${memberA.id}`,
      );
      expect(okAdmin.status).toBe(200);

      const remaining = await pool.query<{ id_member: number }>(
        "SELECT id_member FROM members_tournaments",
      );
      expect(remaining.rows).toEqual([{ id_member: memberB.id }]);
    });
  });

  describe("Integración con Google Sheets (S3, S10)", () => {
    it("GET /:tid/sheets devuelve URL codificada y 404 si el torneo no existe", async () => {
      const { agent } = await loginAs(Role.JUEZ);
      const tournament = await seedTournament({ name: "Copa Tucumán & Norte" });

      const okRes = await agent.get(`/api/tournaments/${tournament.id}/sheets`);
      expect(okRes.status).toBe(200);
      expect(okRes.body.scriptUrl).toBe(
        `${env.SHEETS_SCRIPT_URL}?sheet=${encodeURIComponent("Copa Tucumán & Norte")}`,
      );

      const missingRes = await agent.get(`/api/tournaments/${MISSING_ID}/sheets`);
      expect(missingRes.status).toBe(404);
    });

    it("POST /:tid/sheets envía SHEETS_SECRET y neutraliza fórmulas (=, +, -, @)", async () => {
      const { agent } = await loginAs(Role.ADMIN);
      const gym = await seedUser({ role: Role.GIMNASIO, full_name: "  @EvilGym" });
      const tournament = await seedTournament({ name: "Torneo Seguro" });
      const m1 = await seedMember({ id_gym: gym.id, full_name: "=SUM(A1:A2)" });
      const m2 = await seedMember({ id_gym: gym.id, full_name: "+1234" });
      const m3 = await seedMember({ id_gym: gym.id, full_name: "-cmd" });
      const m4 = await seedMember({ id_gym: gym.id, full_name: "Normal Name" });

      for (const m of [m1, m2, m3, m4]) {
        await seedRegistration({ id_member: m.id, id_tournament: tournament.id });
      }

      mockSheetsSuccess("https://docs.google.com/spreadsheets/d/exported");
      const res = await agent.post(`/api/tournaments/${tournament.id}/sheets`);

      expect(res.status).toBe(200);
      expect(res.body.url).toBe("https://docs.google.com/spreadsheets/d/exported");

      const payload = getLastSheetsPayload();
      expect(payload.secret).toBe(env.SHEETS_SECRET);
      expect(payload.tournamentName).toBe("Torneo Seguro");

      const names = payload.membersTournaments.map((m) => m.full_name);
      expect(names).toContain("'=SUM(A1:A2)");
      expect(names).toContain("'+1234");
      expect(names).toContain("'-cmd");
      expect(names).toContain("Normal Name");
      expect(payload.membersTournaments[0].gym).toBe("'  @EvilGym");
    });

    it("responde 502 cuando Google Sheets devuelve HTTP 500 o HTTP 200 sin url", async () => {
      const { agent } = await loginAs(Role.ADMIN);
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const tournament = await seedTournament();

      mockSheetsHttpError(500);
      const httpErrRes = await agent.post(
        `/api/tournaments/${tournament.id}/sheets`,
      );
      expect(httpErrRes.status).toBe(502);

      mockSheetsRejectedBody("No autorizado");
      const rejectedRes = await agent.post(
        `/api/tournaments/${tournament.id}/sheets`,
      );
      expect(rejectedRes.status).toBe(502);

      sheetsFetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
      const emptyBodyRes = await agent.post(
        `/api/tournaments/${tournament.id}/sheets`,
      );
      expect(emptyBodyRes.status).toBe(502);
      expect(errSpy).toHaveBeenCalled();
    });
  });
});

import { describe, expect, it } from "vitest";
import { Role } from "../../src/constants/const";
import pool from "../../src/database/db.config";
import { calcularEdadYCategoriaAl31Dic } from "../../src/utils/categories";
import { loginAs, seedUser } from "../helpers/auth";
import {
  MISSING_ID,
  createMemberBody,
  dateOffsetArgentina,
  futureDate,
  seedMember,
  seedRegistration,
  seedTournament,
} from "../helpers/factories";

describe("Alumnos e inscripciones (/api/members)", () => {
  describe("Aislamiento y control de propiedad por gimnasio (S1, S2)", () => {
    it("impide a Gimnasio A leer, crear, editar, borrar o inscribir alumnos de Gimnasio B", async () => {
      const { agent: agentA, user: gymA } = await loginAs({
        role: Role.GIMNASIO,
        full_name: "Gimnasio A",
      });
      const gymB = await seedUser({
        role: Role.GIMNASIO,
        full_name: "Gimnasio B",
      });
      const memberB = await seedMember({
        id_gym: gymB.id,
        full_name: "Lucia Externa",
      });
      const openTournament = await seedTournament({
        inscription_date_end: futureDate(5),
      });

      const listRes = await agentA.get(`/api/members/${gymB.id}?page=1`);
      expect(listRes.status).toBe(403);

      const getOneRes = await agentA.get(`/api/members/${gymA.id}/${memberB.id}`);
      expect(getOneRes.status).toBe(404);

      const createRes = await agentA
        .post("/api/members")
        .send(createMemberBody(gymB.id, { dni: 44556677 }));
      expect(createRes.status).toBe(403);
      const createdCheck = await pool.query(
        "SELECT 1 FROM members WHERE dni = 44556677",
      );
      expect(createdCheck.rows).toHaveLength(0);

      const patchRes = await agentA
        .patch(`/api/members/${memberB.id}`)
        .send(createMemberBody(gymA.id, { full_name: "Hackeado", dni: memberB.dni }));
      expect(patchRes.status).toBe(404);
      const memberBAfterPatch = await pool.query<{ full_name: string }>(
        "SELECT full_name FROM members WHERE id = $1",
        [memberB.id],
      );
      expect(memberBAfterPatch.rows[0].full_name).toBe("Lucia Externa");

      const deleteRes = await agentA.delete(`/api/members/${memberB.id}`);
      expect(deleteRes.status).toBe(404);
      const memberBAfterDelete = await pool.query(
        "SELECT 1 FROM members WHERE id = $1",
        [memberB.id],
      );
      expect(memberBAfterDelete.rows).toHaveLength(1);

      const registerRes = await agentA.post(
        `/api/members/${memberB.id}/tournament/${openTournament.id}`,
      );
      expect(registerRes.status).toBe(404);
      const regCheck = await pool.query(
        "SELECT 1 FROM members_tournaments WHERE id_member = $1 AND id_tournament = $2",
        [memberB.id, openTournament.id],
      );
      expect(regCheck.rows).toHaveLength(0);
    });

    it("permite al Administrador operar sobre alumnos de cualquier gimnasio", async () => {
      const { agent: adminAgent } = await loginAs(Role.ADMIN);
      const gym = await seedUser({ role: Role.GIMNASIO });

      const createRes = await adminAgent
        .post("/api/members")
        .send(createMemberBody(gym.id, { full_name: "Creado Por Admin", dni: 41234567 }));
      expect(createRes.status).toBe(201);
      const memberId = createRes.body.member.id;

      const listRes = await adminAgent.get(`/api/members/${gym.id}?page=1`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.members).toHaveLength(1);

      const getOneRes = await adminAgent.get(`/api/members/${gym.id}/${memberId}`);
      expect(getOneRes.status).toBe(200);

      const patchRes = await adminAgent
        .patch(`/api/members/${memberId}`)
        .send(createMemberBody(gym.id, { full_name: "Editado Admin", dni: 41234567 }));
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.member.full_name).toBe("Editado Admin");

      const deleteRes = await adminAgent.delete(`/api/members/${memberId}`);
      expect(deleteRes.status).toBe(200);
    });
  });

  describe("CRUD y reglas de negocio de alumnos", () => {
    it("calcula age e id_category en el servidor y persiste el alumno", async () => {
      const { agent, user: gym } = await loginAs(Role.GIMNASIO);
      const birth_date = "2015-03-10";
      const expected = calcularEdadYCategoriaAl31Dic(birth_date);

      const res = await agent.post("/api/members").send({
        ...createMemberBody(gym.id, { birth_date, dni: 45111222 }),
        age: 99,
        id_category: 6,
      });

      expect(res.status).toBe(201);
      expect(res.body.member.age).toBe(expected.age);
      expect(res.body.member.id_category).toBe(expected.id_category);

      const { rows } = await pool.query<{ age: number; id_category: number }>(
        "SELECT age, id_category FROM members WHERE id = $1",
        [res.body.member.id],
      );
      expect(rows[0]).toEqual({
        age: expected.age,
        id_category: expected.id_category,
      });
    });

    it("rechaza alumnos menores de 2 años con 400", async () => {
      const { agent, user: gym } = await loginAs(Role.GIMNASIO);
      const today = dateOffsetArgentina(0);

      const res = await agent
        .post("/api/members")
        .send(createMemberBody(gym.id, { birth_date: today }));

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/al menos 2 años/i);
    });

    it("rechaza DNI duplicado con 409", async () => {
      const { agent, user: gym } = await loginAs(Role.GIMNASIO);
      await seedMember({ id_gym: gym.id, dni: 40000111 });

      const res = await agent
        .post("/api/members")
        .send(createMemberBody(gym.id, { dni: 40000111 }));

      expect(res.status).toBe(409);
      expect(res.body.error).toBe("Ya existe un registro con esos datos");
    });

    it("devuelve 404 al editar o borrar un alumno inexistente", async () => {
      const { agent, user: gym } = await loginAs(Role.GIMNASIO);

      const patchRes = await agent
        .patch(`/api/members/${MISSING_ID}`)
        .send(createMemberBody(gym.id));
      expect(patchRes.status).toBe(404);

      const deleteRes = await agent.delete(`/api/members/${MISSING_ID}`);
      expect(deleteRes.status).toBe(404);
    });
  });

  describe("Filtros, orden estable y paginación", () => {
    it("filtra por nombre parcial, DNI, categoría y nivel", async () => {
      const { agent, user: gym } = await loginAs(Role.GIMNASIO);
      await seedMember({
        id_gym: gym.id,
        full_name: "Martina Gomez",
        dni: 42111222,
        id_category: 2,
        id_level: 3,
      });
      await seedMember({
        id_gym: gym.id,
        full_name: "Sofia Perez",
        dni: 42333444,
        id_category: 4,
        id_level: 5,
      });

      const byName = await agent.get(
        `/api/members/${gym.id}?page=1&full_name=martin`,
      );
      expect(byName.status).toBe(200);
      expect(byName.body.members).toHaveLength(1);
      expect(byName.body.members[0].full_name).toBe("Martina Gomez");

      const byDni = await agent.get(`/api/members/${gym.id}?page=1&dni=42333444`);
      expect(byDni.status).toBe(200);
      expect(byDni.body.members[0].full_name).toBe("Sofia Perez");

      const byCatLevel = await agent.get(
        `/api/members/${gym.id}?page=1&id_category=2&id_level=3`,
      );
      expect(byCatLevel.status).toBe(200);
      expect(byCatLevel.body.members).toHaveLength(1);
    });

    it("pagina de a 20 con orden estable (full_name, id) y valida page >= 1", async () => {
      const { agent, user: gym } = await loginAs(Role.GIMNASIO);
      for (let i = 1; i <= 25; i += 1) {
        await seedMember({
          id_gym: gym.id,
          full_name: `Alumna ${String(i).padStart(2, "0")}`,
        });
      }

      const badPage = await agent.get(`/api/members/${gym.id}?page=0`);
      expect(badPage.status).toBe(400);

      const page1 = await agent.get(`/api/members/${gym.id}?page=1`);
      expect(page1.status).toBe(200);
      expect(page1.body.members).toHaveLength(20);
      expect(page1.body.pagination).toEqual({
        total: 25,
        page: 1,
        perPage: 20,
        totalPages: 2,
      });
      expect(page1.body.members[0].full_name).toBe("Alumna 01");

      const page2 = await agent.get(`/api/members/${gym.id}?page=2`);
      expect(page2.status).toBe(200);
      expect(page2.body.members).toHaveLength(5);
      expect(page2.body.members[0].full_name).toBe("Alumna 21");

      const empty = await agent.get(`/api/members/${gym.id}?page=3`);
      expect(empty.status).toBe(404);
    });
  });

  describe("Inscripciones a torneos (S8 y concurrencia)", () => {
    it("permite inscribir en torneo abierto y el último día (hora de Argentina)", async () => {
      const { agent, user: gym } = await loginAs(Role.GIMNASIO);
      const member = await seedMember({ id_gym: gym.id });
      const lastDayTournament = await seedTournament({
        startDate: futureDate(10),
        endDate: futureDate(12),
        inscription_date_end: dateOffsetArgentina(0),
      });

      const res = await agent.post(
        `/api/members/${member.id}/tournament/${lastDayTournament.id}`,
      );
      expect(res.status).toBe(200);
      expect(res.body.member.paid).toBe(false);

      const { rows } = await pool.query(
        "SELECT paid FROM members_tournaments WHERE id_member = $1 AND id_tournament = $2",
        [member.id, lastDayTournament.id],
      );
      expect(rows).toEqual([{ paid: false }]);
    });

    it("bloquea inscripción en torneo cerrado para Gimnasio (404) pero la permite para Admin (200)", async () => {
      const { agent: gymAgent, user: gym } = await loginAs(Role.GIMNASIO);
      const { agent: adminAgent } = await loginAs(Role.ADMIN);
      const member = await seedMember({ id_gym: gym.id });
      const closedTournament = await seedTournament({
        startDate: dateOffsetArgentina(5),
        endDate: dateOffsetArgentina(7),
        inscription_date_end: dateOffsetArgentina(-1),
      });

      const gymRes = await gymAgent.post(
        `/api/members/${member.id}/tournament/${closedTournament.id}`,
      );
      expect(gymRes.status).toBe(404);

      const adminRes = await adminAgent.post(
        `/api/members/${member.id}/tournament/${closedTournament.id}`,
      );
      expect(adminRes.status).toBe(200);
    });

    it("rechaza inscripción duplicada con 409", async () => {
      const { agent, user: gym } = await loginAs(Role.GIMNASIO);
      const member = await seedMember({ id_gym: gym.id });
      const tournament = await seedTournament();
      await seedRegistration({ id_member: member.id, id_tournament: tournament.id });

      const res = await agent.post(
        `/api/members/${member.id}/tournament/${tournament.id}`,
      );
      expect(res.status).toBe(409);
      expect(res.body.error).toBe("El alumno ya está registrado en el torneo");
    });

    it("garantiza exclusión mutua ante dos inscripciones simultáneas (Promise.all)", async () => {
      const { agent, user: gym } = await loginAs(Role.GIMNASIO);
      const member = await seedMember({ id_gym: gym.id });
      const tournament = await seedTournament();

      const [r1, r2] = await Promise.all([
        agent.post(`/api/members/${member.id}/tournament/${tournament.id}`),
        agent.post(`/api/members/${member.id}/tournament/${tournament.id}`),
      ]);

      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);

      const { rows } = await pool.query(
        "SELECT COUNT(*)::int AS count FROM members_tournaments WHERE id_member = $1 AND id_tournament = $2",
        [member.id, tournament.id],
      );
      expect(rows[0].count).toBe(1);
    });
  });
});

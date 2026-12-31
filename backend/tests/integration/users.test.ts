import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import { Role } from "../../src/constants/const";
import pool from "../../src/database/db.config";
import { loginAs, seedUser } from "../helpers/auth";
import { MISSING_ID, createUserBody } from "../helpers/factories";

describe("Usuarios (/api/users)", () => {
  it("Admin crea usuario con contraseña hasheada y sin exponer password", async () => {
    const { agent } = await loginAs(Role.ADMIN);
    const payload = createUserBody({
      full_name: "Gimnasio Nuevo",
      password: "MiPassword123",
      id_role: 3,
    });

    const res = await agent.post("/api/users").send(payload);
    expect(res.status).toBe(201);
    expect(res.body.user).not.toHaveProperty("password");
    expect(res.body.user.full_name).toBe("Gimnasio Nuevo");

    const { rows } = await pool.query<{ password: string }>(
      "SELECT password FROM users WHERE id = $1",
      [res.body.user.id],
    );
    expect(rows[0].password).not.toBe("MiPassword123");
    expect(await bcrypt.compare("MiPassword123", rows[0].password)).toBe(true);

    const dupRes = await agent.post("/api/users").send(payload);
    expect(dupRes.status).toBe(409);
  });

  it("lista usuarios y por rol sin exponer password, y responde 404 si no existe", async () => {
    const { agent } = await loginAs(Role.ADMIN);
    await seedUser({ role: Role.GIMNASIO, full_name: "Gym Uno" });
    await seedUser({ role: Role.JUEZ, full_name: "Juez Uno" });

    const allRes = await agent.get("/api/users");
    expect(allRes.status).toBe(200);
    expect(allRes.body.users.length).toBeGreaterThanOrEqual(3);
    for (const u of allRes.body.users) {
      expect(u).not.toHaveProperty("password");
    }

    const gymsRes = await agent.get("/api/users/role/3");
    expect(gymsRes.status).toBe(200);
    expect(gymsRes.body.users).toHaveLength(1);
    expect(gymsRes.body.users[0].full_name).toBe("Gym Uno");
    expect(gymsRes.body.users[0]).not.toHaveProperty("password");

    const missingRes = await agent.get(`/api/users/${MISSING_ID}`);
    expect(missingRes.status).toBe(404);
  });

  describe("PATCH /api/users/:id (S6)", () => {
    it("permite al propio usuario y al Admin renombrar, y bloquea modificar a terceros", async () => {
      const { agent: gymAgent, user: gym } = await loginAs({
        role: Role.GIMNASIO,
        full_name: "Gym Original",
      });
      const { agent: adminAgent } = await loginAs({
        role: Role.ADMIN,
        full_name: "Admin Uno",
      });
      const other = await seedUser({
        role: Role.GIMNASIO,
        full_name: "Gym Existente",
      });

      const forbiddenRes = await gymAgent
        .patch(`/api/users/${other.id}`)
        .send({ full_name: "Robado" });
      expect(forbiddenRes.status).toBe(403);

      const dupNameRes = await gymAgent
        .patch(`/api/users/${gym.id}`)
        .send({ full_name: "gym existente" });
      expect(dupNameRes.status).toBe(404);
      const afterDup = await pool.query<{ full_name: string }>(
        "SELECT full_name FROM users WHERE id = $1",
        [gym.id],
      );
      expect(afterDup.rows[0].full_name).toBe("Gym Original");

      const selfRes = await gymAgent
        .patch(`/api/users/${gym.id}`)
        .send({ full_name: "Gym Renombrado" });
      expect(selfRes.status).toBe(200);
      expect(selfRes.body.user.full_name).toBe("Gym Renombrado");

      const adminRes = await adminAgent
        .patch(`/api/users/${other.id}`)
        .send({ full_name: "Gym Actualizado Por Admin" });
      expect(adminRes.status).toBe(200);
      expect(adminRes.body.user.full_name).toBe("Gym Actualizado Por Admin");
    });
  });
});

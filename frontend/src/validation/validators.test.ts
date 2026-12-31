import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemberValidatorSchema } from "./createMemberValidatorSchema";
import { createTournamentValidatorSchema } from "./createTournamentValidatorSchema";
import { filterMembersValidatorSchema } from "./filterMembersValidatorSchema";
import { filterScoresValidatorSchema } from "./filterScoresValidatorSchema";
import { loginValidatorSchema } from "./loginValidatorSchema";
import { registerValidatorSchema } from "./registerValidatorSchema";

const memberFactory = (overrides: Record<string, unknown> = {}) => ({
  full_name: "Ana María Pérez",
  birth_date: "2016-05-10",
  dni: "40123456",
  id_level: 1,
  ...overrides,
});

const tournamentFactory = (overrides: Record<string, unknown> = {}) => ({
  name: "Torneo Provincial",
  startDate: "2026-08-10",
  endDate: "2026-08-12",
  inscription_date_end: "2026-07-25",
  ...overrides,
});

describe("Validadores Yup del frontend", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("createMemberValidatorSchema", () => {
    it("acepta un alumno válido", async () => {
      await expect(createMemberValidatorSchema.isValid(memberFactory())).resolves.toBe(true);
    });

    it.each([
      ["fecha imposible", { birth_date: "2020-02-30" }],
      ["fecha futura", { birth_date: "2026-06-16" }],
      ["menor de 2 años en el límite", { birth_date: "2024-06-16" }],
      ["formato inválido", { birth_date: "10/05/2016" }],
      ["DNI con 6 dígitos", { dni: "123456" }],
      ["DNI con 9 dígitos", { dni: "123456789" }],
      ["DNI con letras", { dni: "4012345A" }],
      ["nivel sin seleccionar", { id_level: 0 }],
      ["nombre vacío", { full_name: "" }],
    ])("rechaza %s", async (_label, overrides) => {
      await expect(
        createMemberValidatorSchema.isValid(memberFactory(overrides)),
      ).resolves.toBe(false);
    });

    it("acepta alumno exactamente en el límite de 2 años y DNI de 7 u 8 dígitos", async () => {
      await expect(
        createMemberValidatorSchema.isValid(
          memberFactory({ birth_date: "2024-06-15", dni: "9123456" }),
        ),
      ).resolves.toBe(true);
    });
  });

  describe("createTournamentValidatorSchema", () => {
    it("acepta un torneo válido", async () => {
      await expect(
        createTournamentValidatorSchema.isValid(tournamentFactory()),
      ).resolves.toBe(true);
    });

    it.each([
      ["nombre menor a 3 caracteres", { name: "Ab" }],
      ["fecha de inicio pasada", { startDate: "2026-06-01" }],
      ["fecha imposible", { endDate: "2026-04-31" }],
      ["formato inválido", { inscription_date_end: "25-07-2026" }],
    ])("rechaza %s", async (_label, overrides) => {
      await expect(
        createTournamentValidatorSchema.isValid(tournamentFactory(overrides)),
      ).resolves.toBe(false);
    });
  });

  describe("filterMembersValidatorSchema", () => {
    it("acepta acentos, ñ y campos opcionales omitidos", async () => {
      await expect(
        filterMembersValidatorSchema.isValid({
          full_name: "Sofía Núñez",
          dni: "40123456",
          id_category: 1,
          id_level: 2,
          id_gym: 3,
        }),
      ).resolves.toBe(true);
    });

    it.each([
      ["nombre con números", { full_name: "Ana123" }],
      ["nombre con símbolos", { full_name: "Ana@Perez" }],
      ["DNI corto", { dni: "123456" }],
      ["DNI largo", { dni: "123456789" }],
      ["sin id_gym", { id_gym: undefined }],
    ])("rechaza %s", async (_label, overrides) => {
      await expect(
        filterMembersValidatorSchema.isValid({
          id_category: 0,
          id_level: 0,
          id_gym: 1,
          ...overrides,
        }),
      ).resolves.toBe(false);
    });
  });

  describe("filterScoresValidatorSchema, loginValidatorSchema y registerValidatorSchema", () => {
    it("exige categoría y nivel mayores a 0", async () => {
      await expect(
        filterScoresValidatorSchema.isValid({ id_category: 1, id_level: 1 }),
      ).resolves.toBe(true);
      await expect(
        filterScoresValidatorSchema.isValid({ id_category: 0, id_level: 1 }),
      ).resolves.toBe(false);
      await expect(
        filterScoresValidatorSchema.isValid({ id_category: 1, id_level: 0 }),
      ).resolves.toBe(false);
    });

    it("valida login y registro", async () => {
      await expect(
        loginValidatorSchema.isValid({ full_name: "Gym", password: "Password1" }),
      ).resolves.toBe(true);
      await expect(
        loginValidatorSchema.isValid({ full_name: "Gym", password: "corta" }),
      ).resolves.toBe(false);

      await expect(
        registerValidatorSchema.isValid({
          full_name: "Gym",
          password: "Password1",
          id_role: 3,
          id_category: 1,
        }),
      ).resolves.toBe(true);
      await expect(
        registerValidatorSchema.isValid({
          full_name: "Gym",
          password: "Password1",
          id_role: 0,
          id_category: 1,
        }),
      ).resolves.toBe(false);
    });
  });
});

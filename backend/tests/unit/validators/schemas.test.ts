import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BirthDateDTO, DateDTO } from "../../../src/schemas/date.schema";
import { IdDTO } from "../../../src/schemas/id.schema";
import { CreateMemberDTO, FilterMembersDTO } from "../../../src/schemas/members.shema";
import { PageDTO } from "../../../src/schemas/page.schema";
import { CreateTournamentDTO } from "../../../src/schemas/tournaments.schema";
import { CreateUserDTO, LoginUserDTO, UpdateUserDTO } from "../../../src/schemas/users.schema";

describe("Schemas de validación (Zod)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("IdDTO", () => {
    it.each([
      [0, true],
      [1, true],
      ["42", true],
      [-1, false],
      [1.5, false],
      ["abc", false],
      [NaN, false],
    ])("IdDTO(%j) -> success: %s", (input, expected) => {
      expect(IdDTO.safeParse(input).success).toBe(expected);
    });
  });

  describe("PageDTO", () => {
    it.each([
      [1, true],
      [10, true],
      [0, false],
      [-1, false],
      [1.5, false],
      [NaN, false],
      ["1", false],
    ])("PageDTO(%j) -> success: %s", (input, expected) => {
      expect(PageDTO.safeParse(input).success).toBe(expected);
    });
  });

  describe("DateDTO y BirthDateDTO", () => {
    it.each([
      ["2026-06-15", true],
      ["2026-06-16", true],
      ["2026-06-14", false],
      ["2026-02-30", false],
      ["2026-04-31", false],
      ["15-06-2026", false],
      ["", false],
    ])("DateDTO(%s) -> success: %s", (input, expected) => {
      expect(DateDTO.safeParse(input).success).toBe(expected);
    });

    it.each([
      ["2026-06-15", true],
      ["2015-01-01", true],
      ["2026-06-16", false],
      ["2025-02-30", false],
      ["2015/01/01", false],
      ["", false],
    ])("BirthDateDTO(%s) -> success: %s", (input, expected) => {
      expect(BirthDateDTO.safeParse(input).success).toBe(expected);
    });
  });

  describe("CreateMemberDTO y FilterMembersDTO", () => {
    const validMember = {
      full_name: "Ana Perez",
      birth_date: "2016-05-10",
      id_gym: 3,
      dni: 40123456,
      id_level: 1,
    };

    it("acepta un alumno válido y rechaza límites inválidos", () => {
      expect(CreateMemberDTO.safeParse(validMember).success).toBe(true);
      expect(CreateMemberDTO.safeParse({ ...validMember, full_name: "Ab" }).success).toBe(false);
      expect(
        CreateMemberDTO.safeParse({ ...validMember, full_name: "a".repeat(256) }).success,
      ).toBe(false);
      expect(CreateMemberDTO.safeParse({ ...validMember, dni: 999999 }).success).toBe(false);
      expect(CreateMemberDTO.safeParse({ ...validMember, dni: 40123.5 }).success).toBe(false);
      expect(CreateMemberDTO.safeParse({ ...validMember, birth_date: "2030-01-01" }).success).toBe(
        false,
      );
    });

    it("valida filtros opcionales y límite de 8 dígitos en DNI", () => {
      expect(FilterMembersDTO.safeParse({ page: 1 }).success).toBe(true);
      expect(
        FilterMembersDTO.safeParse({ page: 1, dni: 100000000 }).success,
      ).toBe(false);
      expect(FilterMembersDTO.safeParse({ page: 0 }).success).toBe(false);
      expect(FilterMembersDTO.safeParse({ page: 1, full_name: "Jo" }).success).toBe(false);
    });
  });

  describe("CreateTournamentDTO y User DTOs", () => {
    it("valida CreateTournamentDTO", () => {
      expect(
        CreateTournamentDTO.safeParse({
          name: "Copa Tucumán",
          startDate: "2026-08-10",
          endDate: "2026-08-12",
          inscription_date_end: "2026-07-25",
        }).success,
      ).toBe(true);

      expect(
        CreateTournamentDTO.safeParse({
          name: "Ab",
          startDate: "2026-08-10",
          endDate: "2026-08-12",
          inscription_date_end: "2026-07-25",
        }).success,
      ).toBe(false);
    });

    it("valida CreateUserDTO, LoginUserDTO y UpdateUserDTO", () => {
      expect(
        CreateUserDTO.safeParse({
          full_name: "Gym Test",
          password: "Password123!",
          id_role: 3,
        }).success,
      ).toBe(true);
      expect(
        CreateUserDTO.safeParse({
          full_name: "Gym Test",
          password: "corta",
          id_role: 3,
        }).success,
      ).toBe(false);
      expect(
        LoginUserDTO.safeParse({ full_name: "Gym Test", password: "Password123!" }).success,
      ).toBe(true);
      expect(UpdateUserDTO.safeParse({ full_name: "AB" }).success).toBe(false);
      expect(UpdateUserDTO.safeParse({ full_name: "ABC" }).success).toBe(true);
    });
  });
});

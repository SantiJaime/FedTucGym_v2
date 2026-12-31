import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { Role } from "../../../src/constants/const";
import {
  buildCountMembersQuery,
  buildMembersQuery,
  formatDateForDaterange,
  gymScope,
  parseErrors,
  subtractDays,
  toNumberOrUndefined,
  validateDates,
} from "../../../src/utils/utils";

describe("utils", () => {
  describe("gymScope", () => {
    it("devuelve null para Administrador", () => {
      const req = {
        user: { userId: 1, role: Role.ADMIN, full_name: "Admin" },
      } as Request;
      expect(gymScope(req)).toBeNull();
    });

    it("devuelve userId para Gimnasio y Juez", () => {
      const req = {
        user: { userId: 42, role: Role.GIMNASIO, full_name: "Gym" },
      } as Request;
      expect(gymScope(req)).toBe(42);
    });

    it("lanza error si req.user no está presente", () => {
      expect(() => gymScope({} as Request)).toThrow();
    });
  });

  it("formatDateForDaterange formatea rango [start,end)", () => {
    expect(
      formatDateForDaterange({ startDate: "2026-10-01", endDate: "2026-10-05" }),
    ).toBe("[2026-10-01,2026-10-05)");
  });

  it.each([
    { input: "2026-05-20", days: undefined, expected: "2026-05-05" },
    { input: "2026-03-05", days: 10, expected: "2026-02-23" },
    { input: "2026-01-05", days: 15, expected: "2025-12-21" },
  ])("subtractDays($input, $days) -> $expected", ({ input, days, expected }) => {
    expect(subtractDays(input, days)).toBe(expected);
  });

  it("parseErrors une los issues de Zod con |", () => {
    const result = parseErrors([
      { code: "custom", path: ["dni"], message: "DNI inválido" },
      { code: "custom", path: ["page"], message: "Página inválida" },
    ]);
    expect(result).toBe("dni: DNI inválido | page: Página inválida");
  });

  it("toNumberOrUndefined convierte solo cuando está definido", () => {
    expect(toNumberOrUndefined(undefined)).toBeUndefined();
    expect(toNumberOrUndefined("12")).toBe(12);
    expect(Number.isNaN(toNumberOrUndefined("abc"))).toBe(true);
  });

  describe("buildMembersQuery y buildCountMembersQuery", () => {
    it("arma consulta base sin filtros con orden total y paginación", () => {
      const { query, values } = buildMembersQuery({ page: 2 }, 7, 2);
      expect(query).toBe(
        "SELECT * FROM members_view WHERE id_gym = $1 ORDER BY full_name, id LIMIT $2 OFFSET $3",
      );
      expect(values).toEqual([7, 20, 20]);

      const count = buildCountMembersQuery({ page: 2 }, 7);
      expect(count.countQuery).toBe(
        "SELECT COUNT(*) FROM members_view WHERE id_gym = $1",
      );
      expect(count.values).toEqual([7]);
    });

    it("usa offset 0 cuando page es undefined o 0", () => {
      expect(buildMembersQuery({ page: 1 }, 3).values).toEqual([3, 20, 0]);
      expect(buildMembersQuery({ page: 1 }, 3, 0).values).toEqual([3, 20, 0]);
    });

    it("combina todos los filtros parametrizados en orden", () => {
      const filters = {
        full_name: "Ana",
        id_category: 2,
        id_level: 4,
        dni: 40123456,
        page: 1,
      };
      const { query, values } = buildMembersQuery(filters, 9, 1);
      expect(query).toBe(
        "SELECT * FROM members_view WHERE id_gym = $1 AND full_name ILIKE $2 AND id_category = $3 AND id_level = $4 AND dni = $5 ORDER BY full_name, id LIMIT $6 OFFSET $7",
      );
      expect(values).toEqual([9, "%Ana%", 2, 4, 40123456, 20, 0]);

      const count = buildCountMembersQuery(filters, 9);
      expect(count.countQuery).toBe(
        "SELECT COUNT(*) FROM members_view WHERE id_gym = $1 AND full_name ILIKE $2 AND id_category = $3 AND id_level = $4 AND dni = $5",
      );
      expect(count.values).toEqual([9, "%Ana%", 2, 4, 40123456]);
    });
  });

  describe("validateDates", () => {
    it.each([
      ["2026-08-10", "2026-08-12", "2026-08-01", true],
      ["2026-08-10", "2026-08-10", "2026-08-09", true],
      ["2026-08-10", "2026-08-09", "2026-08-01", false],
      ["2026-08-10", "2026-08-12", "2026-08-10", false],
      ["2026-08-10", "2026-08-12", "2026-08-11", false],
    ])(
      "validateDates(%s, %s, %s) -> %s",
      (start, end, inscriptionEnd, expected) => {
        expect(validateDates(start, end, inscriptionEnd)).toBe(expected);
      },
    );
  });
});

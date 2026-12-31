import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calcularEdadYCategoriaAl31Dic } from "../../../src/utils/categories";

describe("calcularEdadYCategoriaAl31Dic", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    { birth_date: "2025-01-01", expectedAge: 1, expectedCategory: null },
    { birth_date: "2024-01-01", expectedAge: 2, expectedCategory: 7 },
    { birth_date: "2021-12-31", expectedAge: 5, expectedCategory: 7 },
    { birth_date: "2020-01-01", expectedAge: 6, expectedCategory: 1 },
    { birth_date: "2019-12-31", expectedAge: 7, expectedCategory: 1 },
    { birth_date: "2018-01-01", expectedAge: 8, expectedCategory: 2 },
    { birth_date: "2017-12-31", expectedAge: 9, expectedCategory: 2 },
    { birth_date: "2016-01-01", expectedAge: 10, expectedCategory: 3 },
    { birth_date: "2015-12-31", expectedAge: 11, expectedCategory: 3 },
    { birth_date: "2014-01-01", expectedAge: 12, expectedCategory: 4 },
    { birth_date: "2013-12-31", expectedAge: 13, expectedCategory: 4 },
    { birth_date: "2012-01-01", expectedAge: 14, expectedCategory: 5 },
    { birth_date: "2011-12-31", expectedAge: 15, expectedCategory: 5 },
    { birth_date: "2010-01-01", expectedAge: 16, expectedCategory: 6 },
    { birth_date: "1976-02-29", expectedAge: 50, expectedCategory: 6 },
    { birth_date: "1926-01-01", expectedAge: 100, expectedCategory: 6 },
    { birth_date: "1925-01-01", expectedAge: 101, expectedCategory: null },
  ])(
    "para $birth_date calcula edad $expectedAge y categoría $expectedCategory",
    ({ birth_date, expectedAge, expectedCategory }) => {
      expect(calcularEdadYCategoriaAl31Dic(birth_date)).toEqual({
        age: expectedAge,
        id_category: expectedCategory,
      });
    },
  );
});

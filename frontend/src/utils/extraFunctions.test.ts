import { describe, expect, it } from "vitest";
import { parseMember, validateDates } from "./extraFunctions";

describe("extraFunctions", () => {
  it("parseMember mapea ids de categoría/nivel y nombre del gimnasio", () => {
    const user: UserInfo = {
      userId: 10,
      role: "Gimnasio",
      full_name: "Gym Tucumán",
      category: "",
      id_category: 1,
    };

    const parsed = parseMember(
      {
        id: 1,
        full_name: "Lucía Díaz",
        birth_date: "2016-04-02",
        age: 10,
        id_category: 3,
        id_level: 2,
        id_gym: 10,
        dni: 45000111,
      },
      user,
    );

    expect(parsed).toEqual({
      id: 1,
      full_name: "Lucía Díaz",
      birth_date: "2016-04-02",
      age: 10,
      category: "Pre infantil",
      gym: "Gym Tucumán",
      dni: 45000111,
      level: "1-B",
    });
  });

  it.each([
    ["2026-08-10", "2026-08-12", "2026-08-01", true],
    ["2026-08-10", "2026-08-10", "2026-08-09", true],
    ["2026-08-10", "2026-08-09", "2026-08-01", false],
    ["2026-08-10", "2026-08-12", "2026-08-10", false],
    ["2026-08-10", "2026-08-12", "2026-08-11", false],
  ])("validateDates(%s, %s, %s) -> %s", (start, end, inscriptionEnd, expected) => {
    expect(validateDates(start, end, inscriptionEnd)).toBe(expected);
  });
});

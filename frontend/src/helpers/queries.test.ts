import { afterEach, describe, expect, it, vi } from "vitest";
import { getMembersByGym } from "./membersQueries";
import { getMe } from "./userQueries";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("helpers de queries", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("getMe", () => {
    it("normaliza la respuesta con user { id, ... }", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          jsonResponse({
            user: {
              id: 5,
              full_name: "Gimnasio Sol",
              role: "Gimnasio",
              category: "Activo",
              id_category: 2,
            },
          }),
        ),
      );

      await expect(getMe()).resolves.toEqual({
        userId: 5,
        full_name: "Gimnasio Sol",
        role: "Gimnasio",
        category: "Activo",
        id_category: 2,
      });
    });

    it("normaliza la respuesta con userInfo { userId, ... }", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          jsonResponse({
            userInfo: {
              userId: 9,
              full_name: "Admin",
              role: "Administrador",
            },
          }),
        ),
      );

      await expect(getMe()).resolves.toEqual({
        userId: 9,
        full_name: "Admin",
        role: "Administrador",
        category: "",
        id_category: 1,
      });
    });

    it("devuelve null si faltan campos requeridos o falla la red", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(jsonResponse({ user: { id: 0 } })),
      );
      await expect(getMe()).resolves.toBeNull();

      vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("down")));
      await expect(getMe()).resolves.toBeNull();
    });
  });

  describe("getMembersByGym", () => {
    it("arma query params omitiendo valores 0 y vacíos", async () => {
      const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse({ members: [], pagination: { total: 0, page: 2, perPage: 20, totalPages: 0 } }),
      );
      vi.stubGlobal("fetch", fetchSpy);

      await getMembersByGym(
        {
          full_name: "Ana",
          dni: "",
          id_category: 0,
          id_level: 3,
          id_gym: 7,
        },
        7,
        2,
      );

      const requestedUrl = String(fetchSpy.mock.calls[0][0]);
      expect(requestedUrl).toBe("/api/members/7?page=2&full_name=Ana&id_level=3&id_gym=7");
    });
  });
});

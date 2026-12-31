import { afterEach, describe, expect, it, vi } from "vitest";
import { request } from "./authQueries";

type FetchHandler = (url: string, init?: RequestInit) => Response | Promise<Response>;

const mockServer = (handler: FetchHandler) => {
  const fetchSpy = vi.fn<typeof fetch>((input, init) =>
    Promise.resolve(handler(String(input), init)),
  );
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("authQueries.request", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("envía credentials include y Content-Type application/json cuando hay body", async () => {
    const fetchSpy = mockServer(() => jsonResponse({ ok: true }));

    const result = await request<{ ok: boolean }>("/api/test", {
      method: "POST",
      body: { hello: "world" },
    });

    expect(result).toEqual({ ok: true });
    expect(fetchSpy).toHaveBeenCalledWith("/api/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hello: "world" }),
      credentials: "include",
    });
  });

  it("renueva el token UNA sola vez ante múltiples 401 concurrentes y reintenta todas", async () => {
    let refreshed = false;
    let refreshCount = 0;

    mockServer((url) => {
      if (url.endsWith("/refresh-token")) {
        refreshCount += 1;
        return new Promise<Response>((resolve) => {
          setTimeout(() => {
            refreshed = true;
            resolve(jsonResponse({ message: "ok" }));
          }, 10);
        });
      }
      if (!refreshed) {
        return jsonResponse({ error: "expired" }, 401);
      }
      return jsonResponse({ data: url });
    });

    const [r1, r2, r3] = await Promise.all([
      request<{ data: string }>("/api/a"),
      request<{ data: string }>("/api/b"),
      request<{ data: string }>("/api/c"),
    ]);

    expect(refreshCount).toBe(1);
    expect(r1.data).toBe("/api/a");
    expect(r2.data).toBe("/api/b");
    expect(r3.data).toBe("/api/c");
  });

  it("rechaza con redirect:true cuando falla el refresh (401 o 403)", async () => {
    mockServer((url) => {
      if (url.endsWith("/refresh-token")) {
        return jsonResponse({ error: "revocado" }, 401);
      }
      return jsonResponse({ error: "expired" }, 401);
    });

    await expect(request("/api/protected")).rejects.toEqual({
      error: "La sesión ha expirado, por favor vuelva a iniciar sesión",
      redirect: true,
    });
  });

  it("rechaza con redirect:true si el reintento vuelve a devolver 401 (sin bucle)", async () => {
    let refreshCount = 0;
    mockServer((url) => {
      if (url.endsWith("/refresh-token")) {
        refreshCount += 1;
        return jsonResponse({ message: "ok" });
      }
      return jsonResponse({ error: "sigue invalido" }, 401);
    });

    await expect(request("/api/protected")).rejects.toEqual({
      error: "La sesión ha expirado, por favor vuelva a iniciar sesión",
      redirect: true,
    });
    expect(refreshCount).toBe(1);
  });

  it("no intenta renovar sesión ante 401 cuando auth es false", async () => {
    const fetchSpy = mockServer(() =>
      jsonResponse({ error: "Credenciales inválidas" }, 401),
    );

    await expect(
      request("/api/users/login", { method: "POST", body: {}, auth: false }),
    ).rejects.toEqual({
      error: "Credenciales inválidas",
      redirect: false,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it.each([
    [403, "No tiene permiso para realizar esta acción"],
    [404, "No se encontró el recurso solicitado"],
    [413, "Los datos enviados son demasiado grandes"],
    [429, "Demasiados intentos. Espere unos minutos"],
    [502, "El servicio no está disponible, intente nuevamente en unos minutos"],
    [503, "El servicio no está disponible, intente nuevamente en unos minutos"],
    [504, "El servicio no está disponible, intente nuevamente en unos minutos"],
    [500, "Ocurrió un error inesperado. Intente nuevamente"],
  ])("traduce respuesta HTML no-JSON con status %d", async (status, expected) => {
    mockServer(() => new Response("<html>error</html>", { status }));

    await expect(request("/api/test")).rejects.toEqual({
      error: expected,
      redirect: false,
    });
  });

  it("propaga error de red cuando fetch rechaza", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(request("/api/test")).rejects.toEqual({
      error: "No se pudo conectar con el servidor. Revise su conexión e intente nuevamente",
    });
  });

  it("devuelve mensaje genérico si una respuesta 200 contiene JSON roto", async () => {
    mockServer(() => new Response("not-json", { status: 200 }));

    await expect(request("/api/test")).rejects.toEqual({
      error: "Ocurrió un error inesperado. Intente nuevamente",
    });
  });
});

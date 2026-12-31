import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PrivateRoutes from "../components/PrivateRoutes";
import Providers from "../components/Providers";
import useGyms from "../hooks/useGyms";
import useTournaments from "../hooks/useTournaments";
import { useUserContext } from "../hooks/useUserContext";
import useUsers from "../hooks/useUsers";

const mockGetMe = vi.fn<() => Promise<UserInfo | null>>();
const mockGetUsersByRole = vi.fn<(roleId: number) => Promise<GetAllUsersResponse>>();
const mockLogout = vi.fn<() => Promise<void>>();
const mockGetTournaments = vi.fn<() => Promise<GetTournamentsResponse>>();
const mockGetPastTournaments = vi.fn<() => Promise<GetTournamentsResponse>>();
const mockToastError = vi.fn();

vi.mock("../helpers/userQueries", () => ({
  getMe: () => mockGetMe(),
  getUsersByRole: (roleId: number) => mockGetUsersByRole(roleId),
  logout: () => mockLogout(),
  login: vi.fn(),
  getUsers: vi.fn(),
  getOneUser: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
}));

vi.mock("../helpers/tournamentsQueries", () => ({
  getTournaments: () => mockGetTournaments(),
  getPastTournaments: () => mockGetPastTournaments(),
  createTournament: vi.fn(),
  deleteTournament: vi.fn(),
  getMembersTournaments: vi.fn(),
  getMembersTournamentsByGym: vi.fn(),
  getMembersNotInTournament: vi.fn(),
  deleteMemberFromTournament: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => mockToastError(...args),
    success: vi.fn(),
  },
}));

const createWrapper = (initialEntries: string[] = ["/inicio"]) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter initialEntries={initialEntries}>
        <Providers>{children}</Providers>
      </MemoryRouter>
    );
  };

describe("Providers, PrivateRoutes y regresiones de hooks", () => {
  beforeEach(() => {
    mockGetMe.mockResolvedValue(null);
    mockGetUsersByRole.mockResolvedValue({ message: "ok", users: [] });
    mockLogout.mockResolvedValue(undefined);
    mockGetTournaments.mockResolvedValue({
      message: "ok",
      tournaments: [],
      paginationInfo: { totalCount: 0, hasMore: false, page: 1 },
    });
    mockGetPastTournaments.mockResolvedValue({
      message: "ok",
      tournaments: [],
      paginationInfo: { totalCount: 0, hasMore: false, page: 1 },
    });
  });

  it("UserProvider llama getMe al montar y expone el usuario autenticado", async () => {
    const adminUser: UserInfo = {
      userId: 1,
      role: "Administrador",
      full_name: "Admin Fed",
      category: "",
      id_category: 1,
    };
    mockGetMe.mockResolvedValueOnce(adminUser);

    const { result } = renderHook(() => useUserContext(), {
      wrapper: createWrapper(),
    });

    expect(result.current.isInitializing).toBe(true);
    await waitFor(() => expect(result.current.isInitializing).toBe(false));
    expect(result.current.user).toEqual(adminUser);
    expect(result.current.isLoggedIn).toBe(true);
  });

  describe("PrivateRoutes", () => {
    it("redirige a / cuando no hay usuario autenticado", async () => {
      mockGetMe.mockResolvedValueOnce(null);

      render(
        <MemoryRouter initialEntries={["/alumnos"]}>
          <Providers>
            <Routes>
              <Route path="/" element={<div>Pantalla Login</div>} />
              <Route
                path="/alumnos"
                element={
                  <PrivateRoutes role={["Administrador", "Gimnasio"]}>
                    <div>Contenido Alumnos</div>
                  </PrivateRoutes>
                }
              />
            </Routes>
          </Providers>
        </MemoryRouter>,
      );

      expect(await screen.findByText("Pantalla Login")).toBeTruthy();
    });

    it("redirige a /inicio si el rol no está permitido", async () => {
      mockGetMe.mockResolvedValueOnce({
        userId: 2,
        role: "Juez",
        full_name: "Juez Test",
        category: "",
        id_category: 1,
      });

      render(
        <MemoryRouter initialEntries={["/alumnos"]}>
          <Providers>
            <Routes>
              <Route path="/inicio" element={<div>Pantalla Inicio</div>} />
              <Route
                path="/alumnos"
                element={
                  <PrivateRoutes role={["Administrador", "Gimnasio"]}>
                    <div>Contenido Alumnos</div>
                  </PrivateRoutes>
                }
              />
            </Routes>
          </Providers>
        </MemoryRouter>,
      );

      expect(await screen.findByText("Pantalla Inicio")).toBeTruthy();
    });

    it("renderiza el contenido cuando el rol está autorizado", async () => {
      mockGetMe.mockResolvedValueOnce({
        userId: 3,
        role: "Gimnasio",
        full_name: "Gym Test",
        category: "",
        id_category: 1,
      });

      render(
        <MemoryRouter initialEntries={["/alumnos"]}>
          <Providers>
            <Routes>
              <Route
                path="/alumnos"
                element={
                  <PrivateRoutes role={["Administrador", "Gimnasio"]}>
                    <div>Contenido Alumnos</div>
                  </PrivateRoutes>
                }
              />
            </Routes>
          </Providers>
        </MemoryRouter>,
      );

      expect(await screen.findByText("Contenido Alumnos")).toBeTruthy();
    });
  });

  it("handleLogout limpia el usuario de contexto y ejecuta logout", async () => {
    mockGetMe.mockResolvedValueOnce({
      userId: 3,
      role: "Gimnasio",
      full_name: "Gym Test",
      category: "",
      id_category: 1,
    });

    const { result } = renderHook(() => useUsers(), {
      wrapper: createWrapper(["/alumnos"]),
    });

    await waitFor(() => expect(result.current.isInitializing).toBe(false));
    expect(result.current.user).not.toBeNull();

    await act(async () => {
      await result.current.handleLogout();
    });

    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(result.current.user).toBeNull();
  });

  it("useGyms consulta /users/role/3 una sola vez para Administrador y no consulta para otros roles (P1)", async () => {
    mockGetMe.mockResolvedValueOnce({
      userId: 1,
      role: "Administrador",
      full_name: "Admin",
      category: "",
      id_category: 1,
    });

    const { result } = renderHook(() => useGyms(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(mockGetUsersByRole).toHaveBeenCalledTimes(1));
    expect(mockGetUsersByRole).toHaveBeenCalledWith(3);
    expect(result.current.gyms).toEqual([]);

    mockGetUsersByRole.mockClear();
    mockGetMe.mockResolvedValueOnce({
      userId: 2,
      role: "Gimnasio",
      full_name: "Gym",
      category: "",
      id_category: 1,
    });
    renderHook(() => useGyms(), { wrapper: createWrapper() });
    await act(async () => {});
    expect(mockGetUsersByRole).not.toHaveBeenCalled();
  });

  it("useTournaments no entra en bucle ante error y cierra sesión si redirect es true (P2)", async () => {
    mockGetMe.mockResolvedValueOnce({
      userId: 1,
      role: "Administrador",
      full_name: "Admin",
      category: "",
      id_category: 1,
    });
    mockGetTournaments.mockRejectedValueOnce({
      error: "Sesión vencida",
      redirect: true,
    } satisfies ErrorResponse);

    renderHook(() => useTournaments(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(mockToastError).toHaveBeenCalledTimes(1));
    expect(mockToastError).toHaveBeenCalledWith("Sesión vencida", {
      id: "Sesión vencida",
    });
    expect(mockGetTournaments).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockLogout).toHaveBeenCalledTimes(1));
  });
});

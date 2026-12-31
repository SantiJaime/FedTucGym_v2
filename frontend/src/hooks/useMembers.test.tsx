import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Providers from "../components/Providers";
import useMembers from "./useMembers";

const mockGetMe = vi.fn<() => Promise<UserInfo | null>>();
const mockGetMembersByGym = vi.fn();
const mockCreateMember = vi.fn();
const mockUpdateMember = vi.fn();
const mockDeleteMember = vi.fn();
const mockRegisterToTournament = vi.fn();
const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();

vi.mock("../helpers/userQueries", () => ({
  getMe: () => mockGetMe(),
  getUsersByRole: vi.fn(),
  logout: vi.fn(),
  login: vi.fn(),
  getUsers: vi.fn(),
  getOneUser: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
}));

vi.mock("../helpers/membersQueries", () => ({
  getMembersByGym: (...args: unknown[]) => mockGetMembersByGym(...args),
  createMember: (...args: unknown[]) => mockCreateMember(...args),
  updateMember: (...args: unknown[]) => mockUpdateMember(...args),
  deleteMember: (...args: unknown[]) => mockDeleteMember(...args),
  registerToTournament: (...args: unknown[]) => mockRegisterToTournament(...args),
}));

vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => mockToastError(...args),
    success: (...args: unknown[]) => mockToastSuccess(...args),
  },
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter>
    <Providers>{children}</Providers>
  </MemoryRouter>
);

const sampleMember: FullMemberInfo = {
  id: 10,
  full_name: "Ana Díaz",
  birth_date: "2016-05-10",
  age: 10,
  category: "Pre infantil",
  gym: "Gym Norte",
  dni: 45111222,
  level: "1-B",
};

describe("useMembers", () => {
  beforeEach(() => {
    mockGetMe.mockResolvedValue({
      userId: 7,
      role: "Gimnasio",
      full_name: "Gym Norte",
      category: "",
      id_category: 1,
    });
  });

  it("usa user.userId para Gimnasio y limpia resultados cuando falla la consulta", async () => {
    mockGetMembersByGym.mockResolvedValueOnce({
      message: "ok",
      members: [sampleMember],
      pagination: { total: 1, page: 1, perPage: 20, totalPages: 1 },
    });

    const { result } = renderHook(() => useMembers(), { wrapper });
    await waitFor(() => expect(mockGetMe).toHaveBeenCalled());
    await act(async () => {});

    await act(async () => {
      await result.current.handleGetMembers(
        { id_category: 0, id_level: 0, id_gym: 99 },
        1,
      );
    });

    expect(mockGetMembersByGym).toHaveBeenCalledWith(
      { id_category: 0, id_level: 0, id_gym: 99 },
      7,
      1,
    );
    expect(result.current.members).toEqual([sampleMember]);

    mockGetMembersByGym.mockRejectedValueOnce({ error: "No se encontraron alumnos" });
    await act(async () => {
      await result.current.handleGetMembers(
        { id_category: 0, id_level: 0, id_gym: 99 },
        1,
      );
    });

    expect(result.current.members).toBeNull();
    expect(result.current.membersPagination).toBeNull();
    expect(mockToastError).toHaveBeenCalledWith("No se encontraron alumnos", {
      id: "No se encontraron alumnos",
    });
  });

  it("crea, actualiza y elimina un alumno manteniendo el estado en contexto", async () => {
    mockGetMembersByGym.mockResolvedValueOnce({
      message: "ok",
      members: [],
      pagination: { total: 0, page: 1, perPage: 20, totalPages: 0 },
    });
    mockCreateMember.mockResolvedValueOnce({
      message: "Alumno creado correctamente",
      member: {
        id: 10,
        full_name: "Ana Díaz",
        birth_date: "2016-05-10",
        age: 10,
        id_category: 3,
        id_level: 2,
        id_gym: 7,
        dni: 45111222,
      },
    });
    mockUpdateMember.mockResolvedValueOnce({
      message: "Alumno actualizado correctamente",
      member: {
        id: 10,
        full_name: "Ana María Díaz",
        birth_date: "2016-05-10",
        age: 10,
        id_category: 3,
        id_level: 3,
        id_gym: 7,
        dni: 45111222,
      },
    });
    mockDeleteMember.mockResolvedValueOnce({ message: "Alumno eliminado correctamente" });

    const { result } = renderHook(() => useMembers(), { wrapper });
    await waitFor(() => expect(mockGetMe).toHaveBeenCalled());
    await act(async () => {});

    await act(async () => {
      await result.current.handleGetMembers(
        { id_category: 0, id_level: 0, id_gym: 7 },
        1,
      );
    });

    await act(async () => {
      await result.current.handleCreateMember({
        full_name: "Ana Díaz",
        birth_date: "2016-05-10",
        dni: "45111222",
        id_level: 2,
      });
    });
    expect(result.current.members).toHaveLength(1);
    expect(result.current.members?.[0].category).toBe("Pre infantil");

    await act(async () => {
      await result.current.handleUpdateMember(10, {
        full_name: "Ana María Díaz",
        birth_date: "2016-05-10",
        dni: "45111222",
        id_level: 3,
      });
    });
    expect(result.current.members?.[0].full_name).toBe("Ana María Díaz");
    expect(result.current.members?.[0].level).toBe("1-A");

    await act(async () => {
      await result.current.handleDeleteMember(10);
    });
    expect(result.current.members).toEqual([]);
  });

  it("usa params.id_gym cuando el usuario es Administrador", async () => {
    mockGetMe.mockResolvedValueOnce({
      userId: 1,
      role: "Administrador",
      full_name: "Admin",
      category: "",
      id_category: 1,
    });
    mockGetMembersByGym.mockResolvedValueOnce({
      message: "ok",
      members: [sampleMember],
      pagination: { total: 1, page: 1, perPage: 20, totalPages: 1 },
    });

    const { result } = renderHook(() => useMembers(), { wrapper });
    await waitFor(() => expect(mockGetMe).toHaveBeenCalled());
    await act(async () => {});

    await act(async () => {
      await result.current.handleGetMembers(
        { id_category: 0, id_level: 0, id_gym: 42 },
        1,
      );
    });

    expect(mockGetMembersByGym).toHaveBeenCalledWith(
      { id_category: 0, id_level: 0, id_gym: 42 },
      42,
      1,
    );
  });
});

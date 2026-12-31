import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import InscripcionTorneos from "./InscripcionT";

const mockHandleRegisterToTournament = vi.fn();
const mockHandleDeleteMemberFromTournament = vi.fn();
const mockHandleGetMembersTournamentsByGym = vi.fn();
const mockSwalFire = vi.fn();

const registeredMember: MembersTournaments = {
  id_member: 1,
  id_tournament: 5,
  id_gym: 10,
  full_name: "Ana Inscripta",
  dni: 45111001,
  gym: "Gym Norte",
  paid: false,
};

const availableMember: FullMemberInfo = {
  id: 2,
  full_name: "Sofía Disponible",
  dni: 45111002,
  gym: "Gym Norte",
  birth_date: "2016-01-01",
  age: 10,
  category: "Pre infantil",
  level: "1-B",
};

vi.mock("../hooks/useUsers", () => ({
  default: () => ({
    user: { userId: 10, role: "Gimnasio", full_name: "Gym Norte" },
  }),
}));

vi.mock("../hooks/useMembers", () => ({
  default: () => ({
    handleRegisterToTournament: (...args: unknown[]) =>
      mockHandleRegisterToTournament(...args),
  }),
}));

vi.mock("../hooks/useTournaments", () => {
  function useMockTournaments() {
    const [selectedTournament, setSelectedTournament] = useState(0);
    return {
      tournaments: [
        {
          id: 5,
          name: "Copa Primavera",
          date_range: "[2026-09-01,2026-09-03)",
          inscription_date_end: "2026-08-20",
        },
      ],
      loading: false,
      selectedTournament,
      setSelectedTournament,
      membersTournaments: [registeredMember],
      membersNotInTournament: [availableMember],
      membersTournamentsPagination: { total: 1, page: 1, perPage: 20, totalPages: 1 },
      membersNotInTournamentsPagination: {
        total: 1,
        page: 1,
        perPage: 20,
        totalPages: 1,
      },
      handleDeleteMemberFromTournament: (...args: unknown[]) =>
        mockHandleDeleteMemberFromTournament(...args),
      handleGetMembersTournamentsByGym: (...args: unknown[]) =>
        mockHandleGetMembersTournamentsByGym(...args),
    };
  }
  return { default: useMockTournaments };
});

vi.mock("sweetalert2", () => ({
  default: {
    fire: (...args: unknown[]) => mockSwalFire(...args),
  },
}));

describe("Página InscripcionTorneos", () => {
  beforeEach(() => {
    mockHandleGetMembersTournamentsByGym.mockResolvedValue(undefined);
    mockHandleRegisterToTournament.mockResolvedValue(undefined);
    mockHandleDeleteMemberFromTournament.mockResolvedValue(undefined);
    mockSwalFire.mockResolvedValue({ isConfirmed: true });
  });

  it("completa el flujo multipaso: seleccionar torneo, filtrar, inscribir y dar de baja", async () => {
    const user = userEvent.setup();
    render(<InscripcionTorneos />);

    await user.selectOptions(screen.getByLabelText("Torneo"), "5");
    await user.selectOptions(screen.getByLabelText("Categoría"), "3");
    await user.selectOptions(screen.getByLabelText("Nivel"), "2");
    await user.click(screen.getByRole("button", { name: "Filtrar" }));

    await waitFor(() =>
      expect(mockHandleGetMembersTournamentsByGym).toHaveBeenCalledWith(
        { id_category: 3, id_level: 2 },
        1,
      ),
    );

    expect(await screen.findByText("Ana Inscripta")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Alumnos para inscribir" }));
    expect(await screen.findByText("Sofía Disponible")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Inscribir al torneo" }));
    await waitFor(() =>
      expect(mockHandleRegisterToTournament).toHaveBeenCalledWith(availableMember),
    );

    await user.click(screen.getByRole("tab", { name: "Alumnos registrados" }));
    await user.click(screen.getByRole("button", { name: "Eliminar" }));

    await waitFor(() =>
      expect(mockHandleDeleteMemberFromTournament).toHaveBeenCalledWith({
        id_tournament: 5,
        id_member: 1,
      }),
    );
  });
});

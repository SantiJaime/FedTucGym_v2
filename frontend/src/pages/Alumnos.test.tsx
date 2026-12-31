import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Alumnos from "./Alumnos";

const mockUseUsers = vi.fn();
const mockUseGyms = vi.fn();
const mockHandleGetMembers = vi.fn();
const mockHandleDeleteMember = vi.fn();
const mockHandleCreateMember = vi.fn();
const mockHandleUpdateMember = vi.fn();
const mockSwalFire = vi.fn();
const mockToastError = vi.fn();

let mockMembersState: FullMemberInfo[] | null = [];
let mockPaginationState: Pagination | null = null;

vi.mock("../hooks/useUsers", () => ({
  default: () => mockUseUsers(),
}));

vi.mock("../hooks/useGyms", () => ({
  default: () => mockUseGyms(),
}));

vi.mock("../hooks/useMembers", () => ({
  default: () => ({
    members: mockMembersState,
    membersPagination: mockPaginationState,
    loading: false,
    handleGetMembers: (...args: unknown[]) => mockHandleGetMembers(...args),
    handleDeleteMember: (...args: unknown[]) => mockHandleDeleteMember(...args),
    handleCreateMember: (...args: unknown[]) => mockHandleCreateMember(...args),
    handleUpdateMember: (...args: unknown[]) => mockHandleUpdateMember(...args),
  }),
}));

vi.mock("sweetalert2", () => ({
  default: {
    fire: (...args: unknown[]) => mockSwalFire(...args),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => mockToastError(...args),
    success: vi.fn(),
  },
}));

const sampleMember: FullMemberInfo = {
  id: 21,
  full_name: "Camila Torres",
  birth_date: "2015-04-12",
  age: 11,
  category: "Pre infantil",
  gym: "Gym Centro",
  dni: 45222333,
  level: "1-B",
  id_level: 2,
};

describe("Página Alumnos", () => {
  beforeEach(() => {
    mockMembersState = [sampleMember];
    mockPaginationState = { total: 1, page: 1, perPage: 20, totalPages: 1 };
    mockUseUsers.mockReturnValue({
      user: { userId: 1, role: "Administrador", full_name: "Admin" },
    });
    mockUseGyms.mockReturnValue({
      gyms: [
        { id: 10, full_name: "Gym Centro", id_role: 3 },
        { id: 11, full_name: "Gym Sur", id_role: 3 },
      ],
    });
    mockHandleGetMembers.mockResolvedValue(undefined);
    mockHandleDeleteMember.mockResolvedValue(undefined);
    mockHandleUpdateMember.mockResolvedValue({ member: { id: 21 } });
  });

  it("impide filtrar como Administrador sin seleccionar un gimnasio", async () => {
    const user = userEvent.setup();
    render(<Alumnos />);

    await user.click(screen.getByRole("button", { name: "Filtrar" }));

    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith("Debe seleccionar un gimnasio"),
    );
    expect(mockHandleGetMembers).not.toHaveBeenCalled();
  });

  it("filtra como Administrador al seleccionar un gimnasio y muestra la tabla", async () => {
    const user = userEvent.setup();
    render(<Alumnos />);

    await user.selectOptions(screen.getByLabelText("Gimnasio"), "10");
    await user.click(screen.getByRole("button", { name: "Filtrar" }));

    await waitFor(() =>
      expect(mockHandleGetMembers).toHaveBeenCalledWith(
        expect.objectContaining({ id_gym: 10 }),
        1,
      ),
    );
    expect(await screen.findByText("Camila Torres")).toBeTruthy();
  });

  it("permite a Gimnasio editar sin colisión de labels y confirmar/cancelar borrado", async () => {
    const user = userEvent.setup();
    mockUseUsers.mockReturnValue({
      user: { userId: 10, role: "Gimnasio", full_name: "Gym Centro" },
    });
    mockUseGyms.mockReturnValue({ gyms: null });

    render(<Alumnos />);

    await user.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(await screen.findByText("Camila Torres")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Editar" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Editar alumno")).toBeTruthy();
    expect((within(dialog).getByLabelText("Nombre completo") as HTMLInputElement).value).toBe(
      "Camila Torres",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));

    mockSwalFire.mockResolvedValueOnce({ isConfirmed: false });
    await user.click(screen.getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(mockSwalFire).toHaveBeenCalledTimes(1));
    expect(mockHandleDeleteMember).not.toHaveBeenCalled();

    mockSwalFire.mockResolvedValueOnce({ isConfirmed: true });
    await user.click(screen.getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(mockHandleDeleteMember).toHaveBeenCalledWith(21));
  });

  it("preserva el estado local del filtro cuando cambian props externas (Harness)", async () => {
    const user = userEvent.setup();

    function Harness() {
      const [tick, setTick] = useState(0);
      return (
        <div>
          <button type="button" onClick={() => setTick((t) => t + 1)}>
            Re-render {tick}
          </button>
          <Alumnos />
        </div>
      );
    }

    render(<Harness />);
    const nameInput = screen.getByLabelText("Nombre completo (o parcial)");
    await user.type(nameInput, "Camila");
    await user.click(screen.getByRole("button", { name: /Re-render/i }));

    expect((nameInput as HTMLInputElement).value).toBe("Camila");
  });
});

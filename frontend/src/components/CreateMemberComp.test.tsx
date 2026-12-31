import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CreateMemberComp from "./CreateMemberComp";

const mockHandleCreateMember = vi.fn();
const mockHandleUpdateMember = vi.fn();

vi.mock("../hooks/useMembers", () => ({
  default: () => ({
    handleCreateMember: (...args: unknown[]) => mockHandleCreateMember(...args),
    handleUpdateMember: (...args: unknown[]) => mockHandleUpdateMember(...args),
  }),
}));

describe("CreateMemberComp", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("completa el alta de un alumno, envía el payload exacto y cierra el modal", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    mockHandleCreateMember.mockResolvedValueOnce({ member: { id: 1 } });

    render(<CreateMemberComp />);

    await user.click(screen.getByRole("button", { name: "Crear alumno" }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText("Nombre completo"), "Lucía Gómez");
    await user.type(within(dialog).getByLabelText("Fecha de nacimiento"), "2016-05-10");
    await user.type(within(dialog).getByLabelText("DNI"), "45123456");
    await user.selectOptions(within(dialog).getByLabelText("Nivel"), "2");

    await user.click(within(dialog).getByRole("button", { name: "Crear alumno" }));

    await waitFor(() =>
      expect(mockHandleCreateMember).toHaveBeenCalledWith({
        full_name: "Lucía Gómez",
        birth_date: "2016-05-10",
        dni: "45123456",
        id_level: 2,
      }),
    );

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("bloquea el envío y muestra errores cuando faltan datos válidos", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<CreateMemberComp />);

    await user.click(screen.getByRole("button", { name: "Crear alumno" }));
    const dialog = await screen.findByRole("dialog");

    await user.click(within(dialog).getByRole("button", { name: "Crear alumno" }));

    expect(
      await within(dialog).findByText("El nombre completo es requerido"),
    ).toBeTruthy();
    expect(mockHandleCreateMember).not.toHaveBeenCalled();
  });

  it("en modo edición precarga los datos y llama handleUpdateMember con el id", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    mockHandleUpdateMember.mockResolvedValueOnce({ member: { id: 55 } });

    const existing: FullMemberInfo = {
      id: 55,
      full_name: "Valentina Ruiz",
      birth_date: "2015-03-04",
      age: 11,
      category: "Pre infantil",
      gym: "Gym Norte",
      dni: 44111222,
      level: "1-B",
      id_level: 2,
    };

    render(<CreateMemberComp member={existing} />);
    const dialog = await screen.findByRole("dialog");

    const nameInput = within(dialog).getByLabelText("Nombre completo");
    expect((nameInput as HTMLInputElement).value).toBe("Valentina Ruiz");

    await user.clear(nameInput);
    await user.type(nameInput, "Valentina Ruiz Editada");
    await user.selectOptions(within(dialog).getByLabelText("Nivel"), "3");

    await user.click(within(dialog).getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() =>
      expect(mockHandleUpdateMember).toHaveBeenCalledWith(55, {
        full_name: "Valentina Ruiz Editada",
        birth_date: "2015-03-04",
        dni: "44111222",
        id_level: 3,
      }),
    );
  });
});

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CreateTournamentComp from "./CreateTournamentComp";

const mockHandleCreateTournament = vi.fn();
const mockToastError = vi.fn();

vi.mock("../hooks/useTournaments", () => ({
  default: () => ({
    handleCreateTournament: (...args: unknown[]) =>
      mockHandleCreateTournament(...args),
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => mockToastError(...args),
    success: vi.fn(),
  },
}));

describe("CreateTournamentComp", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("muestra error y no envía cuando las fechas futuras son inconsistentes", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<CreateTournamentComp />);

    await user.click(screen.getByRole("button", { name: "Crear torneo" }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText("Nombre del torneo"), "Torneo Invierno");
    await user.type(within(dialog).getByLabelText("Fecha de inicio"), "2026-08-10");
    await user.type(within(dialog).getByLabelText(/Fecha de finalizaci/i), "2026-08-05");
    await user.type(
      within(dialog).getByLabelText("Último día para inscribirse"),
      "2026-07-25",
    );

    await user.click(within(dialog).getByRole("button", { name: "Crear torneo" }));

    await waitFor(() => expect(mockToastError).toHaveBeenCalledTimes(1));
    expect(mockHandleCreateTournament).not.toHaveBeenCalled();
  });

  it("crea el torneo con payload exacto y cierra el modal cuando las fechas son válidas", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    mockHandleCreateTournament.mockResolvedValueOnce(true);

    render(<CreateTournamentComp />);

    await user.click(screen.getByRole("button", { name: "Crear torneo" }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText("Nombre del torneo"), "Copa Tucumán");
    await user.type(within(dialog).getByLabelText("Fecha de inicio"), "2026-08-10");
    await user.type(within(dialog).getByLabelText(/Fecha de finalizaci/i), "2026-08-12");
    await user.type(
      within(dialog).getByLabelText("Último día para inscribirse"),
      "2026-07-25",
    );

    await user.click(within(dialog).getByRole("button", { name: "Crear torneo" }));

    await waitFor(() =>
      expect(mockHandleCreateTournament).toHaveBeenCalledWith({
        name: "Copa Tucumán",
        startDate: "2026-08-10",
        endDate: "2026-08-12",
        inscription_date_end: "2026-07-25",
      }),
    );

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

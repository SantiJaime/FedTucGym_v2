import { vi } from "vitest";

export const sheetsFetchMock = vi.fn<typeof fetch>();

export const mockSheetsSuccess = (
  url = "https://docs.google.com/spreadsheets/d/test-sheet",
) => {
  sheetsFetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ url }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
};

export const mockSheetsHttpError = (status = 500) => {
  sheetsFetchMock.mockResolvedValueOnce(
    new Response("Internal Server Error", { status }),
  );
};

export const mockSheetsRejectedBody = (error = "No autorizado") => {
  sheetsFetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ error }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
};

export const mockSheetsNetworkError = (message = "network down") => {
  sheetsFetchMock.mockRejectedValueOnce(new Error(message));
};

export interface SheetsRequestPayload {
  secret: string;
  tournamentName: string;
  membersTournaments: Array<Record<string, unknown>>;
}

export const getLastSheetsPayload = (): SheetsRequestPayload => {
  const lastCall = sheetsFetchMock.mock.calls.at(-1);
  if (!lastCall) {
    throw new Error("No se realizó ninguna llamada a Google Sheets");
  }
  const init = lastCall[1];
  if (!init || typeof init.body !== "string") {
    throw new Error("La llamada a Google Sheets no incluye body JSON");
  }
  return JSON.parse(init.body) as SheetsRequestPayload;
};

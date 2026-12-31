import pool from "../../src/database/db.config";
import { calcularEdadYCategoriaAl31Dic } from "../../src/utils/categories";

export const MISSING_ID = 999_999;

let dniSeq = 30_000_000;
let seq = 0;

export const dateOffsetArgentina = (daysFromNow: number): string => {
  const now = new Date();
  const todayArg = now.toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });
  const [year, month, day] = todayArg.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1, day + daysFromNow));
  return target.toISOString().slice(0, 10);
};

export const futureDate = (daysFromNow: number): string =>
  dateOffsetArgentina(daysFromNow);

export const createUserBody = (overrides: Record<string, unknown> = {}) => {
  seq += 1;
  return {
    full_name: `Nuevo Usuario ${seq}`,
    password: "Password123!",
    id_role: 3,
    ...overrides,
  };
};

export const createMemberBody = (
  id_gym: number,
  overrides: Record<string, unknown> = {},
) => {
  seq += 1;
  dniSeq += 1;
  return {
    full_name: `Alumno Prueba ${seq}`,
    birth_date: "2016-05-10",
    id_gym,
    dni: dniSeq,
    id_level: 1,
    ...overrides,
  };
};

export const createTournamentBody = (overrides: Record<string, unknown> = {}) => {
  seq += 1;
  return {
    name: `Torneo Prueba ${seq}`,
    startDate: futureDate(30),
    endDate: futureDate(32),
    inscription_date_end: futureDate(15),
    ...overrides,
  };
};

export interface SeedMemberOverrides {
  full_name?: string;
  birth_date?: string;
  age?: number;
  id_category?: number;
  id_gym: number;
  dni?: number;
  id_level?: number;
}

export const seedMember = async (overrides: SeedMemberOverrides) => {
  seq += 1;
  dniSeq += 1;
  const full_name = overrides.full_name ?? `Alumno DB ${seq}`;
  const birth_date = overrides.birth_date ?? "2016-05-10";
  const computed = calcularEdadYCategoriaAl31Dic(birth_date);
  const age = overrides.age ?? computed.age;
  const id_category = overrides.id_category ?? computed.id_category ?? 1;
  const dni = overrides.dni ?? dniSeq;
  const id_level = overrides.id_level ?? 1;

  const { rows } = await pool.query<{
    id: number;
    full_name: string;
    birth_date: string;
    age: number;
    id_category: number;
    id_gym: number;
    dni: number;
    id_level: number;
  }>(
    `INSERT INTO members (full_name, birth_date, age, id_category, id_gym, dni, id_level)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [full_name, birth_date, age, id_category, overrides.id_gym, dni, id_level],
  );
  return rows[0];
};

export interface SeedTournamentOverrides {
  name?: string;
  startDate?: string;
  endDate?: string;
  inscription_date_end?: string;
  exported_at?: Date | null;
}

export const seedTournament = async (overrides: SeedTournamentOverrides = {}) => {
  seq += 1;
  const name = overrides.name ?? `Torneo DB ${seq}`;
  const startDate = overrides.startDate ?? futureDate(30);
  const endDate = overrides.endDate ?? futureDate(32);
  const inscription_date_end = overrides.inscription_date_end ?? futureDate(15);
  const exported_at = overrides.exported_at ?? null;

  const { rows } = await pool.query<{
    id: number;
    name: string;
    date_range: string;
    inscription_date_end: string;
    exported_at: Date | null;
  }>(
    `INSERT INTO tournaments (name, date_range, inscription_date_end, exported_at)
     VALUES ($1, daterange($2, $3, '[]'), $4, $5)
     RETURNING *`,
    [name, startDate, endDate, inscription_date_end, exported_at],
  );
  return rows[0];
};

export const seedRegistration = async ({
  id_member,
  id_tournament,
  paid = false,
}: {
  id_member: number;
  id_tournament: number;
  paid?: boolean;
}) => {
  const { rows } = await pool.query(
    `INSERT INTO members_tournaments (id_member, id_tournament, paid)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [id_member, id_tournament, paid],
  );
  return rows[0];
};

export const seedLoginAttempt = async ({
  key,
  attempts,
  windowStart = new Date(),
}: {
  key: string;
  attempts: number;
  windowStart?: Date;
}) => {
  await pool.query(
    `INSERT INTO login_attempts (key, attempts, window_start)
     VALUES ($1, $2, $3)`,
    [key, attempts, windowStart],
  );
};

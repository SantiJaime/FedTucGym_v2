import { defineConfig } from "vitest/config";

const TEST_ENV = {
  NODE_ENV: "test",
  TZ: "UTC",
  DOTENV_CONFIG_QUIET: "true",
  PORT: "3000",
  PGHOST: "127.0.0.1",
  PGPORT: "5432",
  PGUSER: "postgres",
  PGPASSWORD: "test_password",
  PGDATABASE: "fedtucgym_unit_unused",
  PGSCHEMA: "fedtucgym",
  JWT_SECRET: "test-jwt-secret-key-minimum-32-chars!!",
  JWT_REFRESH_SECRET: "test-refresh-secret-key-minimum-32!!",
  COOKIE_SECRET: "test-cookie-secret-key-minimum-32!!",
  SHEETS_SCRIPT_URL: "https://sheets.test.local/exec",
  SHEETS_SECRET: "test-sheets-secret",
  CRON_SECRET: "test-cron-secret",
};

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/unit/**/*.test.ts"],
          mockReset: true,
          restoreMocks: true,
          env: TEST_ENV,
        },
      },
      {
        test: {
          name: "integration",
          environment: "node",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["./tests/setup/global-setup.ts"],
          setupFiles: ["./tests/setup/env.ts", "./tests/setup/setup.ts"],
          mockReset: true,
          restoreMocks: true,
          testTimeout: 15_000,
          hookTimeout: 30_000,
          env: TEST_ENV,
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: [
        "src/index.ts",
        "src/types/**",
        "src/constants/**",
        "src/routes/scores.routes.ts",
        "src/controllers/scores.controller.ts",
        "src/services/scores.service.ts",
        "src/schemas/scores.schema.ts",
      ],
      thresholds: {
        lines: 80,
        "src/middleware/**/*.ts": { branches: 90 },
        "src/errors/**/*.ts": { branches: 90 },
        "src/utils/jwt.config.ts": { branches: 90 },
        "src/utils/utils.ts": { branches: 90 },
        "src/routes/cron.routes.ts": { branches: 90 },
        "src/services/sheets.service.ts": { branches: 90 },
        "src/controllers/members.controller.ts": { branches: 90 },
        "src/controllers/tournaments.controller.ts": { branches: 90 },
        // Nota: no se exige 90% de ramas en users.service.ts (delete() usa id_user, deuda conocida)
        // ni en members.service.ts (deleteUnpaidInscriptions pausado por S4 y catches 23503/23502 inalcanzables).
      },
    },
  },
});

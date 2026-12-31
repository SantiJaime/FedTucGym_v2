import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    mockReset: true,
    restoreMocks: true,
    env: {
      TZ: "UTC",
      VITE_URL_BACK_DEPLOY: "/api",
    },
  },
});

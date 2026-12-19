import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["supabase/tests/api/**/*.test.ts"],
    testTimeout: 120_000,
    hookTimeout: 60_000,
  },
});

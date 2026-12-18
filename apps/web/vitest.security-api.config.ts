import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["supabase/tests/api/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});

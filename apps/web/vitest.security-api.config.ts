import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["supabase/tests/api/**/*.test.ts"],
    // Both suites log in to the same synthetic MFA accounts; parallel runs can
    // invalidate Auth sessions/challenges and make security results flaky.
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 60_000,
  },
});

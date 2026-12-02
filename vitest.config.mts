import { defineConfig } from "vitest/config";

// Run through `npm test` (scripts/vitest.mjs), which fixes a Windows path quirk.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});

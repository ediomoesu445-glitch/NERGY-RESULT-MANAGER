import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\//, replacement: root.replace(/\\/g, "/") },
      // `server-only` throws outside a React Server Component build; tests run in plain Node.
      {
        find: /^server-only$/,
        replacement: fileURLToPath(new URL("./tests/server-only-stub.ts", import.meta.url)),
      },
    ],
  },
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    exclude: ["node_modules/**", ".next/**", "generated/**"],
    setupFiles: ["dotenv/config"],
    testTimeout: 30_000,
  },
});

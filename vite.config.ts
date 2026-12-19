import { defineConfig } from "vitest/config"

export default defineConfig({
  base: "/",
  server: {
    host: "0.0.0.0",
    port: 8734,
    strictPort: true,
    proxy: { "/api/party": "http://127.0.0.1:8735" },
  },
  preview: {
    host: "0.0.0.0",
    port: 8734,
    strictPort: true,
    proxy: { "/api/party": "http://127.0.0.1:8735" },
  },
  build: {
    target: "es2022",
    outDir: "dist",
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
})

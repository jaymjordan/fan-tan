import { defineConfig } from "vitest/config"

export default defineConfig({
  base: "/",
  server: { host: "0.0.0.0", port: 8734, strictPort: true },
  preview: { host: "0.0.0.0", port: 8734, strictPort: true },
  build: {
    target: "es2022",
    outDir: "dist",
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
})

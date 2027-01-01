import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import host from "./vercel.json" with { type: "json" };

/** The preview server sends the same headers as the real site, so a blocked script shows up here first. */
const headers = Object.fromEntries(host.headers[0].headers.map((h) => [h.key, h.value]));

export default defineConfig({
  plugins: [react()],
  worker: { format: "es" },
  build: { target: "es2022" },
  preview: { headers },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});

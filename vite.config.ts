import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import host from "./vercel.json" with { type: "json" };
import { First } from "./src/ui/First";

/** The preview server sends the same headers as the real site, so a blocked script shows up here first. */
const headers = Object.fromEntries(host.headers[0].headers.map((h) => [h.key, h.value]));

/** Writes the first screen into the page itself, so it shows before any script has arrived. */
const firstScreen = {
  name: "first-screen",
  transformIndexHtml: (html: string, { path }: { path: string }) => (path === "/index.html" ? html.replace('<div id="root">', `<div id="root">${renderToStaticMarkup(createElement(First))}`) : html),
};

export default defineConfig({
  plugins: [react(), firstScreen],
  worker: { format: "es" },
  build: { target: "es2022", rollupOptions: { input: ["index.html", "guess.html"] } },
  preview: { headers },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});

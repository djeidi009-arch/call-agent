import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

// Built into ../static, which FastAPI serves at /static (index.html at /).
export default defineConfig({
  base: "/static/",
  plugins: [react(), tailwindcss()],
  define: { "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV ?? "production") },
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  build: { outDir: "../static", emptyOutDir: true },
  server: {
    proxy: {
      "/api": "http://localhost:8000",
      "/ws": { target: "ws://localhost:8000", ws: true },
    },
  },
});

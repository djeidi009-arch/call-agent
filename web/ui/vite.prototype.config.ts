import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

// Clickable prototype: the same app on an in-memory fake backend (src/prototype/mock-backend.ts),
// built with relative asset paths so the folder can be hosted anywhere. `npm run build:prototype`.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    "import.meta.env.VITE_PROTOTYPE": JSON.stringify("1"),
  },
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  build: { outDir: "../../docs/prototype", emptyOutDir: true },
});

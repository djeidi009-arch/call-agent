import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { initTheme } from "./lib/theme";
import App from "./App";
import { installMockBackend } from "./prototype/mock-backend";

initTheme();
if (import.meta.env.VITE_PROTOTYPE) installMockBackend();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

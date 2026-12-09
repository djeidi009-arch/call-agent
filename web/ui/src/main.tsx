import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { installMockBackend } from "./prototype/mock-backend";

if (import.meta.env.VITE_PROTOTYPE) installMockBackend();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

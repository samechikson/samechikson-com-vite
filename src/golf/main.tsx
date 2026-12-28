import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import Hud from "./Hud";
import Scene from "./scene/Scene";

const rootElement = document.getElementById("app");
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <Scene />
      <Hud />
      <Analytics />
    </StrictMode>
  );
} else {
  console.error("Root element not found");
}

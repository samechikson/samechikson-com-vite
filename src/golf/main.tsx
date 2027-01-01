import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import Hud from "./Hud";
import { game, lastCourse } from "./game/Game";
import { COURSES } from "./game/courses";
import Scene from "./scene/Scene";

const rootElement = document.getElementById("app");

async function start(element: HTMLElement) {
  // There's nothing to draw until a course has been downloaded.
  await game.open(lastCourse());
  if (game.openFailed) await game.open(COURSES[0]);
  if (game.openFailed) {
    element.textContent = "The course didn't load. Refresh to try again.";
    return;
  }
  createRoot(element).render(
    <StrictMode>
      <Scene />
      <Hud />
      <Analytics />
    </StrictMode>
  );
}

if (rootElement) {
  start(rootElement);
} else {
  console.error("Root element not found");
}

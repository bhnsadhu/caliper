import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

const root = document.getElementById("root")!;
// The HTML came with the first screen in it, and its words may still be rising. Carry on from there.
const already = root.querySelector("h1")?.getAnimations?.()[0]?.currentTime ?? 0;
document.documentElement.style.setProperty("--since", `${Math.round(Number(already))}ms`);

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

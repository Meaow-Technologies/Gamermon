import "@fontsource-variable/archivo";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/jetbrains-mono";
import "./styles/tokens.css";
import { mount } from "svelte";
import App from "./App.svelte";

// Recover cleanly when a tab opened before a new deploy requests an old lazy chunk hash.
// Bounded via sessionStorage (30s cooldown) so genuine network failures never reload-loop.
const CHUNK_RELOAD_KEY = "gm_chunk_reload_at";
window.addEventListener("vite:preloadError", (event) => {
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? "0");
    if (Date.now() - last > 30_000) {
      event.preventDefault();
      sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
      window.location.reload();
    }
  } catch {
    // sessionStorage unavailable — let {#await} catch fallback render a manual reload button
  }
});

const target = document.getElementById("app");
if (target) {
  mount(App, { target });
}

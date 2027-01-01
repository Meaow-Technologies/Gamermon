import { defineConfig, type Plugin } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";

function resolveBuildId(command: "build" | "serve"): string {
  if (command === "serve") return "dev";
  const envId =
    process.env.WORKERS_CI_COMMIT_SHA ||
    process.env.CF_PAGES_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    "";
  const shortSha = envId ? envId.slice(0, 10) : "local";
  return `${shortSha}-${Date.now().toString(36)}`;
}

function gamermonVersionPlugin(buildId: string): Plugin {
  return {
    name: "gamermon-version-json",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: JSON.stringify({ buildId }),
      });
    },
  };
}

export default defineConfig(({ command }) => {
  const buildId = resolveBuildId(command);
  return {
    plugins: [tailwindcss(), svelte(), gamermonVersionPlugin(buildId)],
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
    server: {
      port: 5173,
      proxy: {
        "/api": "http://localhost:8787",
        "/ws": {
          target: "ws://localhost:8787",
          ws: true,
        },
      },
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
      target: "es2022",
      cssMinify: true,
    },
  };
});

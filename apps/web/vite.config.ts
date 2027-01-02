import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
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

/**
 * Computes an 8-char SHA-256 content digest for every static file under `public/`
 * so any byte change automatically produces a brand-new `?h=` cache key at build time.
 */
function computePublicAssetHashes(publicDir: string): Record<string, string> {
  const map: Record<string, string> = {};
  const skip = new Set(["_headers", "version.json"]);
  function walk(dir: string): void {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && !skip.has(entry.name)) {
        const rel = "/" + path.relative(publicDir, full).split(path.sep).join("/");
        const buf = fs.readFileSync(full);
        map[rel] = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 8);
      }
    }
  }
  walk(publicDir);
  return map;
}

function gamermonVersionPlugin(buildId: string, assetHashes: Record<string, string>): Plugin {
  return {
    name: "gamermon-version-and-asset-hashes",
    transformIndexHtml(html) {
      const brandHash = assetHashes["/brand.jpg"];
      if (!brandHash) return html;
      return html.replaceAll('"/brand.jpg"', `"/brand.jpg?h=${brandHash}"`);
    },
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
  const assetHashes = computePublicAssetHashes(path.resolve(import.meta.dirname, "public"));
  return {
    plugins: [tailwindcss(), svelte(), gamermonVersionPlugin(buildId, assetHashes)],
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
      __PUBLIC_ASSET_HASHES__: JSON.stringify(assetHashes),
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

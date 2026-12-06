import { getPluginApi } from "@vitejs/plugin-rsc";
import type { Plugin, ResolvedConfig } from "vite";

export function rscCssPreloads(): Plugin {
  let config: ResolvedConfig;
  const cssChunks = new Set<string>();

  return {
    name: "hub:rsc-css-preloads",
    apply: "build",
    configResolved(resolvedConfig) {
      config = resolvedConfig;
    },
    generateBundle: {
      order: "pre",
      handler(_, bundle) {
        if (this.environment.name !== "client") return;

        cssChunks.clear();
        for (const chunk of Object.values(bundle)) {
          if (
            chunk.type === "chunk" &&
            chunk.exports.length === 0 &&
            chunk.moduleIds.length > 0 &&
            chunk.moduleIds.every((id) => /\.css(?:\?|$)/.test(id))
          ) {
            cssChunks.add(chunk.fileName);
          }
        }
      },
    },
    writeBundle: {
      order: "post",
      handler(_, bundle) {
        if (this.environment.name !== "client") return;

        // The RSC plugin captures dependencies before Vite removes pure CSS JS chunks.
        // Reconcile those URLs before the manifest is written for SSR and RSC.
        const removed = new Set(
          [...cssChunks].filter((fileName) => !Object.hasOwn(bundle, fileName))
            .map((fileName) => config.base + fileName),
        );
        if (removed.size === 0) return;

        const manifest = getPluginApi(config)?.manager.buildAssetsManifest;
        for (const deps of Object.values(manifest?.clientReferenceDeps ?? {})) {
          deps.js = deps.js.filter((url) => typeof url !== "string" || !removed.has(url));
        }
      },
    },
  };
}

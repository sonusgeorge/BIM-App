/// <reference types="vitest/config" />
import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

const fragmentsVersion: string = JSON.parse(
  readFileSync("node_modules/@thatopen/fragments/package.json", "utf8"),
).version;

// three's TTFLoader (pulled in by @thatopen/components-front) statically
// imports opentype.js straight from the jsDelivr CDN. If that host is slow,
// blocked or offline, the whole app module graph fails and the page stays
// blank. Redirect it to the locally installed copy so the app is
// self-contained.
const OPENTYPE_CDN = "https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/+esm";

function localOpentype(): Plugin {
  return {
    name: "local-opentype",
    enforce: "pre",
    async resolveId(source, importer) {
      if (source !== OPENTYPE_CDN) return null;
      return this.resolve("opentype.js", importer, { skipSelf: true });
    },
  };
}

export default defineConfig({
  // Relative base so the build works from any sub-path (e.g. GitHub Pages
  // serves project sites at /<repo>/).
  base: "./",
  define: {
    __FRAGMENTS_VERSION__: JSON.stringify(fragmentsVersion),
  },
  plugins: [localOpentype()],
  optimizeDeps: {
    // Dev-server pre-bundling has its own resolver; apply the same redirect.
    rolldownOptions: {
      plugins: [
        {
          name: "local-opentype-deps",
          resolveId(source: string) {
            if (source !== OPENTYPE_CDN) return null;
            return this.resolve("opentype.js");
          },
        },
      ],
    },
  },
  server: {
    port: 5173,
    host: true,
  },
  test: {
    passWithNoTests: true,
  },
});

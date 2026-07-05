// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    // Force the bare "buffer" / "process" specifiers to resolve to the npm
    // browser polyfill packages instead of Vite's empty node-builtin shim.
    // Needed by @react-pdf/renderer (client-only) which references the Node
    // globals `Buffer` and `process` at runtime.
    resolve: {
      alias: {
        buffer: "buffer/",
        process: "process/browser",
      },
    },
    define: {
      global: "globalThis",
    },
  },
});

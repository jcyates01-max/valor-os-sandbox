// Browser polyfills required by @react-pdf/renderer.
// react-pdf references Node globals (Buffer, process) that don't exist in the
// browser. This module is imported ONLY from client-only PDF code paths, so it
// never runs during SSR.
//
// The bare "buffer" / "process" specifiers are aliased to the npm browser
// polyfill packages in vite.config.ts.
import { Buffer as NodeBuffer } from "buffer";
import nodeProcess from "process";

if (typeof globalThis !== "undefined") {
  const g = globalThis as unknown as Record<string, unknown>;
  if (!g.Buffer) g.Buffer = NodeBuffer;
  if (!g.process) g.process = nodeProcess;
  if (!g.global) g.global = globalThis;
}

export {};

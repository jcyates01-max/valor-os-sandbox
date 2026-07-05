// Browser polyfills required by @react-pdf/renderer.
// react-pdf references Node globals (Buffer, process) that don't exist in the
// browser. This module is imported ONLY from client-only PDF code paths, so it
// never runs during SSR.
import { Buffer } from "buffer";
import process from "process";

if (typeof globalThis !== "undefined") {
  const g = globalThis as unknown as {
    Buffer?: typeof Buffer;
    process?: typeof process;
    global?: typeof globalThis;
  };
  if (!g.Buffer) g.Buffer = Buffer;
  if (!g.process) g.process = process;
  if (!g.global) g.global = globalThis;
}

export {};

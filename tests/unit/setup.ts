// The unit tests run in the vmThreads pool: a file gets a fresh VM context instead of a fresh
// process, which is what makes the run fast, and such a context lacks a few of Node's web globals.
// The Playground's share links deflate with these.
import { CompressionStream, DecompressionStream } from "node:stream/web";

Object.assign(globalThis, {
  CompressionStream: globalThis.CompressionStream ?? CompressionStream,
  DecompressionStream: globalThis.DecompressionStream ?? DecompressionStream,
});

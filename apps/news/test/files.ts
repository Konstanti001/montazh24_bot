/** Файлы картинки с диска: в Node вместо сборки воркера. */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { CardFiles } from "../src/render.ts";

const read = (path: string | URL) => { const b = readFileSync(path); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const asset = (name: string) => read(new URL(`../assets/${name}`, import.meta.url));
export const diskFiles = (): CardFiles => ({
  wasm: read(createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm")),
  fonts: ["Inter-Bold.otf", "Inter-SemiBold.otf"].map(asset),
});

/** SVG → PNG внутри воркера: resvg и шрифты шаблона. Подключается только когда просят картинку. */
import { initWasm, Resvg } from "@resvg/resvg-wasm";

export interface CardFiles { wasm: WebAssembly.Module | BufferSource; fonts: ArrayBuffer[] }
let ready: Promise<void> | null = null;

export async function renderPng(svg: string, files: CardFiles): Promise<Uint8Array> {
  await (ready ??= initWasm(files.wasm));
  const r = new Resvg(svg, { font: { fontBuffers: files.fonts.map((f) => new Uint8Array(f)), defaultFontFamily: "Inter" } });
  try {
    const out = r.render();
    try { return out.asPng(); } finally { out.free(); }
  } finally { r.free(); }
}

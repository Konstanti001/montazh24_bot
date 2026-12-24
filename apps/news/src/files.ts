/** Файлы картинки: едут внутри воркера байтами (`rules` в wrangler.jsonc). Inter, лицензия OFL в assets/. */
import wasm from "@resvg/resvg-wasm/index_bg.wasm";
import bold from "../assets/Inter-Bold.otf";
import semibold from "../assets/Inter-SemiBold.otf";
import type { CardFiles } from "./render.ts";

export const FILES: CardFiles = { wasm, fonts: [bold, semibold] };

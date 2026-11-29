// Bundle the motion templates once (at image build time), so renders don't run webpack.
// Usage: node motion-templates/bundle.ts [outDir]
import { bundle } from "@remotion/bundler";

const here = new URL(".", import.meta.url).pathname;
const outDir = process.argv[2] ?? `${here}build`;
const url = await bundle({ entryPoint: `${here}index.ts`, outDir, publicDir: `${here}../fonts`, enableCaching: false });
console.log(`motion templates bundled: ${url}`);

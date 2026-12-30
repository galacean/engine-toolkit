import { precompile } from "@galacean/engine-shader-compiler/bundler/precompile";
import path from "node:path";
import { pathToFileURL } from "node:url";

export function precompileShaders(location, watch = false) {
  return precompile({
    input: path.join(location, "src"),
    output: path.join(location, "compiledShaders"),
    platformTarget: 1, // GLSL ES 3.00 in shader-compiler alpha.33
    clean: true,
    emitIndex: true,
    watch
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await precompileShaders(process.cwd());
}

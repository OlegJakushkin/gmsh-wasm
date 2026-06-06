import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const demoDir = dirname(dirname(fileURLToPath(import.meta.url)));
const srcPkg = join(demoDir, "..", "pkg");
const dstPkg = join(demoDir, "public", "pkg");
const meshOptionsSrc = join(demoDir, "mesh_options.json");
const meshOptionsDst = join(demoDir, "public", "mesh_options.json");

function hasWasmArtifacts(dir) {
  return (
    existsSync(join(dir, "gmsh_wasm.js")) &&
    existsSync(join(dir, "gmsh_wasm.wasm"))
  );
}

mkdirSync(srcPkg, { recursive: true });
mkdirSync(dstPkg, { recursive: true });

if (!hasWasmArtifacts(srcPkg)) {
  console.error(
    [
      "WASM bundle missing in contrib/wasm/pkg (need gmsh_wasm.js and gmsh_wasm.wasm).",
      "",
      "Build and export with Docker:",
      "  docker compose --profile build build wasm",
      "  docker compose run --rm wasm-export",
      "",
      "Or from contrib/wasm/demo:",
      "  npm run wasm:build",
      "",
      "See contrib/wasm/README.md for manual Emscripten instructions.",
    ].join("\n"),
  );
  process.exit(1);
}

for (const name of readdirSync(srcPkg)) {
  cpSync(join(srcPkg, name), join(dstPkg, name), { force: true });
}

if (existsSync(meshOptionsSrc)) {
  cpSync(meshOptionsSrc, meshOptionsDst, { force: true });
} else {
  console.warn(`Warning: ${meshOptionsSrc} not found (run wasm build to generate it).`);
}

console.log(`Copied WASM artifacts to ${dstPkg}`);

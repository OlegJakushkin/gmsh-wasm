import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const modulePath = process.argv[2] || join(__dirname, "../pkg/gmsh_wasm.js");

const lineGeo = "Point(1) = {0, 0, 0, 0.1}; Point(2) = {1, 0, 0, 0.1}; Line(1) = {1, 2};";

async function main() {
  const pkgDir = dirname(modulePath);
  const { default: createGmshModule } = await import(pathToFileURL(modulePath).href);
  const gmsh = await createGmshModule({
    wasmBinary: readFileSync(join(pkgDir, "gmsh_wasm.wasm")),
  });

  gmsh.initialize();
  gmsh.loadGeo(lineGeo);

  let err = gmsh.getLastError();
  if (err) throw new Error(`loadGeo failed: ${err}`);

  gmsh.generateMesh(1);
  err = gmsh.getLastError();
  if (err) throw new Error(`generateMesh failed: ${err}`);

  const mesh = gmsh.getMesh();
  const nodeCount = mesh.nodeTags.size?.() ?? mesh.nodeTags.length ?? 0;
  const typeCount = mesh.elementTypes.size?.() ?? mesh.elementTypes.length ?? 0;
  if (!nodeCount) {
    throw new Error("Expected mesh nodes, got none");
  }
  if (!typeCount) {
    throw new Error("Expected mesh element groups, got none");
  }

  console.log(`OK: ${nodeCount} nodes, ${typeCount} element type groups`);
  gmsh.finalize();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

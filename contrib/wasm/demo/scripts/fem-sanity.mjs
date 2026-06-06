import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeGeo } from "../geo-utils.js";
import { normalizeMeshData } from "../wasm-utils.js";
import { solveLinearElasticity } from "../fem/linear-elasticity.js";
import { DEFAULT_FEM_BC } from "../geometries.js";

const demoDir = dirname(dirname(fileURLToPath(import.meta.url)));
const wasmDir = join(demoDir, "..", "pkg");
const geo = readFileSync(join(demoDir, "geometries.js"), "utf8");
const geoMatch = geo.match(/export const BLOCK_CYL_HOLE_FEM_GEO = `([\s\S]*?)`;/);
if (!geoMatch) throw new Error("FEM geo preset not found");
const femGeo = geoMatch[1];

const createGmshModule = (await import(pathToFileURL(join(wasmDir, "gmsh_wasm.js")).href)).default;
const gmsh = await createGmshModule({ locateFile: (p) => join(wasmDir, p) });
gmsh.initialize();
gmsh.loadGeo(normalizeGeo(femGeo));
gmsh.generateMesh(3);
const meshData = normalizeMeshData(gmsh.getMesh());
const result = solveLinearElasticity(meshData, DEFAULT_FEM_BC);
gmsh.finalize();

const { maxDisp, maxStress, tets } = result.stats;
console.log(`FEM sanity: ${tets} tets, max |u|=${maxDisp.toExponential(3)}, max vm=${maxStress.toFixed(1)} Pa`);
if (!Number.isFinite(maxDisp) || maxDisp <= 0 || maxDisp > 1e-3) {
  console.error("FEM displacement out of expected range (0, 1e-3] m");
  process.exit(1);
}
if (!Number.isFinite(maxStress) || maxStress <= 0 || maxStress > 1e8) {
  console.error("FEM stress out of expected range");
  process.exit(1);
}

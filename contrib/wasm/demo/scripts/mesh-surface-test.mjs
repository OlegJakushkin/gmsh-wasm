/** Node test: mesh sphere boolean and count renderable surface cells. */
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeMeshData } from "../wasm-utils.js";
import { normalizeGeo } from "../geo-utils.js";
import { parseMeshBooleanDirective, applyMeshBooleanDifference } from "../mesh-boolean.js";
import { GEO_PRESETS } from "../geometries.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgDir = join(__dirname, "../../pkg");
const modulePath = join(pkgDir, "gmsh_wasm.js");

const CORNER_NODES = { 1: 2, 2: 3, 3: 4, 4: 4, 5: 8, 6: 6, 7: 5, 8: 4, 15: 4 };

function buildTagToIndex(nodeTags) {
  const tagToIndex = new Map();
  nodeTags.forEach((tag, index) => tagToIndex.set(Number(tag), index));
  return tagToIndex;
}

function elementNodeGroups(elementType, elementTags, flatNodeTags) {
  const nodesPerElem = CORNER_NODES[elementType];
  if (!nodesPerElem || !elementTags.length) return [];
  const groups = [];
  for (let elemIdx = 0; elemIdx < elementTags.length; elemIdx += 1) {
    const start = elemIdx * nodesPerElem;
    groups.push(flatNodeTags.slice(start, start + nodesPerElem));
  }
  return groups;
}

function countSurface(meshData) {
  const tagToIndex = buildTagToIndex(meshData.nodeTags);
  let surfaceTris = 0;
  let volumeBoundaryTris = 0;
  const typeCounts = {};

  meshData.elementTypes.forEach((elementType, groupIdx) => {
    const n = meshData.elementTags[groupIdx]?.length || 0;
    typeCounts[elementType] = (typeCounts[elementType] || 0) + n;

    const elementTags = meshData.elementTags[groupIdx] || [];
    const flatNodeTags = meshData.elementNodeTags[groupIdx] || [];
    const nodeGroups = elementNodeGroups(elementType, elementTags, flatNodeTags);

    if (elementType === 2 || elementType === 3) {
      for (const nodes of nodeGroups) {
        const cornerCount = CORNER_NODES[elementType];
        const ids = [];
        for (let i = 0; i < cornerCount; i += 1) {
          const nodeIdx = tagToIndex.get(Number(nodes[i]));
          if (nodeIdx === undefined) {
            ids.length = 0;
            break;
          }
          ids.push(nodeIdx);
        }
        if (ids.length === cornerCount) surfaceTris += 1;
      }
    }
  });

  if (surfaceTris === 0) {
    // volume boundary fallback (simplified)
    const faceCount = new Map();
    meshData.elementTypes.forEach((elementType, groupIdx) => {
      if (elementType !== 4) return;
      const elementTags = meshData.elementTags[groupIdx] || [];
      const flatNodeTags = meshData.elementNodeTags[groupIdx] || [];
      const nodeGroups = elementNodeGroups(elementType, elementTags, flatNodeTags);
      for (const nodes of nodeGroups) {
        const ids = nodes.map((tag) => tagToIndex.get(Number(tag)));
        if (ids.some((id) => id === undefined)) continue;
        const faces = [
          [ids[0], ids[1], ids[2]],
          [ids[0], ids[1], ids[3]],
          [ids[0], ids[2], ids[3]],
          [ids[1], ids[2], ids[3]],
        ];
        for (const f of faces) {
          const key = f.slice().sort((a, b) => a - b).join("_");
          faceCount.set(key, (faceCount.get(key) || 0) + 1);
        }
      }
    });
    volumeBoundaryTris = [...faceCount.values()].filter((c) => c === 1).length;
  }

  return { surfaceTris, volumeBoundaryTris, typeCounts };
}

async function main() {
  const geoSource = GEO_PRESETS.sphereBoolean3d.geo;
  const normalizedGeo = normalizeGeo(geoSource);
  const { default: createGmshModule } = await import(pathToFileURL(modulePath).href);
  const gmsh = await createGmshModule({
    wasmBinary: readFileSync(join(pkgDir, "gmsh_wasm.wasm")),
  });
  gmsh.initialize();
  gmsh.setOptionNumber("General.NumThreads", 1);
  gmsh.loadGeo(normalizedGeo);
  gmsh.generateMesh(3);
  let meshData = normalizeMeshData(gmsh.getMesh());
  const before = countSurface(meshData);
  const booleanSpec = parseMeshBooleanDirective(geoSource);
  const result = applyMeshBooleanDifference(meshData, booleanSpec);
  meshData = result.meshData;
  const after = countSurface(meshData);
  console.log("before boolean:", before);
  console.log("after boolean:", after);
  console.log("kept tets:", result.keptVolume);
  gmsh.finalize();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

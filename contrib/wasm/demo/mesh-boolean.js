const VOLUME_ELEMENT_TYPES = new Set([4, 5, 6, 7, 11, 12]);

const CORNER_NODES = {
  4: 4,
  5: 8,
  6: 6,
  7: 5,
  11: 10,
  12: 27,
};

function parseSphereLine(line, prefix) {
  const match = line.match(new RegExp(`^\\s*//\\s*${prefix}:\\s*([^;]+)`, "i"));
  if (!match) return null;
  const parts = match[1].split(",").map((p) => Number(p.trim()));
  if (parts.length < 4 || parts.some((n) => !Number.isFinite(n))) return null;
  return { cx: parts[0], cy: parts[1], cz: parts[2], r: parts[3] };
}

/** Parse `// @wasm-mesh-boolean: difference` directives from .geo source. */
export function parseMeshBooleanDirective(geoSource) {
  const lines = geoSource.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  let mode = null;
  let base = null;
  let tool = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^\/\/\s*@wasm-mesh-boolean:\s*difference/i.test(trimmed)) {
      mode = "difference";
      continue;
    }
    if (mode !== "difference") continue;
    if (!base) base = parseSphereLine(line, "base-sphere");
    if (!tool) tool = parseSphereLine(line, "tool-sphere");
  }

  if (mode !== "difference" || !base || !tool) return null;
  return { mode, base, tool };
}

function buildTagToIndex(nodeTags) {
  const tagToIndex = new Map();
  nodeTags.forEach((tag, index) => tagToIndex.set(Number(tag), index));
  return tagToIndex;
}

function pointInSphere(x, y, z, sphere, eps = 1e-9) {
  const dx = x - sphere.cx;
  const dy = y - sphere.cy;
  const dz = z - sphere.cz;
  return dx * dx + dy * dy + dz * dz <= sphere.r * sphere.r + eps;
}

function elementCentroid(coords, tagToIndex, nodeTags, cornerCount) {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (let i = 0; i < cornerCount; i += 1) {
    const idx = tagToIndex.get(Number(nodeTags[i]));
    if (idx === undefined) return null;
    sx += coords[3 * idx];
    sy += coords[3 * idx + 1];
    sz += coords[3 * idx + 2];
  }
  return [sx / cornerCount, sy / cornerCount, sz / cornerCount];
}

/** Keep volume elements whose centroid lies in base sphere minus tool sphere. */
export function applyMeshBooleanDifference(meshData, { base, tool }) {
  const tagToIndex = buildTagToIndex(meshData.nodeTags);
  const coords = meshData.coords;

  const elementTypes = [];
  const elementTags = [];
  const elementNodeTags = [];
  let keptVolume = 0;
  let removedVolume = 0;

  meshData.elementTypes.forEach((elementType, groupIdx) => {
    const tags = meshData.elementTags[groupIdx] || [];
    const nodes = meshData.elementNodeTags[groupIdx] || [];
    const cornerCount = CORNER_NODES[elementType];
    const isVolume = VOLUME_ELEMENT_TYPES.has(elementType) && cornerCount;

    const keptTags = [];
    const keptNodes = [];

    if (!isVolume) {
      elementTypes.push(elementType);
      elementTags.push(tags);
      elementNodeTags.push(nodes);
      return;
    }

    for (let elemIdx = 0; elemIdx < tags.length; elemIdx += 1) {
      const start = elemIdx * cornerCount;
      const nodeGroup = nodes.slice(start, start + cornerCount);
      const centroid = elementCentroid(coords, tagToIndex, nodeGroup, cornerCount);
      if (!centroid) continue;

      const inBase = pointInSphere(centroid[0], centroid[1], centroid[2], base);
      const inTool = pointInSphere(centroid[0], centroid[1], centroid[2], tool);
      if (inBase && !inTool) {
        keptTags.push(tags[elemIdx]);
        keptNodes.push(...nodeGroup);
        keptVolume += 1;
      } else {
        removedVolume += 1;
      }
    }

    if (keptTags.length) {
      elementTypes.push(elementType);
      elementTags.push(keptTags);
      elementNodeTags.push(keptNodes);
    }
  });

  return {
    meshData: {
      nodeTags: meshData.nodeTags,
      coords: meshData.coords,
      elementTypes,
      elementTags,
      elementNodeTags,
    },
    keptVolume,
    removedVolume,
  };
}

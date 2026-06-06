const TET_CORNERS = 4;

export function extractTets(meshData) {
  const tagToIndex = new Map();
  meshData.nodeTags.forEach((tag, index) => tagToIndex.set(Number(tag), index));

  const tets = [];
  meshData.elementTypes.forEach((elementType, groupIdx) => {
    if (elementType !== 4) return;
    const elementTags = meshData.elementTags[groupIdx] || [];
    const flatNodeTags = meshData.elementNodeTags[groupIdx] || [];
    for (let elemIdx = 0; elemIdx < elementTags.length; elemIdx += 1) {
      const start = elemIdx * TET_CORNERS;
      const nodes = flatNodeTags.slice(start, start + TET_CORNERS).map((tag) => tagToIndex.get(Number(tag)));
      if (nodes.some((n) => n === undefined)) continue;
      tets.push(nodes);
    }
  });
  return { tagToIndex, tets, nodeCount: meshData.nodeTags.length };
}

export function nodeCoords(meshData) {
  const coords = meshData.coords;
  const n = meshData.nodeTags.length;
  const out = new Array(n);
  for (let i = 0; i < n; i += 1) {
    out[i] = [coords[3 * i], coords[3 * i + 1], coords[3 * i + 2]];
  }
  return out;
}

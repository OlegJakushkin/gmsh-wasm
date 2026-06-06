/** Convert embind vector wrappers (or plain arrays) to native JS arrays. */
export function toArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value.size === "function" && typeof value.get === "function") {
    const out = new Array(value.size());
    for (let i = 0; i < out.length; i += 1) out[i] = value.get(i);
    return out;
  }
  return [];
}

export function normalizeMeshData(meshData) {
  return {
    nodeTags: toArray(meshData.nodeTags),
    coords: toArray(meshData.coords),
    elementTypes: toArray(meshData.elementTypes),
    elementTags: toArray(meshData.elementTags).map((group) => toArray(group)),
    elementNodeTags: toArray(meshData.elementNodeTags).map((group) => toArray(group)),
  };
}

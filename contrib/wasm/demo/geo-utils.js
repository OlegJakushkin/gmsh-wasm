/** Normalize .geo text for the WASM virtual filesystem (keep statement line breaks). */
export function normalizeGeo(geo) {
  return geo
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("//"))
    .join("\n");
}

/** Parse Mesh.* assignments from .geo source (editor is source of truth on remesh). */
export function parseGeoMeshOptions(geo) {
  const values = new Map();
  const lines = geo.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("//")) continue;

    const match = line.match(/^(Mesh\.[A-Za-z0-9_.]+)\s*=\s*([^;]+);/);
    if (!match) continue;

    const name = match[1];
    const raw = match[2].trim();
    const num = Number(raw);
    values.set(name, Number.isFinite(num) ? num : raw);
  }

  return values;
}

export function geoSourcesEqual(a, b) {
  return normalizeGeo(a) === normalizeGeo(b);
}

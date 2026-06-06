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

/** Drop // comments and blank lines (same rules as normalizeGeo, but keeps raw spacing for regex scans). */
function geoWithoutComments(geoSource) {
  return geoSource
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      return trimmed && !trimmed.startsWith("//");
    })
    .join("\n");
}

/** Read `SetFactory("...")` from .geo source (defaults to built-in kernel). */
export function getGeoFactory(geoSource) {
  const match = geoWithoutComments(geoSource).match(/SetFactory\s*\(\s*["']([^"']+)["']\s*\)/i);
  if (!match) return "Built-in";
  const factory = match[1].trim();
  if (/^opencascade$/i.test(factory)) return "OpenCASCADE";
  if (/^(built-in|gmsh)$/i.test(factory)) return "Built-in";
  return factory;
}

/** True when the .geo targets the OpenCASCADE kernel (not compiled into default WASM). */
export function requiresOpenCascade(geoSource) {
  return getGeoFactory(geoSource) === "OpenCASCADE";
}

const OCC_ONLY_COMMANDS = [
  "BooleanDifference",
  "BooleanUnion",
  "BooleanIntersection",
  "BooleanFragments",
  "BooleanSection",
  "ThruSections",
  "Box",
  "Sphere",
  "Cylinder",
  "Cone",
  "Torus",
  "Wedge",
  "ThickSolid",
  "Fillet",
  "Chamfer",
  "HealShapes",
  "ShapeFromFile",
];

/** Human-readable hint listing OCC-only commands used in the file. */
export function describeOpenCascadeUsage(geoSource) {
  const active = geoWithoutComments(geoSource);
  const used = OCC_ONLY_COMMANDS.filter((cmd) => new RegExp(`\\b${cmd}\\s*\\(`, "i").test(active));
  const factory = getGeoFactory(geoSource);
  const parts = [`geometry factory: ${factory}`];
  if (used.length) parts.push(`uses: ${used.slice(0, 6).join(", ")}${used.length > 6 ? ", …" : ""}`);
  return parts.join(" · ");
}

export function openCascadeWasmError(geoSource) {
  const detail = describeOpenCascadeUsage(geoSource);
  return (
    "This .geo uses OpenCASCADE (Box, ThruSections, BooleanDifference, etc.). " +
    "The default browser WASM build is compiled without OpenCASCADE — only the built-in geo kernel is available.\n\n" +
    `${detail}\n\n` +
    "Options:\n" +
    "• Use desktop Gmsh for this model (native build includes OpenCASCADE).\n" +
    "• Rebuild WASM with OpenCASCADE: see contrib/wasm/README.md section \"OpenCASCADE (experimental)\".\n" +
    "• Approximate simple booleans with // @wasm-mesh-boolean: difference (sphere presets only)."
  );
}

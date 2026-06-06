/** Gmsh .geo keywords and common snippets for editor autocompletion. */
export const GEO_KEYWORDS = [
  "Point",
  "Line",
  "Circle",
  "Curve Loop",
  "Plane Surface",
  "Surface",
  "Surface Loop",
  "Volume",
  "Physical Point",
  "Physical Curve",
  "Physical Surface",
  "Physical Volume",
  "Extrude",
  "Translate",
  "Rotate",
  "Duplicata",
  "BooleanUnion",
  "BooleanDifference",
  "BooleanIntersection",
  "BooleanFragments",
  "Coherence",
  "Transfinite Curve",
  "Transfinite Surface",
  "Recombine Surface",
  "MeshSize",
  "SetFactory",
  "lc",
  "For",
  "In",
  "EndFor",
  "If",
  "EndIf",
  "Sphere",
  "Box",
  "Cylinder",
];

export const GEO_SNIPPETS = [
  {
    label: "Mesh.Algorithm",
    detail: "2D mesh algorithm",
    apply: "Mesh.Algorithm = 6;",
  },
  {
    label: "Mesh.Algorithm3D",
    detail: "3D mesh algorithm",
    apply: "Mesh.Algorithm3D = 1;",
  },
  {
    label: "Mesh.MeshSizeFromCurvature",
    detail: "Edge tessellation from curvature",
    apply: "Mesh.MeshSizeFromCurvature = 24;",
  },
  {
    label: "lc",
    detail: "Characteristic length",
    apply: "lc = 0.1;",
  },
  {
    label: "Point",
    detail: "Create point",
    apply: "Point(1) = {0, 0, 0, lc};",
  },
  {
    label: "BooleanUnion",
    detail: "OpenCASCADE boolean union",
    apply: "BooleanUnion{ Volume{1, 2}; Delete; }",
  },
  {
    label: "@wasm-mesh-boolean",
    detail: "WASM volume boolean: subtract tool sphere from base",
    apply: "// @wasm-mesh-boolean: difference\n// base-sphere: 0, 0, 0, 1\n// tool-sphere: -0.5, 0, 0, 1",
  },
  {
    label: "Translate",
    detail: "Translate entities",
    apply: "Translate {0.5, 0, 0} { Volume{1}; }",
  },
  {
    label: "Duplicata",
    detail: "Duplicate entities",
    apply: "s() = Duplicata{ Volume{1}; };",
  },
];

export function buildMeshOptionCompletions(meshOptions) {
  const options = Array.isArray(meshOptions) ? meshOptions : meshOptions?.options || [];
  return options.map((opt) => ({
    label: opt.fullName,
    detail: opt.desc || opt.type,
    apply:
      opt.type === "number"
        ? `${opt.fullName} = ${opt.default};`
        : opt.type === "string"
          ? `${opt.fullName} = "${opt.default}";`
          : `${opt.fullName} = ...;`,
  }));
}

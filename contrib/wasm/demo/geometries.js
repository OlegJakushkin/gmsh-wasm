const UNIT_SPHERE_VOLUME = `Point(1) = {0, 0, 0, lc};
Point(2) = {1, 0, 0, lc};
Point(3) = {0, 1, 0, lc};
Point(4) = {-1, 0, 0, lc};
Point(5) = {0, -1, 0, lc};
Circle(1) = {2, 1, 3};
Circle(2) = {3, 1, 4};
Circle(3) = {4, 1, 5};
Circle(4) = {5, 1, 2};
Point(6) = {0, 0, -1, lc};
Point(7) = {0, 0, 1, lc};
Circle(5) = {3, 1, 6};
Circle(6) = {6, 1, 5};
Circle(7) = {5, 1, 7};
Circle(8) = {7, 1, 3};
Circle(9) = {2, 1, 7};
Circle(10) = {7, 1, 4};
Circle(11) = {4, 1, 6};
Circle(12) = {6, 1, 2};
Curve Loop(13) = {2, 8, -10};
Surface(14) = {13};
Curve Loop(15) = {10, 3, 7};
Surface(16) = {15};
Curve Loop(17) = {-8, -9, 1};
Surface(18) = {17};
Curve Loop(19) = {-11, -2, 5};
Surface(20) = {19};
Curve Loop(21) = {-5, -12, -1};
Surface(22) = {21};
Curve Loop(23) = {-3, 11, 6};
Surface(24) = {23};
Curve Loop(25) = {-7, 4, 9};
Surface(26) = {25};
Curve Loop(27) = {-4, 12, -6};
Surface(28) = {27};
Surface Loop(29) = {28, 26, 16, 14, 20, 24, 22, 18};
Volume(30) = {29};`;

export const SPHERE_OVERLAP_GEO = `// Overlapping unit spheres for edge tessellation experiments (built-in kernel).
// Boolean difference: unit sphere A at origin minus sphere B translated -0.5 on X.
//
// @wasm-mesh-boolean: difference
// base-sphere: 0, 0, 0, 1
// tool-sphere: -0.5, 0, 0, 1
//
// OpenCASCADE desktop equivalent (single shared-topology volume):
// SetFactory("OpenCASCADE");
// Sphere(1) = {0,0,0,1};
// Sphere(2) = {-0.5,0,0,1};
// BooleanDifference(3) = { Volume{1}; Delete; }{ Volume{2}; Delete; };

Mesh.Algorithm = 6;
Mesh.MeshSizeFromCurvature = 24;
lc = 0.16;

// -------------------------
// Sphere A centered at origin
// -------------------------

Point(1) = {0, 0, 0, lc};

Point(2) = {1, 0, 0, lc};
Point(3) = {0, 1, 0, lc};
Point(4) = {-1, 0, 0, lc};
Point(5) = {0, -1, 0, lc};

Circle(1) = {2, 1, 3};
Circle(2) = {3, 1, 4};
Circle(3) = {4, 1, 5};
Circle(4) = {5, 1, 2};

Point(6) = {0, 0, -1, lc};
Point(7) = {0, 0, 1, lc};

Circle(5) = {3, 1, 6};
Circle(6) = {6, 1, 5};
Circle(7) = {5, 1, 7};
Circle(8) = {7, 1, 3};

Circle(9) = {2, 1, 7};
Circle(10) = {7, 1, 4};
Circle(11) = {4, 1, 6};
Circle(12) = {6, 1, 2};

Curve Loop(13) = {2, 8, -10};
Surface(14) = {13};

Curve Loop(15) = {10, 3, 7};
Surface(16) = {15};

Curve Loop(17) = {-8, -9, 1};
Surface(18) = {17};

Curve Loop(19) = {-11, -2, 5};
Surface(20) = {19};

Curve Loop(21) = {-5, -12, -1};
Surface(22) = {21};

Curve Loop(23) = {-3, 11, 6};
Surface(24) = {23};

Curve Loop(25) = {-7, 4, 9};
Surface(26) = {25};

Curve Loop(27) = {-4, 12, -6};
Surface(28) = {27};

Surface Loop(29) = {28, 26, 16, 14, 20, 24, 22, 18};
Volume(30) = {29};

Physical Volume("Sphere_A_minus_B") = {30};`;

export const BLOCK_CYL_HOLE_GEO = `// 3D rectangular block with a cylindrical through-hole.
// Built-in Gmsh kernel version.
//
// Rectangle with a circular hole extruded in Z — full 3D volume mesh (tets inside).

Mesh.Algorithm = 6;
Mesh.Algorithm3D = 1;
Mesh.MeshSizeFromCurvature = 32;

lc = 0.08;

// -------------------------
// Block dimensions
// -------------------------

Lx = 4.0;
Ly = 2.0;
Depth = 1.0;

// -------------------------
// Cylindrical hole
// -------------------------

r = 0.45;
cx = 0.0;
cy = 0.0;

// -------------------------
// Front rectangle at z = 0
// -------------------------

Point(1) = {-Lx/2, -Ly/2, 0, lc};
Point(2) = { Lx/2, -Ly/2, 0, lc};
Point(3) = { Lx/2,  Ly/2, 0, lc};
Point(4) = {-Lx/2,  Ly/2, 0, lc};

Line(1) = {1, 2};
Line(2) = {2, 3};
Line(3) = {3, 4};
Line(4) = {4, 1};

Curve Loop(10) = {1, 2, 3, 4};

// -------------------------
// Circular hole on front face
// -------------------------

Point(5) = {cx,     cy,     0, lc};
Point(6) = {cx + r, cy,     0, lc};
Point(7) = {cx,     cy + r, 0, lc};
Point(8) = {cx - r, cy,     0, lc};
Point(9) = {cx,     cy - r, 0, lc};

Circle(5) = {6, 5, 7};
Circle(6) = {7, 5, 8};
Circle(7) = {8, 5, 9};
Circle(8) = {9, 5, 6};

Curve Loop(20) = {-8, -7, -6, -5};

// -------------------------
// Rectangle surface with circular hole
// -------------------------

Plane Surface(30) = {10, 20};

// -------------------------
// Extrude into 3D block
// -------------------------

out[] = Extrude {0, 0, Depth} {
  Surface{30};
};

Physical Volume("Block_with_cylindrical_hole") = {out[1]};

Physical Surface("Front_face") = {30};
Physical Surface("Back_face") = {out[0]};
Physical Surface("Generated_surfaces") = {out[2], out[3], out[4], out[5], out[6], out[7], out[8], out[9]};

Mesh.CharacteristicLengthMin = lc;
Mesh.CharacteristicLengthMax = lc;`;

export const BLOCK_CYL_HOLE_FEM_GEO = `// Block with cylindrical hole — browser FEM demo (linear elasticity).
// Fixed on front face (z=0); downward force on back face (z=Depth).
// Coarse outer mesh + fine hole (point lc + transfinite circle — no Field[]).
// Edit lcOuter / lcHole then use Generate mesh (not Run FEM) to rebuild.

Mesh.Algorithm = 6;
Mesh.Algorithm3D = 1;

lcOuter = 0.28;
lcHole = 0.035;

Lx = 4.0;
Ly = 2.0;
Depth = 1.0;
r = 0.45;
cx = 0.0;
cy = 0.0;

Point(1) = {-Lx/2, -Ly/2, 0, lcOuter};
Point(2) = { Lx/2, -Ly/2, 0, lcOuter};
Point(3) = { Lx/2,  Ly/2, 0, lcOuter};
Point(4) = {-Lx/2,  Ly/2, 0, lcOuter};

Line(1) = {1, 2};
Line(2) = {2, 3};
Line(3) = {3, 4};
Line(4) = {4, 1};
Curve Loop(10) = {1, 2, 3, 4};

Point(5) = {cx,     cy,     0, lcHole};
Point(6) = {cx + r, cy,     0, lcHole};
Point(7) = {cx,     cy + r, 0, lcHole};
Point(8) = {cx - r, cy,     0, lcHole};
Point(9) = {cx,     cy - r, 0, lcHole};

Circle(5) = {6, 5, 7};
Circle(6) = {7, 5, 8};
Circle(7) = {8, 5, 9};
Circle(8) = {9, 5, 6};

Transfinite Curve {5, 6, 7, 8} = 18;

Curve Loop(20) = {-8, -7, -6, -5};
Plane Surface(30) = {10, 20};

Mesh.MeshSizeFromPoints = 1;
Mesh.MeshSizeFromCurvature = 0;
Mesh.MeshSizeExtendFromBoundary = 1;
Mesh.MeshSizeMin = lcHole;
Mesh.MeshSizeMax = lcOuter;

out[] = Extrude {0, 0, Depth} { Surface{30}; };

Physical Volume("Block_with_cylindrical_hole") = {out[1]};
Physical Surface("Front_face") = {30};
Physical Surface("Back_face") = {out[0]};`;

export const REGIONAL_MESH_2D_GEO = `// Regional mesh rules — four adjacent panels on one plate (built-in kernel).
//
// Each Physical Surface uses different sizing / meshing rules:
//   SW  Coarse_triangles     — large lc on corners only (triangles, Frontal-Delaunay)
//   SE  Fine_corner_control  — small lc on SE corner points
//   NW  Structured_quads     — medium lc + Recombine Surface → quad mesh
//   NE  Box_field_panel      — Box background field (fine inside, coarse outside)
//
// Gmsh combines point sizes, fields, and per-surface Recombine via min() of constraints.
// Toggle wireframe in the viewer to compare element sizes and types.

Mesh.Algorithm = 6;
Mesh.CharacteristicLengthFromPoints = 1;
Mesh.RecombineAll = 0;

lc_far = 0.22;
lc_mid = 0.11;
lc_near = 0.045;

// 3×3 point grid on [0, 2] × [0, 2] — lc varies by region
Point(1) = {0, 0, 0, lc_far};
Point(2) = {1, 0, 0, lc_mid};
Point(3) = {2, 0, 0, lc_near};
Point(4) = {0, 1, 0, lc_mid};
Point(5) = {1, 1, 0, lc_mid};
Point(6) = {2, 1, 0, lc_near};
Point(7) = {0, 2, 0, lc_mid};
Point(8) = {1, 2, 0, lc_mid};
Point(9) = {2, 2, 0, lc_near};

Line(1) = {1, 2};
Line(2) = {2, 5};
Line(3) = {5, 4};
Line(4) = {4, 1};
Curve Loop(10) = {1, 2, 3, 4};
Plane Surface(11) = {10};

Line(5) = {2, 3};
Line(6) = {3, 6};
Line(7) = {6, 5};
Line(8) = {5, 2};
Curve Loop(20) = {5, 6, 7, 8};
Plane Surface(21) = {20};

Line(9) = {4, 5};
Line(10) = {5, 8};
Line(11) = {8, 7};
Line(12) = {7, 4};
Curve Loop(30) = {9, 10, 11, 12};
Plane Surface(31) = {30};

Line(13) = {5, 6};
Line(14) = {6, 9};
Line(15) = {9, 8};
Line(16) = {8, 5};
Curve Loop(40) = {13, 14, 15, 16};
Plane Surface(41) = {40};

Physical Surface("Coarse_triangles") = {11};
Physical Surface("Fine_corner_control") = {21};
Physical Surface("Structured_quads") = {31};
Physical Surface("Box_field_panel") = {41};

// NW panel: quad-dominant surface mesh (different rule from triangle panels)
Recombine Surface {31};

// NE panel: size field — fine in the quadrant, smooth transition at the boundary
Field[1] = Box;
Field[1].VIn = lc_near;
Field[1].VOut = lc_far;
Field[1].XMin = 1.0;
Field[1].XMax = 2.0;
Field[1].YMin = 1.0;
Field[1].YMax = 2.0;
Field[1].Thickness = 0.35;
Background Field = 1;`;

export const DEFAULT_FEM_BC = {
  fixed: { axis: "z", value: 0, tol: 0.04 },
  load: { axis: "z", value: 1.0, tol: 0.04, direction: [0, 0, -1], magnitude: 1500 },
  E: 2e9,
  nu: 0.3,
};

export const GEO_PRESETS = {
  sphereBoolean3d: {
    label: "Sphere A minus B (-0.5 shift)",
    dim: 3,
    optionPreset: "edgeTessellation3d",
    geo: SPHERE_OVERLAP_GEO,
  },
  blockCylHole3d: {
    label: "Block with cylindrical hole",
    dim: 3,
    optionPreset: "volumeInterior3d",
    geo: BLOCK_CYL_HOLE_GEO,
  },
  blockCylHoleFem3d: {
    label: "Block + hole — FEM force demo",
    dim: 3,
    optionPreset: "femCoarse3d",
    geo: BLOCK_CYL_HOLE_FEM_GEO,
    fem: { ...DEFAULT_FEM_BC },
    autoRunFem: true,
  },
  regionalMesh2d: {
    label: "Regional mesh rules (2D plate)",
    dim: 2,
    optionPreset: "regionalMesh2d",
    geo: REGIONAL_MESH_2D_GEO,
  },
  sphere3d: {
    label: "Single unit sphere",
    dim: 3,
    geo: `Mesh.Algorithm = 6;
lc = 0.18;

${UNIT_SPHERE_VOLUME}`,
  },
  line1d: {
    label: "1D line segment",
    dim: 1,
    geo: `Point(1) = {0, 0, 0, 0.1};
Point(2) = {1, 0, 0, 0.1};
Line(1) = {1, 2};`,
  },
  square2d: {
    label: "2D square (tutorial t1)",
    dim: 2,
    geo: `lc = 1e-2;
Point(1) = {0, 0, 0, lc};
Point(2) = {0.1, 0, 0, lc};
Point(3) = {0.1, 0.3, 0, lc};
Point(4) = {0, 0.3, 0, lc};
Line(1) = {1, 2};
Line(2) = {3, 2};
Line(3) = {3, 4};
Line(4) = {4, 1};
Curve Loop(1) = {4, 1, -2, 3};
Plane Surface(1) = {1};
Physical Curve(5) = {1, 2, 4};
Physical Surface("My surface") = {1};`,
  },
  box3d: {
    label: "3D box",
    dim: 3,
    geo: `lc = 0.1;
Point(1) = {0, 0, 0, lc};
Point(2) = {1, 0, 0, lc};
Point(3) = {1, 1, 0, lc};
Point(4) = {0, 1, 0, lc};
Point(5) = {0, 0, 1, lc};
Point(6) = {1, 0, 1, lc};
Point(7) = {1, 1, 1, lc};
Point(8) = {0, 1, 1, lc};
Line(1) = {1, 2}; Line(2) = {2, 3}; Line(3) = {3, 4}; Line(4) = {4, 1};
Line(5) = {5, 6}; Line(6) = {6, 7}; Line(7) = {7, 8}; Line(8) = {8, 5};
Line(9) = {1, 5}; Line(10) = {2, 6}; Line(11) = {3, 7}; Line(12) = {4, 8};
Curve Loop(1) = {1, 2, 3, 4};
Plane Surface(1) = {1};
Curve Loop(2) = {5, 6, 7, 8};
Plane Surface(2) = {2};
Curve Loop(3) = {1, 10, -5, -9};
Plane Surface(3) = {3};
Curve Loop(4) = {2, 11, -6, -10};
Plane Surface(4) = {4};
Curve Loop(5) = {3, 12, -7, -11};
Plane Surface(5) = {5};
Curve Loop(6) = {4, 9, -8, -12};
Plane Surface(6) = {6};
Surface Loop(1) = {1, 2, 3, 4, 5, 6};
Volume(1) = {1};`,
  },
  cylinder3d: {
    label: "3D extruded square",
    dim: 3,
    geo: `lc = 0.08;
Point(1) = {0, 0, 0, lc};
Point(2) = {0.8, 0, 0, lc};
Point(3) = {0.8, 0.8, 0, lc};
Point(4) = {0, 0.8, 0, lc};
Line(1) = {1, 2}; Line(2) = {2, 3}; Line(3) = {3, 4}; Line(4) = {4, 1};
Curve Loop(1) = {1, 2, 3, 4};
Plane Surface(1) = {1};
Extrude {0, 0, 0.6} { Surface{1}; Layers{8}; }`,
  },
  circle2d: {
    label: "2D circle",
    dim: 2,
    geo: `lc = 0.05;
Point(1) = {0, 0, 0, lc};
Point(2) = {0.5, 0, 0, lc};
Point(3) = {-0.5, 0, 0, lc};
Circle(1) = {2, 1, 3};
Curve Loop(1) = {1};
Plane Surface(1) = {1};`,
  },
};

export const OPTION_PRESETS = {
  edgeTessellation3d: {
    label: "Edge tessellation 3D",
    values: {
      "Mesh.Algorithm": 6,
      "Mesh.MeshSizeFromCurvature": 24,
      "Mesh.Algorithm3D": 1,
      "Mesh.Optimize": 1,
    },
  },
  volumeInterior3d: {
    label: "Volume interior fill (3D Delaunay)",
    values: {
      "Mesh.Algorithm": 6,
      "Mesh.Algorithm3D": 1,
      "Mesh.MeshSizeFromCurvature": 32,
      "Mesh.Optimize": 1,
      "Mesh.Recombine3DAll": 0,
      "Mesh.Recombine3DLevel": 0,
      "Mesh.Recombine3DConformity": 0,
    },
  },
  femCoarse3d: {
    label: "FEM demo mesh (coarse/fine regions)",
    values: {
      "Mesh.Algorithm": 6,
      "Mesh.Algorithm3D": 1,
      "Mesh.MeshSizeFromPoints": 1,
      "Mesh.MeshSizeFromCurvature": 0,
      "Mesh.MeshSizeExtendFromBoundary": 1,
      "Mesh.Optimize": 1,
      "Mesh.Recombine3DLevel": 0,
    },
  },
  regionalMesh2d: {
    label: "Regional sizing (2D fields + quads)",
    values: {
      "Mesh.Algorithm": 6,
      "Mesh.CharacteristicLengthFromPoints": 1,
      "Mesh.RecombineAll": 0,
      "Mesh.Optimize": 1,
    },
  },
  pyramidalFill3d: {
    label: "Pyramidal 3D fill (hybrid)",
    values: {
      "Mesh.Algorithm3D": 1,
      "Mesh.Recombine3DAll": 1,
      "Mesh.Recombine3DLevel": 2,
      "Mesh.Recombine3DConformity": 2,
      "Mesh.OptimizePyramids": 1,
    },
  },
  delaunay2d: {
    label: "Delaunay 2D",
    values: { "Mesh.Algorithm": 5, "Mesh.RecombineAll": 0 },
  },
  frontal2d: {
    label: "Frontal-Delaunay 2D",
    values: { "Mesh.Algorithm": 6, "Mesh.RecombineAll": 0 },
  },
  quads2d: {
    label: "Frontal quads 2D",
    values: { "Mesh.Algorithm": 8, "Mesh.RecombineAll": 1 },
  },
  delaunay3d: {
    label: "Delaunay 3D (tets only)",
    values: { "Mesh.Algorithm3D": 1, "Mesh.Recombine3DAll": 0 },
  },
  frontal3d: {
    label: "Frontal 3D",
    values: { "Mesh.Algorithm3D": 4 },
  },
  hxt3d: {
    label: "HXT 3D",
    values: { "Mesh.Algorithm3D": 10 },
  },
};

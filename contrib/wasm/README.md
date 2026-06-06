# Gmsh WebAssembly browser build

Browser build of Gmsh (meshing core + Netgen, HXT, MMG) compiled with Emscripten,
plus a Vite demo with a **`.geo` code editor** (CodeMirror autocomplete), all
`Mesh.*` options, and VTK.js mesh preview (shaded + wireframe).

The default geometry is **sphere A minus sphere B** (B shifted -0.5 on X). OpenCASCADE
`BooleanDifference` is not linked in WASM; the demo meshes sphere A and applies a
**volume boolean filter** driven by `// @wasm-mesh-boolean:` directives in the `.geo` editor.

## Quick start (Docker Compose + Vite)

Build the WASM module, export artifacts to the host, and start the Vite dev server:

```bash
docker compose build wasm
docker compose --profile setup run --rm wasm-export
docker compose up vite
```

Open http://localhost:5173/

Production-style static preview (Vite build + preview server):

```bash
docker compose build wasm
docker compose --profile setup run --rm wasm-export
docker compose --profile preview up vite-preview
```

Open http://localhost:4173/

## Local development (Vite on the host)

Requirements: Node.js 20+, and a built WASM bundle in `contrib/wasm/pkg/`.

### 1. Build WASM

Using Docker (recommended on Windows/macOS):

```bash
docker compose build wasm
docker compose --profile setup run --rm wasm-export
```

Manual build (requires [Emscripten SDK](https://emscripten.org/) 4.0.x and MMG cross-compiled for WASM):

```bash
python3 contrib/wasm/scripts/generate_mesh_options.py \
  src/common/DefaultOptions.h contrib/wasm/demo/mesh_options.json

emcmake cmake -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DMMG_LIB=/path/to/libmmg.a -DMMG_INC=/path/to/mmg/include \
  -S contrib/wasm -B build/wasm
ninja -C build/wasm gmsh_wasm

node contrib/wasm/test/smoke_test.mjs contrib/wasm/pkg/gmsh_wasm.js
```

### 2. Run the demo with Vite

```bash
cd contrib/wasm/demo
npm install
npm run dev
```

Open http://localhost:5173/

The `predev` script copies `../pkg/*` into `public/pkg/` automatically.

Other scripts:

| Command | Purpose |
|---------|---------|
| `npm run build` | Production bundle in `dist/` |
| `npm run preview` | Serve `dist/` on port 4173 |

## Native Gmsh Docker image (CLI smoke tests)

```bash
docker build --target native -t gmsh:native .
docker run --rm gmsh:native gmsh --version
```

See also [utils/docker/README.md](../../utils/docker/README.md).

## Browser build: supported vs not supported

| Feature | Browser (WASM) | Desktop Gmsh |
|---------|:--------------:|:--------------:|
| Built-in `.geo` kernel (points, lines, surfaces, extrusions) | Yes | Yes |
| 2D meshing (Delaunay, Frontal, BAMG, quad recombination) | Yes | Yes |
| 3D meshing (Delaunay, Frontal, Netgen, HXT) | Yes | Yes |
| MMG 3D adaptation interface (`Mesh.Algorithm3D = 7`) | Yes | Yes |
| All `Mesh.*` options in UI (202+ options) | Yes | Yes |
| `.geo` editor with autocomplete + Ctrl+Enter mesh | Yes | Yes (GUI / CLI) |
| WebGL mesh preview (shaded + wireframe) | Yes | Yes (FLTK/OpenGL) |
| OpenCASCADE / STEP / IGES / BRep | No (optional experimental build) | Yes |
| FLTK GUI | No | Yes |
| File open/save dialog (native filesystem) | No | Yes |
| MED / CGNS / HDF import-export | No | Yes |
| PETSc / GetDP solvers | No (desktop Gmsh) | Yes |
| Built-in Gmsh FEM (`src/solver`) | Linked when `ENABLE_SOLVER=ON` | Yes |
| **Browser FEM demo** (linear elasticity in JS) | Yes | — |
| ONELAB / external solver launch | No | Yes |
| Shell commands / Python / Octave fields | No | Yes |
| MPI / OpenMP parallelism | No | Yes |
| Plugins requiring disabled backends | Partial | Yes |
| `Mesh.*` display/export-only options affecting WebGL | UI only | Full effect |

### Notes

- **Memory:** the WASM module is linked with 512 MB initial heap and growth enabled; very large 3D meshes may hit browser limits.
- **OpenCASCADE presets** need a WASM rebuild with `-DENABLE_WASM_OCC=ON` (see below). The demo detects `SetFactory("OpenCASCADE")` and shows a clear error instead of failing mid-parse.
- Some `Mesh.*` options only affect file export or the desktop viewer (line width, labels, etc.); they appear in the UI but do not change the VTK.js preview.
- **Browser FEM:** preset **Block + hole — FEM force demo** meshes the block, runs a JavaScript linear-elasticity solve (fixed `z=0`, force on `z=Depth`), and colors VTK by displacement or von Mises stress with optional deformation animation. This is **not** GetDP/PETSc — those remain desktop-only.
- **External-field** and **system()** calls are stubbed out on WASM (`BUILD_WASM`).

## FEM in the browser demo

The demo implements **P1 tet linear elasticity** in JavaScript (`demo/fem/linear-elasticity.js`):

1. Choose preset **Block + hole — FEM force demo**
2. **Generate mesh** → switches to 3D view and auto-runs FEM
3. Adjust **force**, **deformation scale**, **result field**, and **animate deformation**

Gmsh’s native elasticity solver (`elasticitySolver` in `src/solver/`) is compiled into WASM when `ENABLE_SOLVER=ON` (CSR/direct backend, no PETSc). It is not yet exposed through the embind API — the demo uses the JS solver for interactive visualization.

**PETSc** and **GetDP** depend on native libraries that are not ported to Emscripten in this project.

## OpenCASCADE (experimental)

### Why `SetFactory("OpenCASCADE")` fails in the default browser build

The default WASM preset (`contrib/wasm/cmake/GmshWasmOptions.cmake`) sets **`ENABLE_OCC=OFF`**. Without OpenCASCADE linked in, Gmsh still parses `SetFactory("OpenCASCADE")`, but every OCC command (`Box`, `ThruSections`, `BooleanDifference`, …) hits stub code that reports:

> Gmsh requires OpenCASCADE to add box / add thrusection / …

Your rough-hole `.geo` needs the full OCC kernel: `Box`, lofted `ThruSections`, and `BooleanDifference` are not available in the built-in kernel.

### Rebuild WASM with OpenCASCADE (Docker)

This cross-compiles [OCCT 7.8.1](https://github.com/Open-Cascade-SAS/OCCT) for Emscripten, then links it into `gmsh_wasm`. Expect a **much larger** download (often 30–80 MB+), **longer compile** (OCCT alone can take 30–90 minutes), and **higher browser memory** use.

```bash
docker build --target wasm --build-arg ENABLE_WASM_OCC=1 -t gmsh-wasm:occ .
docker compose --profile setup run --rm wasm-export   # after pointing compose image to gmsh-wasm:occ
```

Or locally (Linux/macOS with emsdk):

```bash
bash contrib/wasm/scripts/build-occt-wasm.sh
export OCCT_WASM_ROOT=/opt/occt-wasm
emcmake cmake -G Ninja -DCMAKE_BUILD_TYPE=Release -DENABLE_WASM_OCC=ON \
  -S contrib/wasm -B build/wasm-occ
ninja -C build/wasm-occ gmsh_wasm
```

After loading the OCC-enabled bundle, the demo exposes `gmsh.hasOpenCascade() === true` and OCC `.geo` files can mesh in the browser.

### Workarounds without OCC in WASM

- Run the same `.geo` with **desktop Gmsh** (native Docker `gmsh:native` target includes OpenCASCADE).
- For **simple sphere booleans**, use `// @wasm-mesh-boolean: difference` (centroid filter on tets, not true CAD boolean).
- Rebuild the rough hole using the **built-in kernel** (extrude/revolve/Coherence) — possible in principle but tedious for `ThruSections` + noisy lofting.

## Project layout

```
contrib/wasm/
  bindings.cpp          Emscripten embind wrapper
  CMakeLists.txt        WASM CMake project
  cmake/GmshWasmOptions.cmake
  demo/                 Vite frontend
  pkg/                  Built gmsh_wasm.js + .wasm (generated)
  scripts/generate_mesh_options.py
  test/smoke_test.mjs
```

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `Failed to initialize` / missing WASM | Run `docker compose build wasm` and `wasm-export`, or build manually |
| Docker 500 / engine error | Restart Docker Desktop, then retry compose |
| Blank viewer after mesh | Check browser console; reduce mesh size or dimension |
| `OpenCASCADE is not available` | Default WASM has no OCC; rebuild with `ENABLE_WASM_OCC=1` or use desktop Gmsh |
| Vite port in use | Change port in `vite.config.js` or compose `ports` mapping |

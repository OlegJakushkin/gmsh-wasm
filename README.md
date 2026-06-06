# Gmsh WebAssembly browser build

Browser build of Gmsh (meshing core + Netgen, HXT, BAMG, and related modules) compiled with Emscripten,
plus a Vite demo that exposes all `Mesh.*` options and renders meshes with VTK.js.

![Gmsh WASM demo](contrib/wasm/demo/gmsh-wasm.gif) 

![Gmsh WASM FEM demo](contrib/wasm/demo/gmsh-wasm-fem.gif)
 

For the standard desktop/CLI Gmsh build, see [README.txt](README.txt).

## Quick start (Docker Compose + Vite)

Build the WASM module, export artifacts to the host, and start the Vite dev server:

```bash
docker compose --profile build build wasm
docker compose --profile setup run --rm wasm-export
docker compose up vite
```

Open http://localhost:5173/

Production-style static preview (Vite build + preview server):

```bash
docker compose --profile build build wasm
docker compose --profile setup run --rm wasm-export
docker compose --profile preview up vite-preview
```

Open http://localhost:4173/

## Local development (Vite on the host)

Requirements: Node.js 20+, and a built WASM bundle in `contrib/wasm/pkg/`.

### 1. Build WASM

Using Docker (recommended on Windows/macOS):

```bash
docker compose --profile build build wasm
docker compose --profile setup run --rm wasm-export
```

On Windows without Docker:

```powershell
powershell -ExecutionPolicy Bypass -File contrib/wasm/scripts/build-wasm.ps1
```

Manual build (requires [Emscripten SDK](https://emscripten.org/) 4.0.x):

```bash
python3 contrib/wasm/scripts/generate_mesh_options.py \
  src/common/DefaultOptions.h contrib/wasm/demo/mesh_options.json

emcmake cmake -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -S contrib/wasm -B contrib/wasm/build-wasm
cmake --build contrib/wasm/build-wasm --target gmsh_wasm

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
| `npm run wasm:build` | Build WASM via `contrib/wasm/scripts/build-wasm.ps1` (Windows) |
| `npm run wasm:docker` | Build WASM via Docker Compose |
| `npm run build` | Production bundle in `dist/` |
| `npm run preview` | Serve `dist/` on port 4173 |

## Native Gmsh Docker image (CLI smoke tests)

```bash
docker build --target native -t gmsh:native .
docker run --rm gmsh:native gmsh --version
```

See also [utils/docker/README.md](utils/docker/README.md).

## Browser build: supported vs not supported

| Feature | Browser (WASM) | Desktop Gmsh |
|---------|:--------------:|:--------------:|
| Built-in `.geo` kernel (points, lines, surfaces, extrusions) | Yes | Yes |
| 2D meshing (Delaunay, Frontal, BAMG, quad recombination) | Yes | Yes |
| 3D meshing (Delaunay, Frontal, Netgen, HXT) | Yes | Yes |
| All `Mesh.*` options in UI (202+ options) | Yes | Yes |
| WebGL mesh preview (shaded + wireframe) | Yes | Yes (FLTK/OpenGL) |
| OpenCASCADE / STEP / IGES / BRep | No | Yes |
| FLTK GUI | No | Yes |
| File open/save dialog (native filesystem) | No | Yes |
| MED / CGNS / HDF import-export | No | Yes |
| PETSc / GetDP / built-in FEM solvers | No | Yes |
| ONELAB / external solver launch | No | Yes |
| Shell commands / Python / Octave fields | No | Yes |
| MPI / OpenMP parallelism | No | Yes |
| MMG 3D adaptation (`Mesh.Algorithm3D = 7`) | No | Yes |
| Plugins requiring disabled backends | Partial | Yes |
| `Mesh.*` display/export-only options affecting WebGL | UI only | Full effect |

### Notes

- **Memory:** the WASM module is linked with 512 MB initial heap and growth enabled; very large 3D meshes may hit browser limits.
- **OpenCASCADE presets** are not included in geometry presets because OCC is disabled in the WASM build.
- Some `Mesh.*` options only affect file export or the desktop viewer (line width, labels, etc.); they appear in the UI but do not change the VTK.js preview.
- **External-field** and **system()** calls are stubbed out on WASM (`BUILD_WASM`).

## Project layout

```
contrib/wasm/
  bindings.cpp          Emscripten embind wrapper
  CMakeLists.txt        WASM CMake project
  cmake/GmshWasmOptions.cmake
  demo/                 Vite frontend
  pkg/                  Built gmsh_wasm.js + .wasm (generated)
  scripts/build-wasm.ps1
  scripts/generate_mesh_options.py
  test/smoke_test.mjs
```

More detail: [contrib/wasm/README.md](contrib/wasm/README.md).

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `Failed to initialize` / missing WASM | Run `docker compose --profile build build wasm` and `wasm-export`, or `npm run wasm:build` |
| Docker 500 / engine error | Restart Docker Desktop, then retry compose |
| Blank viewer after mesh | Check browser console; reduce mesh size or dimension |
| Vite port in use | Change port in `vite.config.js` or compose `ports` mapping |
| Locked build dir on Windows | Stop stale `ninja`/`emcc` processes and rerun `build-wasm.ps1 -Clean` |

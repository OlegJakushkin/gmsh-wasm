# Gmsh Docker images

Dockerfiles in this directory support official release builds, CI, and local development (including the WebAssembly browser demo).

---

## Official release images

Images for official Linux builds use a mature compiler and statically linked dependencies.

Pass `--build-arg REBUILD_GMSH=xxx` (any random string) to force rebuilding the Gmsh library layer without rebuilding the entire image.

### Gmsh 4.x — Debian 9 (Stretch, GLIBC 2.24)

```bash
docker build --platform linux/amd64 \
  -f Dockerfile.debian.stretch.64bit \
  -t onelab/debian.stretch.64bit \
  --build-arg REBUILD_GMSH=xxx .
```

### Gmsh 5.x — Debian 10 (Buster, GLIBC 2.28)

```bash
docker build --platform linux/amd64 \
  -f Dockerfile.debian.buster \
  -t onelab/debian.buster \
  --build-arg REBUILD_GMSH=xxx .
```

---

## CI images

Linux CI image based on a recent distribution with pre-compiled dependencies and tools for testing (Valgrind, mdbook, etc.).

```bash
docker build --platform linux/amd64 \
  -f Dockerfile.ci \
  -t onelab/ci \
  --build-arg REBUILD_GMSH=xxx .
```

---

## Publishing to Docker Hub

```bash
docker login
docker push onelab/debian.buster
docker push onelab/ci
```

---

## Running the release / CI images

Interactive shell inside a release image:

```bash
docker run --platform linux/amd64 -it onelab/debian.buster bash -i
docker run --platform linux/amd64 -it onelab/ci bash -i
```

---

## Local development and WASM demo

The **root** [Dockerfile](../../Dockerfile) (repository top level) is a multi-stage build for:

| Stage | Output |
|-------|--------|
| `native` | Gmsh CLI + smoke tests |
| `wasm` | Emscripten `gmsh_wasm` module |
| `demo` | Static nginx site (port 8080) |

For day-to-day browser development, use **Vite via Docker Compose** instead of the nginx demo stage. Full browser build docs, support matrix, and troubleshooting: [contrib/wasm/README.md](../../contrib/wasm/README.md).

### Vite dev server (recommended)

```bash
docker compose --profile build build wasm
docker compose --profile setup run --rm wasm-export
docker compose up vite --build
```

Open [http://localhost:5173/](http://localhost:5173/)

### Native CLI build + smoke tests

```bash
docker build --target native -t gmsh:native .
docker run --rm gmsh:native gmsh --version
```

### WebAssembly build + Node smoke test

```bash
docker build --target wasm -t gmsh:wasm .
```

### Static demo (nginx, port 8080)

```bash
docker build --target demo -t gmsh:demo .
docker run --rm -p 8080:8080 gmsh:demo
```

Open [http://localhost:8080/](http://localhost:8080/)

### Manual WASM build (host toolchain)

Requires [Emscripten SDK](https://emscripten.org/) and MMG cross-compiled for WASM:

```bash
python3 contrib/wasm/scripts/generate_mesh_options.py \
  src/common/DefaultOptions.h contrib/wasm/demo/mesh_options.json

emcmake cmake -G Ninja -S contrib/wasm -B build/wasm
ninja -C build/wasm gmsh_wasm

node contrib/wasm/test/smoke_test.mjs contrib/wasm/pkg/gmsh_wasm.js
```

---

## File reference

| File | Purpose |
|------|---------|
| [Dockerfile.debian.stretch.64bit](Dockerfile.debian.stretch.64bit) | Gmsh 4.x release builds |
| [Dockerfile.debian.buster](Dockerfile.debian.buster) | Gmsh 5.x release builds |
| [Dockerfile.ci](Dockerfile.ci) | CI / website tooling |
| [Dockerfile.ubuntu20.04](Dockerfile.ubuntu20.04) | Ubuntu 20.04 CI variant |
| [../../Dockerfile](../../Dockerfile) | Native + WASM + demo (local dev) |
| [../../docker-compose.yml](../../docker-compose.yml) | Vite dev server + WASM export |

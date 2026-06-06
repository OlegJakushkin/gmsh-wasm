#!/usr/bin/env bash
# Cross-compile OpenCASCADE (OCCT) static libraries for Emscripten.
# Output: ${OCCT_WASM_ROOT:-/opt/occt-wasm}
#
# Requires: emcmake, ninja, git. Run from an activated emsdk environment.
set -euo pipefail

OCCT_TAG="${OCCT_TAG:-V7_8_1}"
OCCT_WASM_ROOT="${OCCT_WASM_ROOT:-/opt/occt-wasm}"
OCCT_SRC="${OCCT_SRC:-/tmp/occt-src}"
OCCT_BUILD="${OCCT_BUILD:-/tmp/occt-build}"

if ! command -v emcmake >/dev/null 2>&1; then
  echo "emcmake not found — activate Emscripten SDK first." >&2
  exit 1
fi

if [[ ! -d "${OCCT_SRC}/.git" ]]; then
  echo "Cloning OCCT ${OCCT_TAG}..."
  rm -rf "${OCCT_SRC}"
  git clone --depth 1 --branch "${OCCT_TAG}" https://github.com/Open-Cascade-SAS/OCCT.git "${OCCT_SRC}"
fi

echo "Configuring OCCT for Emscripten → ${OCCT_WASM_ROOT}"
rm -rf "${OCCT_BUILD}"
emcmake cmake -G Ninja \
  -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_LIBRARY_TYPE=Static \
  -DBUILD_MODULE_Draw=OFF \
  -DBUILD_MODULE_Visualization=OFF \
  -DBUILD_DOC=OFF \
  -DBUILD_SAMPLES=OFF \
  -DUSE_FREETYPE=OFF \
  -DUSE_TBB=OFF \
  -DUSE_DRACO=OFF \
  -DUSE_RAPIDJSON=OFF \
  -DUSE_OPENVR=OFF \
  -DINSTALL_DIR="${OCCT_WASM_ROOT}" \
  -S "${OCCT_SRC}" -B "${OCCT_BUILD}"

echo "Building OCCT (this can take 30–90 minutes)..."
cmake --build "${OCCT_BUILD}" --parallel "$(nproc 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 4)"
cmake --install "${OCCT_BUILD}"

if [[ ! -f "${OCCT_WASM_ROOT}/include/opencascade/Standard_Version.hxx" ]]; then
  echo "OCCT install failed: headers missing under ${OCCT_WASM_ROOT}" >&2
  exit 1
fi

lib_count="$(find "${OCCT_WASM_ROOT}/lib" -maxdepth 1 -name 'libTK*.a' 2>/dev/null | wc -l | tr -d ' ')"
echo "OCCT WASM install OK: ${lib_count} static libraries in ${OCCT_WASM_ROOT}/lib"

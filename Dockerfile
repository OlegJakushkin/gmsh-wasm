# Multi-stage Dockerfile: native Gmsh build, WASM build, and web demo.

# ---------------------------------------------------------------------------
# Native build + smoke tests
# ---------------------------------------------------------------------------
FROM debian:trixie-slim AS native

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    cmake ninja-build g++ python3 git ca-certificates \
    libfltk1.3-dev libfreetype6-dev libgl1-mesa-dev libglu1-mesa-dev \
    libx11-dev libxft-dev libxi-dev libxmu-dev libxinerama-dev \
    libxcursor-dev libxfixes-dev zlib1g-dev \
    libocct-foundation-dev libocct-modeling-algorithms-dev \
    libocct-modeling-data-dev libocct-data-exchange-dev libocct-ocaf-dev \
    libhdf5-dev libcgns-dev libopenblas-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /src
COPY . /src

RUN cmake -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DENABLE_TESTS=0 \
    -S /src -B /build \
    && ninja -C /build gmsh

RUN gmsh --version \
    && gmsh /src/tutorials/t1.geo -2 -o /tmp/t1.msh \
    && test -s /tmp/t1.msh \
    && gmsh /src/tutorials/t3.geo -3 -o /tmp/t3.msh \
    && test -s /tmp/t3.msh

# ---------------------------------------------------------------------------
# WASM build (Emscripten + MMG + Gmsh WASM module)
# ---------------------------------------------------------------------------
FROM debian:trixie-slim AS wasm

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    cmake ninja-build python3 git ca-certificates nodejs \
    && rm -rf /var/lib/apt/lists/*

# Emscripten SDK 4.0.3
RUN git clone --depth 1 --branch 4.0.3 https://github.com/emscripten-core/emsdk.git /opt/emsdk \
    && /opt/emsdk/emsdk install 4.0.3 \
    && /opt/emsdk/emsdk activate 4.0.3

ENV PATH="/opt/emsdk:/opt/emsdk/upstream/emscripten:${PATH}"
ENV EMSDK=/opt/emsdk

# Cross-compile MMG for WASM (optional; disabled in GmshWasmOptions for now)
# RUN git clone --depth 1 --branch v5.8.0 https://github.com/MmgTools/mmg.git /tmp/mmg \
#     && emcmake cmake -G Ninja -DCMAKE_BUILD_TYPE=Release \
#        -DMMG_BUILD_MMG=ON -DMMG_BUILD_MMGS=ON -DMMG_BUILD_MMG3D=ON \
#        -DMMG_BUILD_TESTS=OFF -DMMG_BUILD_DOC=OFF \
#        -S /tmp/mmg -B /tmp/mmg/build \
#     && ninja -C /tmp/mmg/build \
#     && mkdir -p /opt/mmg-wasm/include /opt/mmg-wasm/lib \
#     && cp /tmp/mmg/build/lib/libmmg.a /opt/mmg-wasm/lib/ \
#     && cp -r /tmp/mmg/libmmg/include/* /opt/mmg-wasm/include/ \
#     && rm -rf /tmp/mmg

WORKDIR /src
COPY . /src

RUN python3 /src/contrib/wasm/scripts/generate_mesh_options.py \
        /src/src/common/DefaultOptions.h \
        /src/contrib/wasm/demo/mesh_options.json

ARG ENABLE_WASM_OCC=0
ENV OCCT_WASM_ROOT=/opt/occt-wasm

RUN if [ "$ENABLE_WASM_OCC" = "1" ]; then \
      bash /src/contrib/wasm/scripts/build-occt-wasm.sh; \
    fi

RUN OCC_CMAKE_FLAG=""; \
    if [ "$ENABLE_WASM_OCC" = "1" ]; then OCC_CMAKE_FLAG="-DENABLE_WASM_OCC=ON"; fi; \
    emcmake cmake -G Ninja -DCMAKE_BUILD_TYPE=Release \
    $OCC_CMAKE_FLAG \
    -S /src/contrib/wasm -B /build/wasm \
    && ninja -C /build/wasm gmsh_wasm

RUN node /src/contrib/wasm/test/smoke_test.mjs /src/contrib/wasm/pkg/gmsh_wasm.js

# ---------------------------------------------------------------------------
# Demo web server
# ---------------------------------------------------------------------------
FROM nginx:alpine AS demo

COPY contrib/wasm/demo/ /usr/share/nginx/html/
COPY --from=wasm /src/contrib/wasm/pkg/ /usr/share/nginx/html/pkg/

RUN printf 'types { application/wasm wasm; }\n' > /etc/nginx/conf.d/wasm-mime.conf \
    && sed -i 's/listen       80;/listen 8080;/' /etc/nginx/conf.d/default.conf \
    && sed -i 's/listen  \\[::\\]:80;/listen [::]:8080;/' /etc/nginx/conf.d/default.conf

EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]

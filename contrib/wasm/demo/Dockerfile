ARG WASM_IMAGE=gmsh-wasm:local
FROM ${WASM_IMAGE} AS wasm-artifacts

FROM node:22-bookworm-slim

WORKDIR /app

COPY contrib/wasm/demo/package.json ./
RUN npm install

COPY contrib/wasm/demo/ .
COPY --from=wasm-artifacts /src/contrib/wasm/pkg ./public/pkg

EXPOSE 5173

CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]

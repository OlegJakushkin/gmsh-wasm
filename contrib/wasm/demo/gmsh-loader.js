/**
 * Load the Emscripten ES module from public/pkg without Vite pre-bundling.
 *
 * We fetch the JS and import it from a blob URL so Vite does not intercept the
 * module graph. locateFile in app.js provides absolute /pkg/ paths for .wasm.
 */
const WASM_JS_URL = `${import.meta.env.BASE_URL}pkg/gmsh_wasm.js`;

export function wasmAssetUrl(fileName) {
  return `${import.meta.env.BASE_URL}pkg/${fileName}`;
}

export async function loadGmshModule() {
  const response = await fetch(WASM_JS_URL, { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(
      `WASM bundle missing at ${WASM_JS_URL} (HTTP ${response.status}). ` +
        "Build it with: npm run wasm:build (or docker compose --profile build build wasm && docker compose --profile setup run --rm wasm-export)",
    );
  }

  const source = await response.text();
  const blobUrl = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  const mod = await import(/* @vite-ignore */ blobUrl);
  return mod.default ?? mod;
}

import { VtkMeshViewer } from "./ui/vtk-mesh-viewer.js";
import { GeoEditor } from "./ui/geo-editor.js";
import { OptionsPanel } from "./ui/options-panel.js";
import { GEO_PRESETS, OPTION_PRESETS, DEFAULT_FEM_BC } from "./geometries.js";
import { solveLinearElasticity } from "./fem/linear-elasticity.js";
import { loadGmshModule, wasmAssetUrl } from "./gmsh-loader.js";
import { normalizeMeshData } from "./wasm-utils.js";
import { normalizeGeo, parseGeoMeshOptions, geoSourcesEqual, requiresOpenCascade, openCascadeWasmError } from "./geo-utils.js";
import { parseMeshBooleanDirective, applyMeshBooleanDifference } from "./mesh-boolean.js";
import {
  appendGmshLog,
  clearStats,
  formatUserError,
  resetGmshLog,
  showStatsError,
} from "./errors.js";

const statusEl = document.getElementById("status");
const statsEl = document.getElementById("stats");
const generateBtn = document.getElementById("generate");
const geoSelect = document.getElementById("geometry");
const dimSelect = document.getElementById("dimension");
const presetSelect = document.getElementById("option-preset");
const showShaded = document.getElementById("show-shaded");
const showWireframe = document.getElementById("show-wireframe");
const showNodes = document.getElementById("show-nodes");
const clipEnabled = document.getElementById("clip-enabled");
const clipPosition = document.getElementById("clip-position");
const clipPositionLabel = document.getElementById("clip-position-label");
const clipFlip = document.getElementById("clip-flip");
const clipFill = document.getElementById("clip-fill");
const clipReset = document.getElementById("clip-reset");
const clipAxisButtons = document.querySelectorAll(".clip-axis");
const volumeAlgorithm = document.getElementById("volume-algorithm");
const volumeOptimize = document.getElementById("volume-optimize");
const volumeOptimizeThreshold = document.getElementById("volume-optimize-threshold");
const volumeFillMode = document.getElementById("volume-fill-mode");
const volumeRecombine3dAll = document.getElementById("volume-recombine3d-all");
const volumeRecombine3dConformity = document.getElementById("volume-recombine3d-conformity");
const volumeOptimizePyramids = document.getElementById("volume-optimize-pyramids");
const femField = document.getElementById("fem-field");
const femWarpScale = document.getElementById("fem-warp-scale");
const femWarpLabel = document.getElementById("fem-warp-label");
const femForce = document.getElementById("fem-force");
const femForceLabel = document.getElementById("fem-force-label");
const femRun = document.getElementById("fem-run");
const femFrames = document.getElementById("fem-frames");
const femFrame = document.getElementById("fem-frame");
const femFrameLabel = document.getElementById("fem-frame-label");
const femFps = document.getElementById("fem-fps");
const femFpsLabel = document.getElementById("fem-fps-label");
const femAnimate = document.getElementById("fem-animate");
const femStats = document.getElementById("fem-stats");
const centerTabButtons = document.querySelectorAll(".center-tab");
const centerPanePanels = document.querySelectorAll(".center-pane-panel");

let activeClipAxis = "x";
let activeCenterPane = "code";

let gmsh = null;
let optionsPanel = null;
let geoEditor = null;
let viewer = null;
let lastMeshedGeo = "";
let geoDirty = false;
let lastMeshData = null;
let currentFemBc = { ...DEFAULT_FEM_BC };
let currentFemPreset = false;

clearStats(statsEl);

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.className = isError ? "error" : "";
}

function populateSelect(select, entries, getValue, getLabel) {
  select.innerHTML = "";
  Object.entries(entries).forEach(([key, value]) => {
    const opt = document.createElement("option");
    opt.value = key;
    opt.textContent = getLabel(key, value);
    select.appendChild(opt);
  });
}

function valuesEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function applyOptionEntry(name, value, optionsByName) {
  const opt = optionsByName.get(name);
  if (!opt || opt.readonly) return;

  if (opt.type === "color") {
    const colorName = opt.fullName.startsWith("Mesh.Color.")
      ? opt.fullName
      : opt.fullName.replace(/^Mesh\./, "Mesh.Color.");
    const color = typeof value === "object" && value !== null ? value : { r: 128, g: 128, b: 128, a: 255 };
    gmsh.setOptionColor(colorName, color.r, color.g, color.b, color.a ?? 255);
    return;
  }

  if (opt.type === "number") {
    const num = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(num)) {
      console.warn(`Skipping invalid numeric option ${name}:`, value);
      return;
    }
    gmsh.setOptionNumber(name, num);
    return;
  }

  if (opt.type === "string") {
    gmsh.setOptionString(name, String(value));
  }
}

function applyOptions(values) {
  if (!gmsh || !optionsPanel) return;
  gmsh.restoreMeshDefaults();

  const optionsByName = new Map(optionsPanel.options.map((opt) => [opt.fullName, opt]));
  const preset = OPTION_PRESETS[presetSelect.value];
  if (preset?.values) {
    Object.entries(preset.values).forEach(([name, value]) => {
      applyOptionEntry(name, value, optionsByName);
    });
  }

  for (const opt of optionsPanel.options) {
    if (opt.readonly) continue;
    const value = values[opt.fullName];
    if (valuesEqual(value, opt.default)) continue;
    applyOptionEntry(opt.fullName, value, optionsByName);
  }
}

function applyGeoMeshOptionsFromEditor(geoSource, optionsByName) {
  for (const [name, value] of parseGeoMeshOptions(geoSource)) {
    applyOptionEntry(name, value, optionsByName);
  }
}

function syncOptionsPanelFromGeo(geoSource) {
  if (!optionsPanel) return;
  for (const [name, value] of parseGeoMeshOptions(geoSource)) {
    optionsPanel.values.set(name, value);
  }
  optionsPanel.renderControls();
  syncVolumeFillFromOptions();
}

function markGeoDirty() {
  geoDirty = true;
  if (!generateBtn.disabled && activeCenterPane === "code") {
    setStatus("Geo modified — switch to 3D view or press Generate to remesh.");
  }
}

function setCenterPane(pane) {
  activeCenterPane = pane;
  centerTabButtons.forEach((btn) => {
    const isActive = btn.dataset.pane === pane;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-selected", isActive ? "true" : "false");
  });
  centerPanePanels.forEach((panel) => {
    panel.classList.toggle("is-active", panel.dataset.pane === pane);
  });
}

async function switchCenterPane(pane) {
  if (pane === activeCenterPane) return;
  if (pane === "viewer") {
    await generateMesh();
    return;
  }

  setCenterPane("code");
  geoEditor?.refreshLayout();
  geoEditor?.focus();
  if (!generateBtn.disabled) {
    setStatus(
      geoDirty
        ? "Editing model.geo — switch to 3D view to mesh and preview."
        : "Ready. Edit model.geo and switch to 3D view to preview.",
    );
  }
}

function updateStats(meshData, elapsedMs, extra = "") {
  const elemCount = meshData.elementTags.reduce((sum, tags) => sum + tags.length, 0);
  const volumeCount = meshData.elementTypes.reduce((sum, type, idx) => {
    return sum + (type === 4 || type === 5 ? (meshData.elementTags[idx]?.length || 0) : 0);
  }, 0);
  statsEl.innerHTML = `
    <div><strong>Nodes:</strong> ${meshData.nodeTags.length}</div>
    <div><strong>Elements:</strong> ${elemCount}</div>
    <div><strong>Volume elements:</strong> ${volumeCount}</div>
    <div><strong>Element groups:</strong> ${meshData.elementTypes.length}</div>
    <div><strong>Time:</strong> ${elapsedMs.toFixed(0)} ms</div>
    ${extra ? `<div>${extra}</div>` : ""}
  `;
}

function updateDisplay() {
  if (!viewer) return;
  viewer.setDisplay({
    shaded: showShaded.checked,
    wireframe: showWireframe.checked,
    nodes: showNodes.checked,
  });
}

function updateClipPositionLabel() {
  clipPositionLabel.textContent = `${clipPosition.value}%`;
}

function syncClipUIFromViewer() {
  if (!viewer) return;
  const clip = viewer.getClip();
  clipEnabled.checked = clip.enabled;
  clipPosition.value = String(Math.round(clip.position * 100));
  clipFlip.checked = clip.flip;
  clipFill.value = clip.fill === "slice" ? "mesh" : clip.fill;
  activeClipAxis = clip.axis;
  clipAxisButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.axis === clip.axis);
  });
  updateClipPositionLabel();
}

function applyClipFromUI() {
  if (!viewer) return;
  viewer.setClip({
    enabled: clipEnabled.checked,
    axis: activeClipAxis,
    position: Number(clipPosition.value) / 100,
    flip: clipFlip.checked,
    fill: clipFill.value,
  });
}

function syncVolumeFillFromOptions() {
  if (!optionsPanel) return;
  const values = optionsPanel.getValues();
  volumeAlgorithm.value = String(values["Mesh.Algorithm3D"] ?? 1);
  volumeOptimize.checked = Number(values["Mesh.Optimize"] ?? 1) !== 0;
  volumeOptimizeThreshold.value = String(values["Mesh.OptimizeThreshold"] ?? 0.3);
  volumeFillMode.value = String(values["Mesh.Recombine3DLevel"] ?? 0);
  volumeRecombine3dAll.checked = Number(values["Mesh.Recombine3DAll"] ?? 0) !== 0;
  volumeRecombine3dConformity.value = String(values["Mesh.Recombine3DConformity"] ?? 0);
  volumeOptimizePyramids.checked = Number(values["Mesh.OptimizePyramids"] ?? 0) !== 0;
}

function applyVolumeFillToOptions() {
  if (!optionsPanel) return;
  optionsPanel.applyPreset({
    "Mesh.Algorithm3D": Number(volumeAlgorithm.value),
    "Mesh.Optimize": volumeOptimize.checked ? 1 : 0,
    "Mesh.OptimizeThreshold": Number(volumeOptimizeThreshold.value),
    "Mesh.Recombine3DLevel": Number(volumeFillMode.value),
    "Mesh.Recombine3DAll": volumeRecombine3dAll.checked ? 1 : 0,
    "Mesh.Recombine3DConformity": Number(volumeRecombine3dConformity.value),
    "Mesh.OptimizePyramids": volumeOptimizePyramids.checked ? 1 : 0,
  });
}

function loadPresetIntoEditor(presetKey) {
  const preset = GEO_PRESETS[presetKey];
  if (!preset || !geoEditor) return;
  geoEditor.setValue(preset.geo.trim(), { silent: true });
  dimSelect.value = String(preset.dim);
  currentFemBc = preset.fem ? { ...DEFAULT_FEM_BC, ...preset.fem } : { ...DEFAULT_FEM_BC };
  currentFemPreset = Boolean(preset.autoRunFem);
  if (currentFemBc.load?.magnitude) {
    femForce.value = String(Math.round(currentFemBc.load.magnitude));
    updateFemForceLabel();
  }
  if (preset.optionPreset && OPTION_PRESETS[preset.optionPreset]) {
    presetSelect.value = preset.optionPreset;
    if (optionsPanel) {
      optionsPanel.applyPreset(OPTION_PRESETS[preset.optionPreset].values);
      syncVolumeFillFromOptions();
    }
  }
  geoDirty = false;
  lastMeshedGeo = "";
}

function updateFemWarpLabel() {
  femWarpLabel.textContent = `${femWarpScale.value}% of size`;
}

function updateFemForceLabel() {
  femForceLabel.textContent = `${femForce.value} N`;
}

function syncFemFrameControls(state) {
  if (!state) return;
  const maxFrame = Math.max(0, state.frameCount - 1);
  femFrame.max = String(maxFrame);
  femFrame.value = String(state.frame);
  femFrame.disabled = state.playing;
  femFrames.disabled = state.playing;
  femFrameLabel.textContent = `${state.frame + 1} / ${state.frameCount} (${(state.loadFactor * 100).toFixed(0)}% load)`;
  if (viewer?.femResult && femStats.innerHTML.includes("Load factor")) {
    femStats.innerHTML = femStats.innerHTML.replace(
      /<div><strong>Load factor:<\/strong> [^<]+<\/div>/,
      `<div><strong>Load factor:</strong> ${state.loadFactor.toFixed(3)}</div>`,
    );
  }
}

function updateFemFpsLabel() {
  femFpsLabel.textContent = `${femFps.value} fps`;
}

function updateFemStats(result) {
  if (!result) {
    femStats.textContent = "Run FEM after generating a 3D volume mesh.";
    return;
  }
  femStats.innerHTML = `
    <div><strong>Tets:</strong> ${result.stats.tets}</div>
    <div><strong>Fixed / loaded nodes:</strong> ${result.stats.fixedNodes} / ${result.stats.loadNodes}</div>
    <div><strong>Max |u|:</strong> ${result.stats.maxDisp.toExponential(3)}</div>
    <div><strong>Max von Mises:</strong> ${result.stats.maxStress.toExponential(3)}</div>
    <div><strong>Load factor:</strong> ${(viewer?.getFemAnimationState?.().loadFactor ?? 1).toFixed(3)}</div>
  `;
}

function runFemOnCurrentMesh() {
  if (!viewer || !lastMeshData) {
    setStatus("Generate a 3D mesh before running FEM.", true);
    return;
  }
  femRun.disabled = true;
  setStatus("Running browser FEM (linear elasticity)...");
  try {
    const bc = {
      ...currentFemBc,
      load: {
        ...currentFemBc.load,
        magnitude: Number(femForce.value),
      },
    };
    const t0 = performance.now();
    const result = solveLinearElasticity(lastMeshData, bc);
    const elapsed = performance.now() - t0;
    viewer.setFemOptions({
      warpScale: Number(femWarpScale.value),
      fieldName: femField.value,
    });
    viewer.setFemResult(result, femField.value);
    if (femAnimate.checked) {
      viewer.setFemAnimationOptions({ playing: true });
    } else {
      const lastFrame = Math.max(0, Number(femFrames.value) - 1);
      viewer.setFemAnimationOptions({ playing: false, frame: lastFrame });
    }
    syncFemFrameControls(viewer.getFemAnimationState());
    updateFemStats(result);
    setStatus(`FEM finished in ${elapsed.toFixed(0)} ms — showing ${femField.value}.`);
  } catch (error) {
    const message = formatUserError(error, "FEM");
    showStatsError(statsEl, message);
    setStatus(message.split("\n")[0], true);
  } finally {
    femRun.disabled = false;
  }
}

function applyFemDisplayOptions() {
  if (!viewer) return;
  viewer.setFemOptions({
    warpScale: Number(femWarpScale.value),
    fieldName: femField.value,
  });
  if (!femAnimate.checked && viewer.femResult) {
    femFrame.value = String(Math.max(0, Number(femFrames.value) - 1));
  }
  viewer.setFemAnimationOptions({
    frameCount: Number(femFrames.value),
    fps: Number(femFps.value),
    playing: femAnimate.checked,
    frame: femAnimate.checked
      ? undefined
      : Number(femFrame.value || Math.max(0, Number(femFrames.value) - 1)),
  });
  syncFemFrameControls(viewer.getFemAnimationState());
}

function setCenterTabsEnabled(enabled) {
  centerTabButtons.forEach((btn) => {
    btn.disabled = !enabled;
  });
}

function waitForLayout() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

async function waitForViewerContainer(minHeight = 80, timeoutMs = 5000) {
  const container = document.getElementById("viewer");
  const start = performance.now();
  while (performance.now() - start < timeoutMs) {
    if (container.clientWidth > 0 && container.clientHeight >= minHeight) return true;
    await waitForLayout();
  }
  return container.clientHeight > 0;
}

function ensureViewer() {
  const container = document.getElementById("viewer");
  if (viewer && !viewer.hasValidSize()) {
    viewer.dispose();
    viewer = null;
  }
  if (!viewer) {
    viewer = new VtkMeshViewer(container);
    viewer.onFemFrameChange = syncFemFrameControls;
  }
  return viewer;
}

async function generateMesh() {
  if (!gmsh || !geoEditor) return;

  const dim = Number(dimSelect.value || GEO_PRESETS[geoSelect.value]?.dim || 3);
  const geoSource = geoEditor.getValue();
  const normalizedGeo = normalizeGeo(geoSource);

  if (requiresOpenCascade(geoSource) && !window.__gmshWasmHasOcc) {
    const message = openCascadeWasmError(geoSource);
    showStatsError(statsEl, message);
    setStatus("OpenCASCADE is not available in this WASM build.", true);
    return;
  }

  setCenterPane("viewer");
  await waitForLayout();

  setStatus(`Meshing (${dim}D) from editor...`);
  generateBtn.disabled = true;
  setCenterTabsEnabled(false);

  try {
    gmsh.restoreMeshDefaults();
    applyOptions(optionsPanel.getValues());

    gmsh.loadGeo(normalizedGeo);
    let err = gmsh.getLastError();
    if (err) throw new Error(err);

    const optionsByName = new Map(optionsPanel.options.map((opt) => [opt.fullName, opt]));
    applyGeoMeshOptionsFromEditor(geoSource, optionsByName);
    err = gmsh.getLastError();
    if (err) throw new Error(err);

    const t0 = performance.now();
    gmsh.generateMesh(dim);
    err = gmsh.getLastError();
    if (err) throw new Error(err);

    let meshData = normalizeMeshData(gmsh.getMesh());
    err = gmsh.getLastError();
    if (err) throw new Error(err);

    let booleanNote = "";
    const booleanSpec = parseMeshBooleanDirective(geoSource);
    if (booleanSpec?.mode === "difference") {
      const result = applyMeshBooleanDifference(meshData, booleanSpec);
      meshData = result.meshData;
      booleanNote = `<strong>Boolean:</strong> kept ${result.keptVolume} tets, removed ${result.removedVolume} inside tool sphere`;
      if (!result.keptVolume) {
        throw new Error("Boolean difference removed all volume elements. Check base/tool sphere directives.");
      }
    }

    if (!meshData.nodeTags.length) {
      throw new Error(
        `Meshing finished but returned no nodes for ${dim}D. Try a lower dimension or adjust the .geo file.`,
      );
    }

    const volumeCount = meshData.elementTypes.reduce((sum, type, idx) => {
      return sum + (type === 4 || type === 5 ? (meshData.elementTags[idx]?.length || 0) : 0);
    }, 0);
    if (dim === 3 && volumeCount === 0) {
      throw new Error(
        "3D mesh has no volume elements (tets/hexes). Set mesh dimension to 3 and use Mesh.Algorithm3D for interior fill.",
      );
    }

    const elapsed = performance.now() - t0;
    await waitForViewerContainer();
    ensureViewer();
    const useVolumeBoundary = booleanSpec?.mode === "difference";
    viewer.renderMesh(meshData, { preferVolumeBoundary: useVolumeBoundary });
    lastMeshData = meshData;
    updateDisplay();
    syncClipUIFromViewer();
    updateStats(meshData, elapsed, booleanNote);
    optionsPanel.refreshReadonly((name) => gmsh.getOptionNumber(name));
    syncOptionsPanelFromGeo(geoSource);
    lastMeshedGeo = normalizedGeo;
    geoDirty = false;
    setStatus(`Mesh generated (${dim}D) from editor.`);
    await waitForLayout();
    viewer.rerender();
    if (currentFemPreset || geoSelect.value === "blockCylHoleFem3d") {
      runFemOnCurrentMesh();
    } else {
      updateFemStats(null);
    }
  } catch (error) {
    const message = formatUserError(error, "Meshing");
    console.error(message);
    showStatsError(statsEl, message);
    setStatus(message.split("\n")[0], true);
  } finally {
    generateBtn.disabled = false;
    setCenterTabsEnabled(true);
  }
}

async function boot() {
  if (window.__gmshDemoBooted) return;
  window.__gmshDemoBooted = true;

  setStatus("Loading WebAssembly module...");
  populateSelect(geoSelect, GEO_PRESETS, (k) => k, (_, v) => v.label);
  populateSelect(presetSelect, OPTION_PRESETS, (k) => k, (_, v) => v.label);

  geoSelect.value = "sphereBoolean3d";
  presetSelect.value = "edgeTessellation3d";

  geoEditor = new GeoEditor(document.getElementById("geo-editor"), {
    onRun: () => generateMesh(),
    onChange: () => {
      if (!lastMeshedGeo || !geoSourcesEqual(geoEditor.getValue(), lastMeshedGeo)) {
        markGeoDirty();
      }
    },
  });
  loadPresetIntoEditor(geoSelect.value);

  resetGmshLog();
  const [createGmshModule, meshOptions] = await Promise.all([
    loadGmshModule(),
    fetch(`${import.meta.env.BASE_URL}mesh_options.json`).then((r) => {
      if (!r.ok) throw new Error(`Could not load mesh_options.json (HTTP ${r.status})`);
      return r.json();
    }),
  ]);

  geoEditor.setCompletions(meshOptions);

  gmsh = await createGmshModule({
    locateFile: (path) => wasmAssetUrl(path),
    print: (text) => appendGmshLog(text, "out"),
    printErr: (text) => appendGmshLog(text, "err"),
  });
  gmsh.initialize();
  gmsh.setOptionNumber("General.NumThreads", 1);
  window.__gmshWasmHasOcc = gmsh.hasOpenCascade?.() ?? false;
  window.__gmshWasmCapabilities = gmsh.getCapabilities?.() ?? {};
  let err = gmsh.getLastError();
  if (err) throw new Error(err);

  optionsPanel = new OptionsPanel(document.getElementById("options-panel"), meshOptions);
  const optPreset = OPTION_PRESETS[presetSelect.value];
  if (optPreset) optionsPanel.applyPreset(optPreset.values);
  syncVolumeFillFromOptions();

  geoSelect.addEventListener("change", () => {
    loadPresetIntoEditor(geoSelect.value);
  });
  presetSelect.addEventListener("change", () => {
    const preset = OPTION_PRESETS[presetSelect.value];
    if (preset) optionsPanel.applyPreset(preset.values);
    syncVolumeFillFromOptions();
  });
  [showShaded, showWireframe, showNodes].forEach((el) => {
    el.addEventListener("change", updateDisplay);
  });
  clipEnabled.addEventListener("change", applyClipFromUI);
  clipPosition.addEventListener("input", () => {
    updateClipPositionLabel();
    applyClipFromUI();
  });
  clipFlip.addEventListener("change", applyClipFromUI);
  clipFill.addEventListener("change", applyClipFromUI);
  clipReset.addEventListener("click", () => {
    if (viewer) viewer.resetClip();
    syncClipUIFromViewer();
  });
  clipAxisButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeClipAxis = btn.dataset.axis;
      clipAxisButtons.forEach((b) => b.classList.toggle("active", b === btn));
      applyClipFromUI();
    });
  });
  volumeAlgorithm.addEventListener("change", applyVolumeFillToOptions);
  volumeOptimize.addEventListener("change", applyVolumeFillToOptions);
  volumeOptimizeThreshold.addEventListener("change", applyVolumeFillToOptions);
  volumeFillMode.addEventListener("change", applyVolumeFillToOptions);
  volumeRecombine3dAll.addEventListener("change", applyVolumeFillToOptions);
  volumeRecombine3dConformity.addEventListener("change", applyVolumeFillToOptions);
  volumeOptimizePyramids.addEventListener("change", applyVolumeFillToOptions);
  generateBtn.addEventListener("click", generateMesh);
  femRun.addEventListener("click", runFemOnCurrentMesh);
  femField.addEventListener("change", applyFemDisplayOptions);
  femWarpScale.addEventListener("input", () => {
    updateFemWarpLabel();
    applyFemDisplayOptions();
  });
  femForce.addEventListener("input", updateFemForceLabel);
  femFrames.addEventListener("change", applyFemDisplayOptions);
  femFrame.addEventListener("input", () => {
    if (femAnimate.checked || !viewer?.femResult) return;
    viewer.setFemAnimationOptions({ frame: Number(femFrame.value) });
  });
  femFps.addEventListener("input", () => {
    updateFemFpsLabel();
    if (femAnimate.checked) applyFemDisplayOptions();
  });
  femAnimate.addEventListener("change", applyFemDisplayOptions);
  updateFemFpsLabel();
  syncFemFrameControls({ frame: 0, frameCount: Number(femFrames.value) || 24, playing: false });
  updateFemWarpLabel();
  updateFemForceLabel();
  updateFemStats(null);
  centerTabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      switchCenterPane(btn.dataset.pane).catch((error) => {
        const message = formatUserError(error, "Tab switch");
        console.error(message);
        setStatus(message.split("\n")[0], true);
      });
    });
  });

  setCenterPane("code");
  const caps = window.__gmshWasmCapabilities;
  const solverNote = caps.builtInSolver ? "built-in solver linked" : "browser FEM only";
  setStatus(`Ready. ${solverNote}. PETSc/GetDP: desktop Gmsh only.`);
}

boot().catch((error) => {
  const message = formatUserError(error, "Initialization");
  console.error(message);
  showStatsError(statsEl, message);
  setStatus(`Failed to initialize: ${message.split("\n")[0]}`, true);
});

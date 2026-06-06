import "@kitware/vtk.js/Rendering/Profiles/Geometry";
import vtkGenericRenderWindow from "@kitware/vtk.js/Rendering/Misc/GenericRenderWindow";
import vtkMapper from "@kitware/vtk.js/Rendering/Core/Mapper";
import vtkActor from "@kitware/vtk.js/Rendering/Core/Actor";
import vtkPlane from "@kitware/vtk.js/Common/DataModel/Plane";
import vtkClipClosedSurface from "@kitware/vtk.js/Filters/General/ClipClosedSurface";
import vtkPolyData from "@kitware/vtk.js/Common/DataModel/PolyData";
import vtkColorTransferFunction from "@kitware/vtk.js/Rendering/Core/ColorTransferFunction";
import { meshDataToSurfacePolyData, meshDataToVolumeSlicePolyData } from "./mesh-to-vtk.js";

const DEFAULT_CLIP = {
  enabled: false,
  axis: "x",
  position: 0.5,
  flip: false,
  fill: "mesh",
};

export class VtkMeshViewer {
  constructor(container) {
    this.container = container;
    this.showShaded = true;
    this.showWireframe = true;
    this.showNodes = false;
    this.meshData = null;
    this.sourcePolyData = null;
    this.bounds = null;
    this.clip = { ...DEFAULT_CLIP };
    this.femResult = null;
    this.femFieldName = "dispMag";
    this.femWarpScale = 35;
    this.femMaxDisp = 0;
    this.femBboxDiag = 1;
    this.femAnimFactor = 1;
    this.femFrameCount = 24;
    this.femAnimFrame = 0;
    this.femAnimFps = 10;
    this.femAnimPlaying = false;
    this.onFemFrameChange = null;
    this._animHandle = null;
    this.baseCoords = null;
    this.femPolyData = null;
    this.femScalarMax = 1;
    this._femFieldCached = "";

    this.scalarLut = vtkColorTransferFunction.newInstance();
    this.scalarLut.addRGBPoint(0, 0.12, 0.24, 0.55);
    this.scalarLut.addRGBPoint(0.5, 0.92, 0.58, 0.22);
    this.scalarLut.addRGBPoint(1, 0.85, 0.15, 0.12);

    this.genericRenderWindow = vtkGenericRenderWindow.newInstance({
      background: [0.07, 0.09, 0.13],
    });
    this.genericRenderWindow.setContainer(container);
    this.genericRenderWindow.resize();

    this.renderer = this.genericRenderWindow.getRenderer();
    this.renderWindow = this.genericRenderWindow.getRenderWindow();

    this.clipPlane = vtkPlane.newInstance();
    this.clipper = vtkClipClosedSurface.newInstance({ generateFaces: true });

    this.surfaceActor = vtkActor.newInstance();
    this.wireActor = vtkActor.newInstance();
    this.sliceActor = vtkActor.newInstance();
    this.sliceWireActor = vtkActor.newInstance();
    this.renderer.addActor(this.surfaceActor);
    this.renderer.addActor(this.wireActor);
    this.renderer.addActor(this.sliceActor);
    this.renderer.addActor(this.sliceWireActor);

    const surfaceProp = this.surfaceActor.getProperty();
    surfaceProp.setColor(0.31, 0.47, 0.65);
    surfaceProp.setOpacity(0.92);
    surfaceProp.setAmbient(0.25);
    surfaceProp.setDiffuse(0.75);
    surfaceProp.setSpecular(0.35);
    surfaceProp.setSpecularPower(20);
    surfaceProp.setRepresentation(2);

    const wireProp = this.wireActor.getProperty();
    wireProp.setColor(0.86, 0.89, 0.95);
    wireProp.setLineWidth(1);
    wireProp.setRepresentation(1);
    wireProp.setAmbient(1);
    wireProp.setDiffuse(0);
    wireProp.setSpecular(0);

    const sliceProp = this.sliceActor.getProperty();
    sliceProp.setColor(0.92, 0.58, 0.22);
    sliceProp.setOpacity(0.98);
    sliceProp.setAmbient(0.4);
    sliceProp.setDiffuse(0.6);
    sliceProp.setRepresentation(2);
    this.sliceActor.setVisibility(0);

    const sliceWireProp = this.sliceWireActor.getProperty();
    sliceWireProp.setColor(0.12, 0.1, 0.08);
    sliceWireProp.setLineWidth(1.25);
    sliceWireProp.setRepresentation(1);
    sliceWireProp.setAmbient(1);
    sliceWireProp.setDiffuse(0);
    this.sliceWireActor.setVisibility(0);

    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(container);
    this._hadValidSize = false;
  }

  hasValidSize() {
    return this._hadValidSize;
  }

  rerender() {
    this.resize();
    this.renderWindow.render();
  }

  resize() {
    if (!this.container) return;
    const { clientWidth, clientHeight } = this.container;
    if (clientWidth > 0 && clientHeight > 0) {
      this._hadValidSize = true;
      this.genericRenderWindow.resize();
    }
  }

  getClip() {
    return { ...this.clip };
  }

  setClip(partial) {
    if (partial.fill === "slice") partial.fill = "mesh";
    this.clip = { ...this.clip, ...partial };
    this.applyClip();
  }

  resetClip() {
    this.clip = { ...DEFAULT_CLIP };
    this.applyClip();
  }

  computeClipPlane() {
    const b = this.bounds || [-1, 1, -1, 1, -1, 1];
    const axisIndex = { x: 0, y: 1, z: 2 }[this.clip.axis] ?? 0;
    const min = b[axisIndex * 2];
    const max = b[axisIndex * 2 + 1];
    const t = Math.min(1, Math.max(0, this.clip.position));
    const origin = [0, 0, 0];
    origin[axisIndex] = min + t * (max - min);
    const normal = [0, 0, 0];
    normal[axisIndex] = this.clip.flip ? -1 : 1;
    this.clipPlane.setOrigin(origin[0], origin[1], origin[2]);
    this.clipPlane.setNormal(normal[0], normal[1], normal[2]);
    return { origin, normal };
  }

  applyMapperScalars(scalarMax) {
    const max = scalarMax > 0 ? scalarMax : 1;
    this.scalarLut.setMappingRange(0, max);
    for (const actor of [this.surfaceActor, this.wireActor]) {
      const mapper = actor.getMapper();
      if (!mapper) continue;
      mapper.setLookupTable(this.scalarLut);
      mapper.setScalarVisibility(true);
      mapper.setUseLookupTableScalarRange(false);
      mapper.setScalarRange(0, max);
      mapper.setColorByArrayName(this.femFieldName);
    }
  }

  attachPolyDataToActors(polyData) {
    let surfaceMapper = this.surfaceActor.getMapper();
    if (!surfaceMapper) {
      surfaceMapper = vtkMapper.newInstance();
      this.surfaceActor.setMapper(surfaceMapper);
    }
    surfaceMapper.setInputData(polyData);
    surfaceMapper.removeAllClippingPlanes();

    let wireMapper = this.wireActor.getMapper();
    if (!wireMapper) {
      wireMapper = vtkMapper.newInstance();
      this.wireActor.setMapper(wireMapper);
    }
    wireMapper.setInputData(polyData);
    wireMapper.removeAllClippingPlanes();

    const scalars = polyData.getPointData().getScalars();
    if (scalars) {
      const range = scalars.getRange();
      const min = range[0];
      const max = range[1] > min ? range[1] : min + 1;
      this.scalarLut.setMappingRange(min, max);
      for (const mapper of [surfaceMapper, wireMapper]) {
        mapper.setLookupTable(this.scalarLut);
        mapper.setScalarVisibility(true);
        mapper.setUseLookupTableScalarRange(false);
        mapper.setScalarRange(min, max);
        mapper.setColorByArrayName(scalars.getName());
      }
    } else {
      surfaceMapper.setScalarVisibility(false);
      wireMapper.setScalarVisibility(false);
    }
  }

  invalidateFemPolyCache() {
    this.femPolyData = null;
    this._femFieldCached = "";
  }

  computeBBoxDiagonal(coords) {
    let xmin = Infinity;
    let ymin = Infinity;
    let zmin = Infinity;
    let xmax = -Infinity;
    let ymax = -Infinity;
    let zmax = -Infinity;
    for (let i = 0; i < coords.length; i += 3) {
      const x = coords[i];
      const y = coords[i + 1];
      const z = coords[i + 2];
      if (x < xmin) xmin = x;
      if (y < ymin) ymin = y;
      if (z < zmin) zmin = z;
      if (x > xmax) xmax = x;
      if (y > ymax) ymax = y;
      if (z > zmax) zmax = z;
    }
    return Math.hypot(xmax - xmin, ymax - ymin, zmax - zmin) || 1;
  }

  /** Map slider + load factor to a warp scale (mesh units, not physical m). */
  computeFemWarpMultiplier(loadFactor) {
    if (!this.femMaxDisp || this.femMaxDisp <= 0 || !loadFactor) return 0;
    const sizeFraction = this.femWarpScale / 100;
    return (loadFactor * sizeFraction * this.femBboxDiag) / this.femMaxDisp;
  }

  computeFemFieldValues(loadFactor) {
    const raw =
      this.femFieldName === "vonMises" ? this.femResult.vonMises : this.femResult.dispMag;
    const values = new Float64Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) values[i] = raw[i] * loadFactor;
    return values;
  }

  computeFemWarpedCoords(loadFactor) {
    const n = this.meshData.nodeTags.length;
    const warped = new Float32Array(this.baseCoords.length);
    const scale = this.computeFemWarpMultiplier(loadFactor);
    for (let i = 0; i < n; i += 1) {
      const [ux, uy, uz] = this.femResult.displacement[i];
      warped[3 * i] = this.baseCoords[3 * i] + scale * ux;
      warped[3 * i + 1] = this.baseCoords[3 * i + 1] + scale * uy;
      warped[3 * i + 2] = this.baseCoords[3 * i + 2] + scale * uz;
    }
    return warped;
  }

  updateFemPolyInPlace(warped, values) {
    const poly = this.femPolyData;
    const points = poly.getPoints();
    points.getData().set(warped);
    points.modified();

    const scalars = poly.getPointData().getScalars();
    const scalarData = scalars.getData();
    if (scalarData.length === values.length) {
      scalarData.set(Float32Array.from(values));
    } else {
      for (let i = 0; i < values.length; i += 1) scalarData[i] = values[i];
    }
    scalars.modified();
    poly.modified();
    this.applyMapperScalars(this.femScalarMax);
  }

  buildFemPolyData(warped, values) {
    return meshDataToSurfacePolyData(
      { ...this.meshData, coords: warped },
      {
        pointScalars: { name: this.femFieldName, values },
        preferVolumeBoundary: false,
      },
    );
  }

  setSlicePolyData(slicePoly) {
    const hasSlice = slicePoly && slicePoly.getNumberOfPoints() > 0;
    const data = hasSlice ? slicePoly : vtkPolyData.newInstance();

    let sliceMapper = this.sliceActor.getMapper();
    if (!sliceMapper) {
      sliceMapper = vtkMapper.newInstance();
      this.sliceActor.setMapper(sliceMapper);
    }
    sliceMapper.setInputData(data);

    let sliceWireMapper = this.sliceWireActor.getMapper();
    if (!sliceWireMapper) {
      sliceWireMapper = vtkMapper.newInstance();
      this.sliceWireActor.setMapper(sliceWireMapper);
    }
    sliceWireMapper.setInputData(data);

    this.sliceActor.setVisibility(hasSlice ? 1 : 0);
    this.sliceWireActor.setVisibility(hasSlice ? 1 : 0);
  }

  applyClip() {
    if (!this.sourcePolyData) return;

    const { enabled, fill } = this.clip;
    if (!enabled) {
      this.attachPolyDataToActors(this.sourcePolyData);
      this.setSlicePolyData(null);
      this.surfaceActor.setVisibility(this.showShaded ? 1 : 0);
      this.wireActor.setVisibility(this.showWireframe ? 1 : 0);
      this.renderWindow.render();
      return;
    }

    const { origin, normal } = this.computeClipPlane();

    if (fill === "cap") {
      this.clipper.setInputData(this.sourcePolyData);
      this.clipper.setClippingPlanes([this.clipPlane]);
      this.clipper.modified();
      this.clipper.update();
      const capped = this.clipper.getOutputData();
      this.attachPolyDataToActors(capped);
      this.setSlicePolyData(null);
    } else {
      this.attachPolyDataToActors(this.sourcePolyData);
      const surfaceMapper = this.surfaceActor.getMapper();
      const wireMapper = this.wireActor.getMapper();
      surfaceMapper.addClippingPlane(this.clipPlane);
      wireMapper.addClippingPlane(this.clipPlane);

      if (fill === "mesh" && this.meshData) {
        const slicePoly = meshDataToVolumeSlicePolyData(this.meshData, origin, normal);
        this.setSlicePolyData(slicePoly);
      } else {
        this.setSlicePolyData(null);
      }
    }

    this.surfaceActor.setVisibility(this.showShaded ? 1 : 0);
    this.wireActor.setVisibility(this.showWireframe ? 1 : 0);
    this.renderWindow.render();
  }

  setDisplay({ shaded, wireframe, nodes }) {
    this.showShaded = shaded;
    this.showWireframe = wireframe;
    this.showNodes = nodes;
    if (!this.surfaceActor.getMapper()) return;
    this.surfaceActor.setVisibility(shaded ? 1 : 0);
    this.wireActor.setVisibility(wireframe ? 1 : 0);
    this.renderWindow.render();
  }

  stopFemAnimation() {
    this.stopFemAnimationLoop();
    this.femAnimFrame = Math.max(0, this.femFrameCount - 1);
    this.femAnimFactor = 1;
    if (this.femResult) this.refreshFemView(false);
  }

  getFemLoadFactor() {
    if (!this.femResult || this.femFrameCount <= 1) return 1;
    return this.femAnimFrame / (this.femFrameCount - 1);
  }

  getFemAnimationState() {
    return {
      frame: this.femAnimFrame,
      frameCount: this.femFrameCount,
      playing: this.femAnimPlaying,
      loadFactor: this.getFemLoadFactor(),
    };
  }

  setFemAnimationOptions({ frameCount, fps, frame, playing } = {}) {
    if (frameCount !== undefined) {
      this.femFrameCount = Math.max(2, Math.min(120, Math.round(frameCount)));
      this.femAnimFrame = Math.min(this.femAnimFrame, this.femFrameCount - 1);
    }
    if (fps !== undefined) this.femAnimFps = Math.max(1, Math.min(30, Math.round(fps)));

    if (playing === true) {
      if (frame !== undefined) {
        this.femAnimFrame = Math.max(0, Math.min(this.femFrameCount - 1, Math.round(frame)));
      }
      this.startFemAnimationLoop();
      this.notifyFemFrameChange();
      return;
    }

    if (playing === false) this.stopFemAnimationLoop();

    if (frame !== undefined) {
      this.femAnimFrame = Math.max(0, Math.min(this.femFrameCount - 1, Math.round(frame)));
    }

    if (this.femResult) this.refreshFemView(false);
    this.notifyFemFrameChange();
  }

  notifyFemFrameChange() {
    this.onFemFrameChange?.(this.getFemAnimationState());
  }

  stopFemAnimationLoop() {
    if (this._animHandle) {
      cancelAnimationFrame(this._animHandle);
      this._animHandle = null;
    }
    this.femAnimPlaying = false;
  }

  setFemOptions({ warpScale, fieldName } = {}) {
    if (fieldName && fieldName !== this.femFieldName) this.invalidateFemPolyCache();
    if (warpScale !== undefined) this.femWarpScale = warpScale;
    if (fieldName) this.femFieldName = fieldName;
    if (this.femResult) this.refreshFemView(false);
  }

  setFemResult(femResult, fieldName = "dispMag") {
    this.stopFemAnimationLoop();
    this.femResult = femResult;
    this.femFieldName = fieldName;
    this.baseCoords = this.meshData ? Float32Array.from(this.meshData.coords) : null;
    this.invalidateFemPolyCache();
    this.femBboxDiag = this.baseCoords ? this.computeBBoxDiagonal(this.baseCoords) : 1;
    this.femMaxDisp = femResult.stats?.maxDisp ?? 0;
    const raw =
      fieldName === "vonMises" ? femResult.vonMises : femResult.dispMag;
    let maxVal = 0;
    for (let i = 0; i < raw.length; i += 1) if (raw[i] > maxVal) maxVal = raw[i];
    this.femScalarMax = maxVal > 0 ? maxVal : 1;
    this.femAnimFrame = Math.max(0, this.femFrameCount - 1);
    this.refreshFemView(true, true);
    this.notifyFemFrameChange();
  }

  clearFemResult() {
    this.stopFemAnimation();
    this.femResult = null;
    this.baseCoords = null;
    this.invalidateFemPolyCache();
  }

  startFemAnimationLoop() {
    if (!this.femResult) return;
    this.stopFemAnimationLoop();
    this.femAnimPlaying = true;
    this.femAnimFrame = 0;
    this.notifyFemFrameChange();
    let lastStep = performance.now();
    const tick = (now) => {
      if (!this.femAnimPlaying) return;
      const interval = 1000 / this.femAnimFps;
      if (now - lastStep >= interval) {
        this.femAnimFrame = (this.femAnimFrame + 1) % this.femFrameCount;
        lastStep = now;
        this.refreshFemView(false);
        this.notifyFemFrameChange();
      }
      this._animHandle = requestAnimationFrame(tick);
    };
    this.refreshFemView(false, true);
    this._animHandle = requestAnimationFrame(tick);
  }

  /** @deprecated use setFemAnimationOptions({ playing: true }) */
  startFemAnimation() {
    this.startFemAnimationLoop();
  }

  refreshFemView(resetCamera = true, forceRebuild = false) {
    if (!this.meshData || !this.femResult || !this.baseCoords) return;

    const loadFactor = this.getFemLoadFactor();
    const warped = this.computeFemWarpedCoords(loadFactor);
    const values = this.computeFemFieldValues(loadFactor);
    const needsRebuild =
      forceRebuild ||
      !this.femPolyData ||
      this._femFieldCached !== this.femFieldName;

    if (needsRebuild) {
      this.femPolyData = this.buildFemPolyData(warped, values);
      this._femFieldCached = this.femFieldName;
      this.sourcePolyData = this.femPolyData;
      this.bounds = this.femPolyData.getBounds();
      this.applyClip();
      this.applyMapperScalars(this.femScalarMax);
      if (resetCamera) {
        this.renderer.resetCamera();
        this.renderer.resetCameraClippingRange();
      }
      this.renderWindow.render();
      return;
    }

    this.updateFemPolyInPlace(warped, values);
    this.sourcePolyData = this.femPolyData;
    if (this.clip.enabled) {
      this.bounds = this.femPolyData.getBounds();
      this.applyClip();
    } else {
      this.surfaceActor.setVisibility(this.showShaded ? 1 : 0);
      this.wireActor.setVisibility(this.showWireframe ? 1 : 0);
      this.renderWindow.render();
    }
  }

  renderMesh(meshData, { preferVolumeBoundary = false } = {}) {
    this.clearFemResult();
    this.invalidateFemPolyCache();
    this.meshData = meshData;
    this.sourcePolyData = meshDataToSurfacePolyData(meshData, { preferVolumeBoundary });
    this.bounds = this.sourcePolyData.getBounds();

    this.applyClip();
    this.renderer.resetCamera();
    this.renderer.resetCameraClippingRange();
    this.renderWindow.render();
  }

  dispose() {
    this.stopFemAnimation();
    this._resizeObserver?.disconnect();
    this.genericRenderWindow?.delete();
  }
}

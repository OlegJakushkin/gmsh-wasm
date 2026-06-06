import "@kitware/vtk.js/Rendering/Profiles/Geometry";
import vtkGenericRenderWindow from "@kitware/vtk.js/Rendering/Misc/GenericRenderWindow";
import vtkMapper from "@kitware/vtk.js/Rendering/Core/Mapper";
import vtkActor from "@kitware/vtk.js/Rendering/Core/Actor";
import vtkPlane from "@kitware/vtk.js/Common/DataModel/Plane";
import vtkClipClosedSurface from "@kitware/vtk.js/Filters/General/ClipClosedSurface";
import vtkPolyData from "@kitware/vtk.js/Common/DataModel/PolyData";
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

  renderMesh(meshData, { preferVolumeBoundary = false } = {}) {
    this.meshData = meshData;
    this.sourcePolyData = meshDataToSurfacePolyData(meshData, { preferVolumeBoundary });
    this.bounds = this.sourcePolyData.getBounds();

    this.applyClip();
    this.renderer.resetCamera();
    this.renderer.resetCameraClippingRange();
    this.renderWindow.render();
  }

  dispose() {
    this._resizeObserver?.disconnect();
    this.genericRenderWindow?.delete();
  }
}

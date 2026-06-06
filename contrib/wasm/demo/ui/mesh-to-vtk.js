import vtkPoints from "@kitware/vtk.js/Common/Core/Points";
import vtkCellArray from "@kitware/vtk.js/Common/Core/CellArray";
import vtkPolyData from "@kitware/vtk.js/Common/DataModel/PolyData";
import vtkDataArray from "@kitware/vtk.js/Common/Core/DataArray";

const CORNER_NODES = {
  1: 2,
  2: 3,
  3: 4,
  4: 4,
  5: 8,
  6: 6,
  7: 5,
  8: 4,
  15: 4,
};

const VOLUME_SLICE_TYPES = new Set([4, 5, 6, 7]);

/** Gmsh corner-node ordering for volume element edge lists. */
const VOLUME_ELEMENT_EDGES = {
  4: [
    [0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3],
  ],
  5: [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ],
  6: [
    [0, 1], [1, 2], [2, 0],
    [3, 4], [4, 5], [5, 3],
    [0, 3], [1, 4], [2, 5],
  ],
  7: [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [0, 4], [1, 4], [2, 4], [3, 4],
  ],
};

function buildTagToIndex(nodeTags) {
  const tagToIndex = new Map();
  nodeTags.forEach((tag, index) => tagToIndex.set(Number(tag), index));
  return tagToIndex;
}

function elementNodeGroups(elementType, elementTags, flatNodeTags) {
  const nodesPerElem = CORNER_NODES[elementType];
  if (!nodesPerElem || !elementTags.length) return [];

  const groups = [];
  for (let elemIdx = 0; elemIdx < elementTags.length; elemIdx += 1) {
    const start = elemIdx * nodesPerElem;
    groups.push(flatNodeTags.slice(start, start + nodesPerElem));
  }
  return groups;
}

function faceKey(a, b, c) {
  const ids = [a, b, c].sort((x, y) => x - y);
  return `${ids[0]}_${ids[1]}_${ids[2]}`;
}

function addBoundaryFaces(faceCount, faceNodes, corners) {
  const key = faceKey(...corners);
  faceCount.set(key, (faceCount.get(key) || 0) + 1);
  faceNodes.set(key, corners);
}

function extractSurfaceFromVolume(tagToIndex, elementType, elementTags, flatNodeTags) {
  const faceCount = new Map();
  const faceNodes = new Map();
  const nodeGroups = elementNodeGroups(elementType, elementTags, flatNodeTags);

  for (const nodes of nodeGroups) {
    const ids = nodes.map((tag) => tagToIndex.get(Number(tag)));
    if (ids.some((id) => id === undefined)) continue;

    if (elementType === 4 && ids.length >= 4) {
      addBoundaryFaces(faceCount, faceNodes, [ids[0], ids[1], ids[2]]);
      addBoundaryFaces(faceCount, faceNodes, [ids[0], ids[1], ids[3]]);
      addBoundaryFaces(faceCount, faceNodes, [ids[0], ids[2], ids[3]]);
      addBoundaryFaces(faceCount, faceNodes, [ids[1], ids[2], ids[3]]);
    } else if (elementType === 5 && ids.length >= 8) {
      const quadFaces = [
        [ids[0], ids[1], ids[2], ids[3]],
        [ids[4], ids[5], ids[6], ids[7]],
        [ids[0], ids[1], ids[5], ids[4]],
        [ids[1], ids[2], ids[6], ids[5]],
        [ids[2], ids[3], ids[7], ids[6]],
        [ids[3], ids[0], ids[4], ids[7]],
      ];
      for (const quad of quadFaces) {
        addBoundaryFaces(faceCount, faceNodes, [quad[0], quad[1], quad[2]]);
        addBoundaryFaces(faceCount, faceNodes, [quad[0], quad[2], quad[3]]);
      }
    }
  }

  const surfaceFaces = [];
  for (const [key, count] of faceCount) {
    if (count === 1) surfaceFaces.push(faceNodes.get(key));
  }
  return surfaceFaces;
}

export function meshDataToSurfacePolyData(meshData, { preferVolumeBoundary = false, pointScalars = null } = {}) {
  const tagToIndex = buildTagToIndex(meshData.nodeTags);
  const points = vtkPoints.newInstance();
  points.setData(Float32Array.from(meshData.coords), 3);

  const polys = vtkCellArray.newInstance();
  const lines = vtkCellArray.newInstance();
  let surfaceCellCount = 0;

  if (!preferVolumeBoundary) {
    meshData.elementTypes.forEach((elementType, groupIdx) => {
      const elementTags = meshData.elementTags[groupIdx] || [];
      const flatNodeTags = meshData.elementNodeTags[groupIdx] || [];
      const nodeGroups = elementNodeGroups(elementType, elementTags, flatNodeTags);

      if (elementType === 2 || elementType === 3) {
        for (const nodes of nodeGroups) {
          const cornerCount = CORNER_NODES[elementType];
          const ids = [];
          for (let i = 0; i < cornerCount; i += 1) {
            const nodeIdx = tagToIndex.get(Number(nodes[i]));
            if (nodeIdx === undefined) {
              ids.length = 0;
              break;
            }
            ids.push(nodeIdx);
          }
          if (ids.length === cornerCount) {
            polys.insertNextCell(ids);
            surfaceCellCount += 1;
          }
        }
        return;
      }

      if (elementType === 1) {
        for (const nodes of nodeGroups) {
          const ids = [0, 1].map((i) => tagToIndex.get(Number(nodes[i])));
          if (ids.every((id) => id !== undefined)) {
            lines.insertNextCell(ids);
          }
        }
      }
    });
  }

  if (surfaceCellCount === 0 || preferVolumeBoundary) {
    meshData.elementTypes.forEach((elementType, groupIdx) => {
      if (elementType !== 4 && elementType !== 5 && elementType !== 6 && elementType !== 7) return;
      const elementTags = meshData.elementTags[groupIdx] || [];
      const flatNodeTags = meshData.elementNodeTags[groupIdx] || [];
      const faces = extractSurfaceFromVolume(tagToIndex, elementType, elementTags, flatNodeTags);
      for (const ids of faces) {
        polys.insertNextCell(ids);
        surfaceCellCount += 1;
      }
    });
  }

  const polyData = vtkPolyData.newInstance();
  polyData.setPoints(points);
  if (surfaceCellCount > 0) polyData.setPolys(polys);
  if (lines.getNumberOfCells() > 0) polyData.setLines(lines);
  if (pointScalars?.values && pointScalars.values.length === meshData.nodeTags.length) {
    const scalars = vtkDataArray.newInstance({
      name: pointScalars.name || "field",
      values: Float32Array.from(pointScalars.values),
    });
    polyData.getPointData().setScalars(scalars);
  }
  return polyData;
}

function pointKey(p, eps = 1e-6) {
  return `${Math.round(p[0] / eps)},${Math.round(p[1] / eps)},${Math.round(p[2] / eps)}`;
}

function planeDistance(origin, normal, point) {
  return (
    normal[0] * (point[0] - origin[0]) +
    normal[1] * (point[1] - origin[1]) +
    normal[2] * (point[2] - origin[2])
  );
}

function lerpPoint(a, b, t) {
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function planeBasis(normal) {
  const seed = Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = normalize3(cross3(seed, normal));
  const v = normalize3(cross3(normal, u));
  return { u, v };
}

function sortPolygonCCW(points, normal) {
  if (points.length < 3) return points;
  const { u, v } = planeBasis(normal);
  const cx = points.reduce((sum, p) => sum + p[0], 0) / points.length;
  const cy = points.reduce((sum, p) => sum + p[1], 0) / points.length;
  const cz = points.reduce((sum, p) => sum + p[2], 0) / points.length;
  return [...points].sort((a, b) => {
    const au = (a[0] - cx) * u[0] + (a[1] - cy) * u[1] + (a[2] - cz) * u[2];
    const av = (a[0] - cx) * v[0] + (a[1] - cy) * v[1] + (a[2] - cz) * v[2];
    const bu = (b[0] - cx) * u[0] + (b[1] - cy) * u[1] + (b[2] - cz) * u[2];
    const bv = (b[0] - cx) * v[0] + (b[1] - cy) * v[1] + (b[2] - cz) * v[2];
    return Math.atan2(av, au) - Math.atan2(bv, bu);
  });
}

function convexPolyhedronPlanePolygon(points, edges, origin, normal) {
  const dist = points.map((p) => planeDistance(origin, normal, p));
  const hasPos = dist.some((d) => d > 1e-9);
  const hasNeg = dist.some((d) => d < -1e-9);
  if (!hasPos || !hasNeg) return null;

  const hits = [];
  for (const [i, j] of edges) {
    const d0 = dist[i];
    const d1 = dist[j];
    if (d0 * d1 < 0) {
      const t = d0 / (d0 - d1);
      hits.push(lerpPoint(points[i], points[j], t));
    } else if (Math.abs(d0) < 1e-9) {
      hits.push(points[i]);
    } else if (Math.abs(d1) < 1e-9) {
      hits.push(points[j]);
    }
  }

  if (hits.length < 3) return null;

  const unique = [];
  for (const hit of hits) {
    if (!unique.some((p) => Math.hypot(p[0] - hit[0], p[1] - hit[1], p[2] - hit[2]) < 1e-7)) {
      unique.push(hit);
    }
  }
  return sortPolygonCCW(unique, normal);
}

/**
 * Cross-section through volume elements at a plane — faceted cut following
 * tets, pyramids, prisms, and hexes (not an ideal flat plane).
 */
export function meshDataToVolumeSlicePolyData(meshData, origin, normal) {
  const tagToIndex = buildTagToIndex(meshData.nodeTags);
  const coords = meshData.coords;
  const getPoint = (tag) => {
    const idx = tagToIndex.get(Number(tag));
    if (idx === undefined) return null;
    return [coords[3 * idx], coords[3 * idx + 1], coords[3 * idx + 2]];
  };

  const slicePoints = [];
  const sliceCells = [];
  const pointIndex = new Map();

  const addPoint = (p) => {
    const key = pointKey(p);
    if (pointIndex.has(key)) return pointIndex.get(key);
    const id = pointIndex.size;
    pointIndex.set(key, id);
    slicePoints.push(p[0], p[1], p[2]);
    return id;
  };

  meshData.elementTypes.forEach((elementType, groupIdx) => {
    if (!VOLUME_SLICE_TYPES.has(elementType)) return;
    const edges = VOLUME_ELEMENT_EDGES[elementType];
    const cornerCount = CORNER_NODES[elementType];
    if (!edges || !cornerCount) return;

    const elementTags = meshData.elementTags[groupIdx] || [];
    const flatNodeTags = meshData.elementNodeTags[groupIdx] || [];
    const nodeGroups = elementNodeGroups(elementType, elementTags, flatNodeTags);

    for (const nodes of nodeGroups) {
      const elemPoints = nodes.slice(0, cornerCount).map((tag) => getPoint(tag));
      if (elemPoints.some((p) => !p)) continue;
      const polygon = convexPolyhedronPlanePolygon(elemPoints, edges, origin, normal);
      if (!polygon || polygon.length < 3) continue;

      const ids = polygon.map((p) => addPoint(p));
      for (let i = 1; i < ids.length - 1; i += 1) {
        sliceCells.push(3, ids[0], ids[i], ids[i + 1]);
      }
    }
  });

  const polyData = vtkPolyData.newInstance();
  if (!slicePoints.length) return polyData;

  const points = vtkPoints.newInstance();
  points.setData(Float32Array.from(slicePoints), 3);
  const polys = vtkCellArray.newInstance();
  polys.setData(Uint32Array.from(sliceCells));
  polyData.setPoints(points);
  polyData.setPolys(polys);
  return polyData;
}

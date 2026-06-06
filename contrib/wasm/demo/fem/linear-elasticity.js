import { extractTets, nodeCoords } from "./mesh-volume.js";

function elasticMatrix(E, nu) {
  const c = E / ((1 + nu) * (1 - 2 * nu));
  const g = (1 - 2 * nu) / 2;
  return [
    [c * (1 - nu), c * nu, c * nu, 0, 0, 0],
    [c * nu, c * (1 - nu), c * nu, 0, 0, 0],
    [c * nu, c * nu, c * (1 - nu), 0, 0, 0],
    [0, 0, 0, c * g, 0, 0],
    [0, 0, 0, 0, c * g, 0],
    [0, 0, 0, 0, 0, c * g],
  ];
}

function matVec6(D, v) {
  const out = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 6; i += 1) {
    for (let j = 0; j < 6; j += 1) out[i] += D[i][j] * v[j];
  }
  return out;
}

function tetGradients(p) {
  const [x0, y0, z0] = p[0];
  const [x1, y1, z1] = p[1];
  const [x2, y2, z2] = p[2];
  const [x3, y3, z3] = p[3];
  const J = [
    [x1 - x0, x2 - x0, x3 - x0],
    [y1 - y0, y2 - y0, y3 - y0],
    [z1 - z0, z2 - z0, z3 - z0],
  ];
  const det =
    J[0][0] * (J[1][1] * J[2][2] - J[1][2] * J[2][1]) -
    J[0][1] * (J[1][0] * J[2][2] - J[1][2] * J[2][0]) +
    J[0][2] * (J[1][0] * J[2][1] - J[1][1] * J[2][0]);
  if (Math.abs(det) < 1e-18) return null;
  const invDet = 1 / det;
  const inv = [
    [
      (J[1][1] * J[2][2] - J[1][2] * J[2][1]) * invDet,
      (J[0][2] * J[2][1] - J[0][1] * J[2][2]) * invDet,
      (J[0][1] * J[1][2] - J[0][2] * J[1][1]) * invDet,
    ],
    [
      (J[1][2] * J[2][0] - J[1][0] * J[2][2]) * invDet,
      (J[0][0] * J[2][2] - J[0][2] * J[2][0]) * invDet,
      (J[0][2] * J[1][0] - J[0][0] * J[1][2]) * invDet,
    ],
    [
      (J[1][0] * J[2][1] - J[1][1] * J[2][0]) * invDet,
      (J[0][1] * J[2][0] - J[0][0] * J[2][1]) * invDet,
      (J[0][0] * J[1][1] - J[0][1] * J[1][0]) * invDet,
    ],
  ];
  const dN = [
    [-inv[0][0] - inv[1][0] - inv[2][0], inv[0][0], inv[1][0], inv[2][0]],
    [-inv[0][1] - inv[1][1] - inv[2][1], inv[0][1], inv[1][1], inv[2][1]],
    [-inv[0][2] - inv[1][2] - inv[2][2], inv[0][2], inv[1][2], inv[2][2]],
  ];
  return { dN, volume: Math.abs(det) / 6 };
}

function buildB(dN) {
  const B = Array.from({ length: 6 }, () => new Array(12).fill(0));
  for (let a = 0; a < 4; a += 1) {
    const col = 3 * a;
    const dNx = dN[0][a];
    const dNy = dN[1][a];
    const dNz = dN[2][a];
    B[0][col] = dNx;
    B[1][col + 1] = dNy;
    B[2][col + 2] = dNz;
    B[3][col] = dNy;
    B[3][col + 1] = dNx;
    B[4][col + 1] = dNz;
    B[4][col + 2] = dNy;
    B[5][col] = dNz;
    B[5][col + 2] = dNx;
  }
  return B;
}

class SparseMatrix {
  constructor(size) {
    this.size = size;
    this.rows = Array.from({ length: size }, () => new Map());
  }

  add(i, j, v) {
    if (!v) return;
    const row = this.rows[i];
    row.set(j, (row.get(j) || 0) + v);
  }

  mulVec(x) {
    const y = new Float64Array(this.size);
    for (let i = 0; i < this.size; i += 1) {
      let sum = 0;
      for (const [j, v] of this.rows[i]) sum += v * x[j];
      y[i] = sum;
    }
    return y;
  }

  applyDirichlet(dofs, rhs) {
    for (const dof of dofs) {
      for (const [j, v] of this.rows[dof]) {
        if (j !== dof) rhs[j] -= v * rhs[dof];
      }
    }
    for (const dof of dofs) {
      this.rows[dof].clear();
      this.rows[dof].set(dof, 1);
      rhs[dof] = 0;
    }
    for (let i = 0; i < this.size; i += 1) {
      if (dofs.has(i)) continue;
      for (const dof of dofs) this.rows[i].delete(dof);
    }
  }
}

function conjugateGradient(A, b, maxIter = 8000, tol = 1e-10) {
  const n = b.length;
  const precond = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const d = A.rows[i].get(i) || 0;
    precond[i] = Math.abs(d) > 1e-30 ? 1 / d : 1;
  }

  const x = new Float64Array(n);
  let r = Float64Array.from(b);
  const z = new Float64Array(n);
  for (let i = 0; i < n; i += 1) z[i] = r[i] * precond[i];
  let p = Float64Array.from(z);
  let rzOld = 0;
  for (let i = 0; i < n; i += 1) rzOld += r[i] * z[i];
  if (rzOld === 0) return x;

  let bNorm = 0;
  for (let i = 0; i < n; i += 1) bNorm += b[i] * b[i];
  bNorm = Math.sqrt(bNorm) || 1;

  for (let k = 0; k < maxIter; k += 1) {
    const Ap = A.mulVec(p);
    let pAp = 0;
    for (let i = 0; i < n; i += 1) pAp += p[i] * Ap[i];
    if (Math.abs(pAp) < 1e-30) break;
    const alpha = rzOld / pAp;
    if (!Number.isFinite(alpha) || Math.abs(alpha) > 1e12) break;
    for (let i = 0; i < n; i += 1) {
      x[i] += alpha * p[i];
      r[i] -= alpha * Ap[i];
    }
    let rNorm = 0;
    for (let i = 0; i < n; i += 1) rNorm += r[i] * r[i];
    if (Math.sqrt(rNorm) / bNorm < tol) break;
    for (let i = 0; i < n; i += 1) z[i] = r[i] * precond[i];
    let rzNew = 0;
    for (let i = 0; i < n; i += 1) rzNew += r[i] * z[i];
    const beta = rzNew / rzOld;
    if (!Number.isFinite(beta)) break;
    for (let i = 0; i < n; i += 1) p[i] = z[i] + beta * p[i];
    rzOld = rzNew;
  }
  return x;
}

function axisIndex(axis) {
  return { x: 0, y: 1, z: 2 }[axis] ?? 2;
}

function nodesMatchingPlane(points, { axis = "z", value = 0, tol = 0.02 }) {
  const ai = axisIndex(axis);
  const out = [];
  for (let i = 0; i < points.length; i += 1) {
    if (Math.abs(points[i][ai] - value) <= tol) out.push(i);
  }
  return out;
}

function addKe(K, nodes, Ke) {
  for (let a = 0; a < 4; a += 1) {
    for (let b = 0; b < 4; b += 1) {
      for (let c = 0; c < 3; c += 1) {
        for (let d = 0; d < 3; d += 1) {
          const i = 3 * nodes[a] + c;
          const j = 3 * nodes[b] + d;
          K.add(i, j, Ke[3 * a + c][3 * b + d]);
        }
      }
    }
  }
}

function computeVonMisesAtNodes(points, tets, u, E, nu) {
  const D = elasticMatrix(E, nu);
  const n = points.length;
  const vmSum = new Float64Array(n);
  const vmCount = new Float64Array(n);

  for (const nodes of tets) {
    const p = nodes.map((idx) => points[idx]);
    const geom = tetGradients(p);
    if (!geom) continue;
    const B = buildB(geom.dN);
    const ue = new Array(12).fill(0);
    for (let a = 0; a < 4; a += 1) {
      ue[3 * a] = u[3 * nodes[a]];
      ue[3 * a + 1] = u[3 * nodes[a] + 1];
      ue[3 * a + 2] = u[3 * nodes[a] + 2];
    }
    const strain = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 6; i += 1) {
      for (let j = 0; j < 12; j += 1) strain[i] += B[i][j] * ue[j];
    }
    const stress = matVec6(D, strain);
    const sxx = stress[0];
    const syy = stress[1];
    const szz = stress[2];
    const sxy = stress[3];
    const syz = stress[4];
    const sxz = stress[5];
    const vm = Math.sqrt(
      0.5 *
        ((sxx - syy) ** 2 + (syy - szz) ** 2 + (szz - sxx) ** 2 + 6 * (sxy * sxy + syz * syz + sxz * sxz)),
    );
    for (const idx of nodes) {
      vmSum[idx] += vm;
      vmCount[idx] += 1;
    }
  }

  const vonMises = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    vonMises[i] = vmCount[i] ? vmSum[i] / vmCount[i] : 0;
  }
  return vonMises;
}

/**
 * Browser linear elasticity (P1 tets) — stand-in for Gmsh built-in / GetDP / PETSc in WASM.
 */
export function solveLinearElasticity(meshData, bc) {
  const { tets, nodeCount } = extractTets(meshData);
  if (!tets.length) {
    throw new Error("FEM needs 3D tetrahedra. Generate a 3D volume mesh first.");
  }
  if (tets.length > 80000) {
    throw new Error(`FEM demo limit: ${tets.length} tets (max ~80k). Coarsen lc in .geo.`);
  }

  const points = nodeCoords(meshData);
  const E = bc.E ?? 1e9;
  const nu = bc.nu ?? 0.3;
  const D = elasticMatrix(E, nu);
  const ndof = 3 * nodeCount;
  const K = new SparseMatrix(ndof);
  const F = new Float64Array(ndof);

  let skippedTets = 0;
  for (const nodes of tets) {
    const p = nodes.map((idx) => points[idx]);
    const geom = tetGradients(p);
    if (!geom) {
      skippedTets += 1;
      continue;
    }
    const B = buildB(geom.dN);
    const BTD = Array.from({ length: 12 }, () => new Array(6).fill(0));
    for (let i = 0; i < 12; i += 1) {
      for (let c = 0; c < 6; c += 1) {
        for (let r = 0; r < 6; r += 1) BTD[i][c] += B[r][i] * D[r][c];
      }
    }
    const Ke = Array.from({ length: 12 }, () => new Array(12).fill(0));
    for (let i = 0; i < 12; i += 1) {
      for (let j = 0; j < 12; j += 1) {
        for (let c = 0; c < 6; c += 1) Ke[i][j] += BTD[i][c] * B[c][j];
        Ke[i][j] *= geom.volume;
      }
    }
    addKe(K, nodes, Ke);
  }

  const fixedNodes = nodesMatchingPlane(points, bc.fixed);
  const loadNodes = nodesMatchingPlane(points, bc.load);
  const fixedDofs = new Set();
  for (const n of fixedNodes) {
    fixedDofs.add(3 * n);
    fixedDofs.add(3 * n + 1);
    fixedDofs.add(3 * n + 2);
  }

  const dir = bc.load.direction || [0, 0, -1];
  const dirLen = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const fx = (dir[0] / dirLen) * (bc.load.magnitude ?? 1);
  const fy = (dir[1] / dirLen) * (bc.load.magnitude ?? 1);
  const fz = (dir[2] / dirLen) * (bc.load.magnitude ?? 1);
  if (loadNodes.length) {
    const share = 1 / loadNodes.length;
    for (const n of loadNodes) {
      F[3 * n] += fx * share;
      F[3 * n + 1] += fy * share;
      F[3 * n + 2] += fz * share;
    }
  }

  K.applyDirichlet(fixedDofs, F);
  let zeroDiag = 0;
  for (let i = 0; i < ndof; i += 1) {
    if (fixedDofs.has(i)) continue;
    const diag = K.rows[i].get(i) || 0;
    if (Math.abs(diag) < 1e-30) {
      zeroDiag += 1;
      fixedDofs.add(i);
      K.rows[i].clear();
      K.rows[i].set(i, 1);
      F[i] = 0;
    }
  }
  for (let i = 0; i < ndof; i += 1) {
    if (fixedDofs.has(i)) continue;
    for (const dof of fixedDofs) K.rows[i].delete(dof);
  }
  const u = conjugateGradient(K, F);

  const displacement = new Array(nodeCount);
  const dispMag = new Float64Array(nodeCount);
  for (let i = 0; i < nodeCount; i += 1) {
    const ux = u[3 * i];
    const uy = u[3 * i + 1];
    const uz = u[3 * i + 2];
    displacement[i] = [ux, uy, uz];
    dispMag[i] = Math.hypot(ux, uy, uz);
  }

  const vonMises = computeVonMisesAtNodes(points, tets, u, E, nu);
  const reaction = { fx: 0, fy: 0, fz: 0 };
  for (const n of loadNodes) {
    reaction.fx += fx / loadNodes.length;
    reaction.fy += fy / loadNodes.length;
    reaction.fz += fz / loadNodes.length;
  }

  return {
    displacement,
    dispMag,
    vonMises,
    stats: {
      tets: tets.length,
      nodes: nodeCount,
      fixedNodes: fixedNodes.length,
      loadNodes: loadNodes.length,
      skippedTets,
      zeroDiagFreeDofs: zeroDiag,
      maxDisp: maxOf(dispMag),
      maxStress: maxOf(vonMises),
    },
  };
}

function maxOf(arr) {
  let m = 0;
  for (let i = 0; i < arr.length; i += 1) if (arr[i] > m) m = arr[i];
  return m;
}

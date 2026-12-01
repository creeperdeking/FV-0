/**
 * Flying-face profiles and the small solid helpers the disk, stator, and adaptor share.
 * Solids are Z-up.
 */
import { booleans, extrusions, maths, primitives, transforms } from "@jscad/modeling";
import type { Geom2, Geom3 } from "@jscad/modeling/src/geometries/types";
import { recessDepthM, type Setup } from "../physics";
import { STATOR_OUTER_OVERHANG_MM, STATOR_OVERHANG_MM } from "./dimensions";

const { mat4, vec3 } = maths;

export type Pt2 = [number, number];

const FACE_EPS = 1e-6;

export function yieldToUi(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/** Flying-face height of the plain cone: low at the hole, rising toward the rim. */
function coneZ(radius: number, rInner: number, alpha: number): number {
  return (radius - rInner) * Math.tan(alpha);
}

/**
 * Lip breaks in mm. Same radii as the section model, without the feed-in-pocket
 * check, so the solid still has lips when the feed slider sits on a land.
 */
function lipBreaksMm(setup: Setup): { rSI: number; rSO: number; rRI: number; rRO: number } | null {
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  const lipIn = Math.max(setup.lipInnerMm, 0);
  const lipOut = Math.max(setup.lipOuterMm, 0);
  const margin = Math.max(setup.lateralMarginMm, 0);
  if (!(lipIn > margin)) return null;
  const rSI = rInner + lipIn;
  const rSO = rOuter - lipOut;
  const rRI = rSI - margin;
  const rRO = rSO - margin;
  const rStatorIn = rInner - STATOR_OVERHANG_MM;
  const rStatorOut = rOuter + STATOR_OUTER_OVERHANG_MM;
  if (!(rStatorIn < rSI && rSI < rSO && rSO < rStatorOut)) return null;
  if (!(rInner < rRI && rRI < rRO && rRO < rOuter)) return null;
  return { rSI, rSO, rRI, rRO };
}

function dedupePts(pts: Pt2[]): Pt2[] {
  const out: Pt2[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (prev && Math.hypot(prev[0] - p[0], prev[1] - p[1]) < FACE_EPS) continue;
    out.push(p);
  }
  return out;
}

/**
 * Stator flying face (mm): horizontal inner lip, the existing cone across the
 * pocket, horizontal outer lip. Overhang continues each flat. The cone is the
 * same surface as `coneZ`, so it stays low at the hole.
 */
export function statorFaceProfile(setup: Setup): Pt2[] {
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  const r0 = Math.max(0.05, rInner - STATOR_OVERHANG_MM);
  const r1 = rOuter + STATOR_OUTER_OVERHANG_MM;
  const alpha = (setup.angleDeg * Math.PI) / 180;
  const breaks = lipBreaksMm(setup);
  if (!breaks) return [[r0, coneZ(r0, rInner, alpha)], [r1, coneZ(r1, rInner, alpha)]];
  const zIn = coneZ(breaks.rSI, rInner, alpha);
  const zOut = coneZ(breaks.rSO, rInner, alpha);
  return [
    [r0, zIn],
    [breaks.rSI, zIn],
    [breaks.rSO, zOut],
    [r1, zOut],
  ];
}

/**
 * Rotor flying face at a lip clearance of `lipClearanceMm`.
 * Flats sit that far above the stator flats. The pocket is parallel to the
 * stator cone and higher by the fixed recess (`pocketGapMm` minus the design
 * lip gap), so exaggerating the lip clearance does not stretch the recess.
 * Breaks are the stator breaks shifted toward the hole by the lateral margin.
 */
export function rotorFaceProfile(setup: Setup, lipClearanceMm: number): Pt2[] {
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  const alpha = (setup.angleDeg * Math.PI) / 180;
  const breaks = lipBreaksMm(setup);
  if (!breaks) {
    return [
      [rInner, coneZ(rInner, rInner, alpha) + lipClearanceMm],
      [rOuter, coneZ(rOuter, rInner, alpha) + lipClearanceMm],
    ];
  }
  const recess = recessDepthM(setup) * 1e3;
  const zLipIn = coneZ(breaks.rSI, rInner, alpha) + lipClearanceMm;
  const zLipOut = coneZ(breaks.rSO, rInner, alpha) + lipClearanceMm;
  const zPocket = (r: number) => coneZ(r, rInner, alpha) + lipClearanceMm + recess;
  return dedupePts([
    [rInner, zLipIn],
    [breaks.rRI, zLipIn],
    [breaks.rRI, zPocket(breaks.rRI)],
    [breaks.rRO, zPocket(breaks.rRO)],
    [breaks.rRO, zLipOut],
    [rOuter, zLipOut],
  ]);
}

/** Axial rise from the inner lip flat to the outer lip flat (mm). */
export function lipToLipRiseMm(setup: Setup): number | null {
  const breaks = lipBreaksMm(setup);
  if (!breaks) return null;
  const alpha = (setup.angleDeg * Math.PI) / 180;
  return coneZ(breaks.rSO, setup.innerMm / 2, alpha) - coneZ(breaks.rSI, setup.innerMm / 2, alpha);
}

export function zOnProfile(profile: Pt2[], r: number): number {
  for (let i = 0; i < profile.length - 1; i += 1) {
    const [r0, z0] = profile[i]!;
    const [r1, z1] = profile[i + 1]!;
    if (Math.abs(r1 - r0) < FACE_EPS) continue;
    const lo = Math.min(r0, r1);
    const hi = Math.max(r0, r1);
    if (r >= lo - FACE_EPS && r <= hi + FACE_EPS) return z0 + ((r - r0) / (r1 - r0)) * (z1 - z0);
  }
  const first = profile[0]!;
  const last = profile[profile.length - 1]!;
  return r <= first[0] ? first[1] : last[1];
}

export function sliceProfile(profile: Pt2[], rStart: number, rEnd: number): Pt2[] {
  const a = Math.min(rStart, rEnd);
  const b = Math.max(rStart, rEnd);
  const out: Pt2[] = [];
  const push = (p: Pt2) => {
    const prev = out[out.length - 1];
    if (prev && Math.hypot(prev[0] - p[0], prev[1] - p[1]) < FACE_EPS) return;
    out.push(p);
  };
  for (let i = 0; i < profile.length - 1; i += 1) {
    const [r0, z0] = profile[i]!;
    const [r1, z1] = profile[i + 1]!;
    if (r1 < a - FACE_EPS) continue;
    if (r0 > b + FACE_EPS) break;
    if (Math.abs(r1 - r0) < FACE_EPS) {
      if (r0 >= a - FACE_EPS && r0 <= b + FACE_EPS) {
        push([r0, z0]);
        push([r1, z1]);
      }
      continue;
    }
    const rLo = Math.max(a, Math.min(r0, r1));
    const rHi = Math.min(b, Math.max(r0, r1));
    if (rHi < rLo - FACE_EPS) continue;
    const zSeg = (r: number) => z0 + ((r - r0) / (r1 - r0)) * (z1 - z0);
    push([rLo, zSeg(rLo)]);
    push([rHi, zSeg(rHi)]);
  }
  if (out.length < 2) {
    push([a, zOnProfile(profile, a)]);
    push([b, zOnProfile(profile, b)]);
  }
  return out;
}

/** One straight span of the face, inner point then outer point. Vertical steps are omitted. */
function faceSegmentsOf(profile: Pt2[]): Array<[Pt2, Pt2]> {
  const segs: Array<[Pt2, Pt2]> = [];
  for (let i = 0; i < profile.length - 1; i += 1) {
    const a = profile[i]!;
    const b = profile[i + 1]!;
    if (Math.abs(b[0] - a[0]) < FACE_EPS) continue;
    segs.push([a, b]);
  }
  return segs;
}

function revolve(profile: Geom2, segments: number): Geom3 {
  return extrusions.extrudeRotate({ segments, angle: Math.PI * 2 }, profile);
}

/**
 * Revolved vertical-thickness band along one face span.
 * `above`: material sits on the face (rotor floor). `below`: face is the top (stator plate).
 * `extend*` lengthens only the buried edge so neighboring bands overlap inside the solid.
 */
function revolveBand(
  a: Pt2,
  b: Pt2,
  thickness: number,
  side: "above" | "below",
  segments: number,
  extendInner = 0,
  extendOuter = 0,
): Geom3 {
  const r0 = a[0];
  const z0 = a[1];
  const r1 = b[0];
  const z1 = b[1];
  const points: Pt2[] =
    side === "above"
      ? [
          [r1, z1],
          [r1, z1 + thickness],
          [r0, z0 + thickness],
          [r0, z0],
        ]
      : [
          [r1 + extendOuter, z1 - thickness],
          [r1, z1],
          [r0, z0],
          [Math.max(0.05, r0 - extendInner), z0 - thickness],
        ];
  return revolve(primitives.polygon({ points }), segments);
}

/**
 * Tie across a rotor face step. The riser sits on the lower lip, clear of the
 * air gap, and overlaps both skins so the floor stays one solid.
 */
function stepTie(
  r: number,
  zLow: number,
  zHigh: number,
  lowerSide: "inner" | "outer",
  room: number,
  thickness: number,
  segments: number,
): Geom3 | null {
  const radial = Math.min(thickness, room);
  if (!(radial > 0.05) || !(zHigh > zLow + FACE_EPS)) return null;
  const into = Math.min(0.2, radial);
  const zBottom = zLow + thickness * 0.55;
  const zTop = zHigh + thickness * 0.45;
  if (!(zTop > zBottom + FACE_EPS)) return null;
  const bridge = revolveBand(
    [lowerSide === "inner" ? r - radial : r, zBottom],
    [lowerSide === "inner" ? r : r + radial, zBottom],
    zTop - zBottom,
    "above",
    segments,
  );
  const nub = revolveBand(
    [lowerSide === "inner" ? r : r - into, zHigh],
    [lowerSide === "inner" ? r + into : r, zHigh],
    thickness * 0.55,
    "above",
    segments,
  );
  return booleans.union(bridge, nub);
}

export function assembleShell(profile: Pt2[], thickness: number, side: "above" | "below", segments: number): Geom3 {
  const segs = faceSegmentsOf(profile);
  const pieces: Geom3[] = [];
  const bury = 0.25;
  segs.forEach(([a, b], i) => {
    const extendInner = side === "below" && i > 0 ? bury : 0;
    const extendOuter = side === "below" && i < segs.length - 1 ? bury : 0;
    pieces.push(revolveBand(a, b, thickness, side, segments, extendInner, extendOuter));
  });
  if (side === "above") {
    const rMin = profile[0]![0];
    const rMax = profile[profile.length - 1]![0];
    for (let i = 0; i < profile.length - 1; i += 1) {
      const a = profile[i]!;
      const b = profile[i + 1]!;
      if (Math.abs(a[0] - b[0]) >= FACE_EPS) continue;
      const lowerSide = b[1] > a[1] ? "inner" : "outer";
      const room = lowerSide === "inner" ? a[0] - rMin : rMax - a[0];
      const tie = stepTie(a[0], Math.min(a[1], b[1]), Math.max(a[1], b[1]), lowerSide, room, thickness, segments);
      if (tie) pieces.push(tie);
    }
  }
  if (pieces.length === 0) throw new Error("empty flying-face shell");
  return pieces.length === 1 ? pieces[0]! : booleans.union(...pieces);
}

/**
 * Upper surface of the rotor, matching the section drawing.
 * Over the pocket it sits `abovePocketMm` above the pocket face. Each lip is
 * flat at the height where that pocket surface arrives, so the two meet with
 * no step. The flying face underneath stays stepped.
 * Raised, if needed, so the skin never crosses the face.
 */
export function rotorRoofFn(setup: Setup, lipClearanceMm: number, abovePocketMm: number): (r: number) => number {
  const rInner = setup.innerMm / 2;
  const alpha = (setup.angleDeg * Math.PI) / 180;
  const breaks = lipBreaksMm(setup);
  const raw = (r: number): number => {
    if (!breaks) return coneZ(r, rInner, alpha) + lipClearanceMm + abovePocketMm;
    const recess = recessDepthM(setup) * 1e3;
    const zPocket = (rr: number) => coneZ(rr, rInner, alpha) + lipClearanceMm + recess;
    if (r <= breaks.rRI) return zPocket(breaks.rRI) + abovePocketMm;
    if (r >= breaks.rRO) return zPocket(breaks.rRO) + abovePocketMm;
    return zPocket(r) + abovePocketMm;
  };
  const profile = rotorFaceProfile(setup, lipClearanceMm);
  let lift = 0;
  for (const [r, z] of profile) lift = Math.max(lift, z + abovePocketMm - raw(r));
  return (r: number) => raw(r) + lift;
}

/** Bottom follows `slice`; the top is `roofZ(r)`, so a face step does not print through. */
export function bandOnRoof(slice: Pt2[], roofZ: (r: number) => number): Pt2[] {
  const top = [...slice].reverse().map(([r]) => [r, roofZ(r)] as Pt2);
  return dedupePts([...slice, ...top]);
}

export function revolveOnRoof(slice: Pt2[], roofZ: (r: number) => number, segments: number): Geom3 {
  return revolve(primitives.polygon({ points: bandOnRoof(slice, roofZ) }), segments);
}

/** Closed band from `z0(face)` up to `z1(face)`, for a rib section or a revolved wall. */
export function bandPoints(slice: Pt2[], z0: (z: number) => number, z1: (z: number) => number): Pt2[] {
  const bottom = slice.map(([r, z]) => [r, z0(z)] as Pt2);
  const top = slice.map(([r, z]) => [r, z1(z)] as Pt2);
  return dedupePts([...bottom, ...[...top].reverse()]);
}

export function revolveWall(slice: Pt2[], z0: (z: number) => number, z1: (z: number) => number, segments: number): Geom3 {
  return revolve(primitives.polygon({ points: bandPoints(slice, z0, z1) }), segments);
}

/** Solid filling everything above the stator face, used to trim orifice exits flush. */
export function aboveStatorFace(profile: Pt2[], rMax: number, segments: number): Geom3 {
  const zIn = profile[0]![1];
  const zOut = profile[profile.length - 1]![1];
  const face = dedupePts([
    [0, zIn],
    ...profile,
    [rMax, zOut],
  ]);
  const cap = Math.max(...face.map((p) => p[1])) + 40;
  return revolve(
    primitives.polygon({
      points: [...face, [rMax, cap], [0, cap]],
    }),
    segments,
  );
}

/** Matrix that maps local +Z onto `direction` and places the origin at `origin`. */
function matrixAimZ(origin: [number, number, number], direction: [number, number, number]) {
  const z = vec3.normalize(vec3.create(), direction);
  const ref = Math.abs(z[2]) < 0.9 ? vec3.fromValues(0, 0, 1) : vec3.fromValues(1, 0, 0);
  const x = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), ref, z));
  const y = vec3.cross(vec3.create(), z, x);
  return mat4.fromValues(x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, origin[0], origin[1], origin[2], 1);
}

/** Cylinder along +Z, then aimed along `normal` (unit) and moved to `origin`. */
export function aimedCylinder(
  radius: number,
  length: number,
  origin: [number, number, number],
  normal: [number, number, number],
  segments: number,
): Geom3 {
  const blank = primitives.cylinder({ height: length, radius, segments, center: [0, 0, 0] });
  return transforms.transform(matrixAimZ(origin, normal), blank);
}

/**
 * Frustum along `normal`. `r0` is the radius at the −normal end, `r1` at the +normal end.
 * The piece is centred on `origin`.
 */
export function aimedFrustum(
  r0: number,
  r1: number,
  length: number,
  origin: [number, number, number],
  normal: [number, number, number],
  segments: number,
): Geom3 {
  const blank = primitives.cylinderElliptic({
    height: Math.max(length, 0.05),
    startRadius: [Math.max(r0, 0), Math.max(r0, 0)],
    endRadius: [Math.max(r1, 0), Math.max(r1, 0)],
    segments,
    center: [0, 0, 0],
  });
  return transforms.transform(matrixAimZ(origin, normal), blank);
}

/** Vertical frustum. `r0` is the radius at `z0` (bottom), `r1` at `z1` (top). */
export function verticalFrustum(
  x: number,
  y: number,
  z0: number,
  z1: number,
  r0: number,
  r1: number,
  segments: number,
): Geom3 {
  const height = Math.max(z1 - z0, 0.05);
  const mid: [number, number, number] = [x, y, (z0 + z1) / 2];
  return transforms.transform(
    matrixAimZ(mid, [0, 0, 1]),
    primitives.cylinderElliptic({
      height,
      startRadius: [Math.max(r0, 0), Math.max(r0, 0)],
      endRadius: [Math.max(r1, 0), Math.max(r1, 0)],
      segments,
    }),
  );
}

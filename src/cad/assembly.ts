/**
 * Parametric FV-0 assembly in JSCAD (@jscad/modeling).
 * Solids are Z-up; convert with jscadToThree for the viewer.
 *
 * The disk is a lean shell: flat sealing lips and a conical pocket, outer rim,
 * open inner hole, hollow inside, stiffened by radial vertical ribs. Ribs and rims are 1 mm;
 * the rotor floor and the stator plate are 2 mm.
 * The cone is low at the hole and rises toward the rim. Stator flats continue
 * across the inner overhang. The outer rim is flush with the disk. Rotor breaks sit toward the hole by the lateral margin,
 * so the lower lip is the wide flat and can shift without meeting the cone.
 */
import { booleans, extrusions, hulls, maths, primitives, transforms } from "@jscad/modeling";
import type { Geom2, Geom3 } from "@jscad/modeling/src/geometries/types";
import { recessDepthM, type Setup } from "../physics";

const { mat4, vec3 } = maths;

/** Rib and rim thickness (mm). The flying faces use `FACE_SKIN_MM`. */
export const DISK_SKIN_MM = 1;

/** Rotor floor and stator plate thickness, measured vertically (mm). */
export const FACE_SKIN_MM = 2;

/** Extra clearance around each washer so it drops into the bay (mm). */
export const WASHER_FIT_CLEARANCE_MM = 0.3;

/** Outer rim wall inset from the floor OD (mm). */
export const OUTER_RIM_INSET_MM = 10;

/** Stator radial overhang past the disk at the inner hole (mm). The outer rim is flush. */
export const STATOR_OVERHANG_MM = 5;

/** Stator radial overhang past the disk at the outer rim (mm). Zero: flush with the disk OD. */
export const STATOR_OUTER_OVERHANG_MM = 0;

/** Stator plate thickness, vertical (mm). Same skin as the rotor floor. */
export const STATOR_SKIN_MM = FACE_SKIN_MM;

/** Stator underside reinforcement depth (mm). */
export const STATOR_WALL_DEPTH_MM = 8;

/**
 * Clearance from the stator plate underside down to the torus outer crown (mm).
 * With `STATOR_WALL_DEPTH_MM` walls this leaves a
 * `STATOR_WALL_DEPTH_MM - STATOR_ABOVE_TORUS_MM` (= 3 mm) indent into the tube.
 */
export const STATOR_ABOVE_TORUS_MM = 5;

/** Indent of the stator walls into the torus crown (mm). */
export const STATOR_TORUS_INDENT_MM = STATOR_WALL_DEPTH_MM - STATOR_ABOVE_TORUS_MM;

/** Distributor torus: internal bore diameter (mm). */
export const DISTRIBUTOR_BORE_MM = 10;

/** Distributor torus: wall thickness around the bore (mm). The inlet uses the same wall. */
export const DISTRIBUTOR_WALL_MM = 1;

/**
 * Inlet bore (mm). Larger than the torus bore. The enlarged hole stops outside
 * the torus and the joint continues at `DISTRIBUTOR_BORE_MM`, so the wall stays closed.
 */
export const DISTRIBUTOR_INLET_BORE_MM = 12;

/** Adaptor mouth bore (mm). The eccentric taper opens up to this. */
export const ADAPTOR_MOUTH_ID_MM = 32.8;

/** Adaptor wall (mm). Same skin as the distributor. */
export const ADAPTOR_WALL_MM = DISTRIBUTOR_WALL_MM;

/** Radial slip clearance between the adaptor spigot and the inlet bore (mm). */
export const ADAPTOR_FIT_RADIAL_MM = 0.2;

/**
 * Length of the eccentric taper (mm). The whole diameter growth is on one side,
 * so this length keeps that wall near 30° from the tube axis.
 */
export const ADAPTOR_TAPER_MM = 40;

/** How far the spigot is meant to enter the inlet (mm), shortened if the socket is shorter. */
export const ADAPTOR_SPIGOT_MM = 12;

/** Bump when solid-building logic changes so the viewer can force a rebuild after HMR. */
export const CAD_GEOMETRY_REV = 48;

/** Target polygonal form error for print STL export (mm). */
export const STL_FORM_ERROR_MM = 0.01;

/**
 * Azimuthal segments so an N-gon of radius `radiusMm` stays within `maxErrorMm`
 * of a true circle: δ ≈ R (1 − cos(π/N)).
 */
export function segmentsForRadiusMm(radiusMm: number, maxErrorMm = STL_FORM_ERROR_MM): number {
  const R = Math.max(radiusMm, 0.5);
  const err = Math.max(maxErrorMm, 1e-6);
  const n = Math.ceil(Math.PI * Math.sqrt(R / (2 * err)));
  return Math.min(2048, Math.max(48, n));
}

/** Viewer / non-contact body resolution (ribs, torus, cones, inlet). */
export function previewSegmentsForSetup(setup: Setup): number {
  return Math.min(40, Math.max(24, Math.round(24 + setup.nOrifices / 2)));
}

/** High-res count for the disk↔stator conical contact faces only. */
export function exportFaceSegmentsForSetup(setup: Setup): number {
  const rStator = setup.outerMm / 2 + STATOR_OUTER_OVERHANG_MM;
  return segmentsForRadiusMm(rStator);
}

/** @deprecated Use exportFaceSegmentsForSetup — kept for UI labels. */
export function exportSegmentsForSetup(setup: Setup): number {
  return exportFaceSegmentsForSetup(setup);
}

/**
 * Plan angle of orifice `i` of `n` (radians, CCW from +X).
 * Rotated so model −Y always falls exactly halfway between two holes
 * (clean XZ section through the gap).
 */
export function orificeTheta(i: number, n: number): number {
  const count = Math.max(n, 1);
  return ((i + 0.5) / count) * Math.PI * 2 - Math.PI / 2;
}

/** One stator rib per two orifices (minimum 2). */
export function statorRibCount(nOrifices: number): number {
  return Math.max(2, Math.floor(Math.max(nOrifices, 1) / 2));
}

/**
 * Plan angle of stator rib `j`: midway between orifice `2j` and `2j+1`
 * (centred in every other inter-orifice gap).
 */
export function statorRibTheta(j: number, nOrifices: number): number {
  const n = Math.max(nOrifices, 1);
  const a = orificeTheta((2 * j) % n, n);
  const b = orificeTheta((2 * j + 1) % n, n);
  // Average on the circle (handles wrap when n is odd).
  let mid = (a + b) / 2;
  if (Math.abs(b - a) > Math.PI) mid += Math.PI;
  return mid;
}

export type DistributorConeLayout = {
  halfAngle: number;
  tipHeightAboveCenter: number;
  coneHeight: number;
  touchRadius: number;
};

/**
 * Cone half-angle so a vertical stub of tip radius `outerTipR` ends `tipHeight`
 * above the tube centre and is tangent to the tube circle (no skirt).
 * Larger tip height → steeper (more vertical) walls.
 */
export function distributorConeLayoutAtHeight(
  tubeOuterR: number,
  outerTipR: number,
  tipHeight: number,
): DistributorConeLayout {
  const R = Math.max(tubeOuterR, 0.5);
  const rTip = Math.min(Math.max(outerTipR, 0.05), R * 0.9);
  const H = Math.max(tipHeight, R + 0.5);
  // H cos θ + rTip sin θ = R  →  cos(θ − α) = R / hypot(H, rTip), α = atan2(rTip, H)
  const hypot = Math.hypot(H, rTip);
  const cosArg = Math.min(1, Math.max(-1, R / hypot));
  const alpha = Math.atan2(rTip, H);
  // Prefer the upper-side touch (θ from crown, in (0, π/2)).
  const delta = Math.acos(cosArg);
  let touchFromTop = alpha + delta;
  if (touchFromTop <= 0.05 || touchFromTop >= Math.PI / 2 - 0.05) {
    touchFromTop = alpha - delta;
  }
  touchFromTop = Math.min(Math.PI / 2 - 0.08, Math.max(0.08, touchFromTop));
  const tipHeightAboveCenter = H;
  const touchZ = R * Math.cos(touchFromTop);
  const touchRadius = R * Math.sin(touchFromTop);
  const coneHeight = Math.max(0.5, tipHeightAboveCenter - touchZ);
  const halfAngle = Math.atan2(Math.max(0, touchRadius - rTip), coneHeight);
  return { halfAngle, tipHeightAboveCenter, coneHeight, touchRadius };
}

/**
 * Default layout when tip height is free: meet on the upper tube wall.
 * Prefer `distributorConeLayoutAtHeight` once the stator/torus stack is fixed.
 */
export function distributorConeLayout(tubeOuterR: number, outerTipR: number): DistributorConeLayout {
  const R = Math.max(tubeOuterR, 0.5);
  const rTip = Math.min(Math.max(outerTipR, 0.05), R * 0.9);
  const thetaMin = 2 * Math.atan(rTip / R);
  const touchFromTop = Math.min(Math.PI / 2 - 0.1, Math.max(thetaMin + 0.25, Math.PI / 3));
  const tipHeightAboveCenter = (R - rTip * Math.sin(touchFromTop)) / Math.cos(touchFromTop);
  return distributorConeLayoutAtHeight(tubeOuterR, outerTipR, tipHeightAboveCenter);
}

/** Tip height from tube centre to the orifice face for the stator/torus stack. */
export function distributorTipHeightMm(): number {
  return STATOR_SKIN_MM + STATOR_ABOVE_TORUS_MM + DISTRIBUTOR_BORE_MM / 2 + DISTRIBUTOR_WALL_MM;
}

/**
 * Inlet length outside the torus wall so the −Y tip is flush with the stator
 * outer rim: stubR + tubeOuterR + inletLen = rStatorOut.
 */
export function distributorInletLenMm(setup: Setup): number {
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  const feed = rInner + setup.feedFrac * (rOuter - rInner);
  const tubeOuterR = DISTRIBUTOR_BORE_MM / 2 + DISTRIBUTOR_WALL_MM;
  const stubR = Math.max(tubeOuterR + 0.5, feed);
  const rStatorOut = rOuter + STATOR_OUTER_OVERHANG_MM;
  // yCrest = -(stubR + tubeOuterR); tip at yCrest - inletLen = -rStatorOut
  return Math.max(0.5, rStatorOut - stubR - tubeOuterR);
}

type DistributorConeFit = {
  holeR: number;
  outerTipR: number;
  tanHalf: number;
  boreR: number;
  tubeOuterR: number;
  layout: DistributorConeLayout;
  zTubeCenterFromFace: number;
};

/** Shared taper so the stator seat and the distributor stub are the same cone. */
function distributorConeFit(orificeMm: number): DistributorConeFit {
  const boreR = DISTRIBUTOR_BORE_MM / 2;
  const tubeOuterR = boreR + DISTRIBUTOR_WALL_MM;
  const holeR = Math.max(orificeMm / 2, 0.05);
  const wall = Math.max(DISK_SKIN_MM, DISTRIBUTOR_WALL_MM);
  const outerTipR = holeR + wall;
  const tipHeight = distributorTipHeightMm();
  const layout = distributorConeLayoutAtHeight(tubeOuterR, outerTipR, tipHeight);
  // Face at tip → tube centre this far below the orifice face.
  const zTubeCenterFromFace = tipHeight;
  return { holeR, outerTipR, tanHalf: Math.tan(layout.halfAngle), boreR, tubeOuterR, layout, zTubeCenterFromFace };
}

/**
 * Extra height above the feed-circle face so a vertical cone still crosses the
 * sloped stator surface on the uphill side, without pinching to a point.
 */
function coneTrimMargin(radius: number, alpha: number, tanHalf: number): number {
  const pinch = radius / Math.max(tanHalf, 1e-4);
  return Math.min(radius * Math.tan(Math.abs(alpha)) + 0.5, pinch * 0.75);
}

function coneRadiusAt(rAtRef: number, zRef: number, z: number, tanHalf: number): number {
  return rAtRef + (zRef - z) * tanHalf;
}

/** Vertical frustum. `r0` is the radius at `z0` (bottom), `r1` at `z1` (top). */
function verticalFrustum(x: number, y: number, z0: number, z1: number, r0: number, r1: number, segments: number): Geom3 {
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

/** Solid filling everything above the stator face, used to trim orifice exits flush. */
function aboveStatorFace(profile: Pt2[], rMax: number, segments: number): Geom3 {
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

/** Half-angle in degrees for UI copy (depends on orifice size via tip OD). */
export function distributorConeAngleDeg(orificeMm: number): number {
  return (distributorConeFit(orificeMm).layout.halfAngle * 180) / Math.PI;
}

/** Disk and stator inner/outer diameters (mm). The stator hole is larger by `STATOR_OVERHANG_MM`; the outer rim is flush. */
export function landDiametersMm(setup: Setup): {
  diskInnerMm: number;
  diskOuterMm: number;
  statorInnerMm: number;
  statorOuterMm: number;
} {
  const diskInnerMm = setup.innerMm;
  const diskOuterMm = setup.outerMm;
  return {
    diskInnerMm,
    diskOuterMm,
    statorInnerMm: Math.max(0.1, diskInnerMm - 2 * STATOR_OVERHANG_MM),
    statorOuterMm: diskOuterMm + 2 * STATOR_OUTER_OVERHANG_MM,
  };
}

export type AssemblySolids = {
  disk: Geom3;
  /** Fused stator plate, underside ribs, and distributor plenum. */
  stator: Geom3;
  /** Eccentric tube slipped into the distributor inlet. */
  adaptor: Geom3;
};

export type AssemblyParams = {
  setup: Setup;
  gapMm: number;
  orificeMm: number;
  /** Washer outer diameter (mm). Slots sit on the mid-land; a ring wall stops them sliding outward. */
  washerMm: number;
  segments?: number;
};

type AssemblyCacheEntry = {
  key: string;
  solids: AssemblySolids;
};

let assemblyCache: AssemblyCacheEntry | null = null;

function assemblyCacheKey(params: AssemblyParams): string {
  return JSON.stringify({
    rev: CAD_GEOMETRY_REV,
    setup: params.setup,
    gapMm: params.gapMm,
    orificeMm: params.orificeMm,
    washerMm: params.washerMm,
    segments: params.segments ?? null,
  });
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/** Build assembly solids (cached). Yields between heavy CSG steps so the UI can paint. */
export async function getCachedAssembly(params: AssemblyParams): Promise<AssemblySolids> {
  const key = assemblyCacheKey(params);
  if (assemblyCache && assemblyCache.key === key) return assemblyCache.solids;
  const solids = await buildAssembly(params);
  assemblyCache = { key, solids };
  return solids;
}

/** Flying-face height of the plain cone: low at the hole, rising toward the rim. */
function coneZ(radius: number, rInner: number, alpha: number): number {
  return (radius - rInner) * Math.tan(alpha);
}

type Pt2 = [number, number];

const FACE_EPS = 1e-6;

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
function statorFaceProfile(setup: Setup): Pt2[] {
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
function rotorFaceProfile(setup: Setup, lipClearanceMm: number): Pt2[] {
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

function zOnProfile(profile: Pt2[], r: number): number {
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

function sliceProfile(profile: Pt2[], rStart: number, rEnd: number): Pt2[] {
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

function assembleShell(profile: Pt2[], thickness: number, side: "above" | "below", segments: number): Geom3 {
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

/** Closed band from `z0(face)` up to `z1(face)`, for a rib section or a revolved wall. */
function bandPoints(slice: Pt2[], z0: (z: number) => number, z1: (z: number) => number): Pt2[] {
  const bottom = slice.map(([r, z]) => [r, z0(z)] as Pt2);
  const top = slice.map(([r, z]) => [r, z1(z)] as Pt2);
  return dedupePts([...bottom, ...[...top].reverse()]);
}

function revolveWall(slice: Pt2[], z0: (z: number) => number, z1: (z: number) => number, segments: number): Geom3 {
  return revolve(primitives.polygon({ points: bandPoints(slice, z0, z1) }), segments);
}

/**
 * How many radial walls fit so a washer of diameter `washerMm` sits between two ribs
 * and against the mid-land circumferential retainer (inner stop — cone slopes down inward).
 *
 * Geometry: washer ID against the retainer outer face → centre at r_c = r_in + D/2.
 * At that radius the clear chord between two skin-thick ribs must be ≥ D + fit clearance:
 *   2 r_c sin(π/n) − t ≥ D + δ  →  n ≤ π / asin((D + δ + t) / (2 r_c))
 */
export function washerBayCount(setup: Setup, washerMm: number): number {
  const skin = DISK_SKIN_MM;
  const fit = WASHER_FIT_CLEARANCE_MM;
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  const washerD = Math.max(washerMm, skin * 2);
  const rMid = 0.5 * (rInner + rOuter);
  const rRim = Math.max(rInner + 3 * skin, rOuter - OUTER_RIM_INSET_MM);
  const rWasherIn = Math.max(rInner + skin, rMid - washerD / 2 - fit);
  const rCenter = Math.min(rRim - 2 * skin - washerD / 2, rWasherIn + washerD / 2);
  const need = washerD + fit + skin;
  if (!(rCenter > 0) || need >= 2 * rCenter) return 3;
  const nMax = Math.floor(Math.PI / Math.asin(need / (2 * rCenter)));
  return Math.max(3, nMax);
}

function revolve(profile: Geom2, segments: number): Geom3 {
  return extrusions.extrudeRotate({ segments, angle: Math.PI * 2 }, profile);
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
function aimedCylinder(radius: number, length: number, origin: [number, number, number], normal: [number, number, number], segments: number): Geom3 {
  const blank = primitives.cylinder({ height: length, radius, segments, center: [0, 0, 0] });
  return transforms.transform(matrixAimZ(origin, normal), blank);
}

type InletSocket = {
  /** Tube axis height (mm). */
  z: number;
  /** Inlet mouth plane, at the stator rim (mm, −Y). */
  yMouth: number;
  /** Where the Ø12 mm bore steps down to the torus bore (mm, −Y). */
  yStep: number;
  inletBoreR: number;
};

/** Mouth and step of the enlarged inlet bore. Must match `buildFusedStator`. */
function inletSocket(setup: Setup): InletSocket {
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  const feed = rInner + setup.feedFrac * (rOuter - rInner);
  const tubeOuterR = DISTRIBUTOR_BORE_MM / 2 + DISTRIBUTOR_WALL_MM;
  const stubR = Math.max(tubeOuterR + 0.5, feed);
  const yCrest = -(stubR + tubeOuterR);
  const yMouth = yCrest - distributorInletLenMm(setup);
  return {
    z: zOnProfile(statorFaceProfile(setup), feed) - distributorTipHeightMm(),
    yMouth,
    yStep: yCrest - 0.25,
    inletBoreR: DISTRIBUTOR_INLET_BORE_MM / 2,
  };
}

/**
 * Spigot length that stays inside the Ø12 mm socket, short of the Ø10 mm step.
 */
function adaptorSpigotLenMm(socketMm: number): number {
  const room = socketMm - 0.4;
  if (room < 1) return Math.max(0.4, socketMm * 0.6);
  return Math.min(ADAPTOR_SPIGOT_MM, room);
}

/**
 * Separate adaptor. A round spigot slips into the inlet. Beyond the rim an
 * eccentric taper opens to `ADAPTOR_MOUTH_ID_MM`. Both cylinders are tangent
 * to the same top plane (+Z, toward the stator), so that side is straight and
 * the piece can lie on it. The flare grows downward, clear of the plate.
 */
function buildInletAdaptor(setup: Setup, segments: number): Geom3 {
  const socket = inletSocket(setup);
  const wall = ADAPTOR_WALL_MM;
  const fitR = socket.inletBoreR - ADAPTOR_FIT_RADIAL_MM;
  const smallBoreR = fitR - wall;
  const largeBoreR = ADAPTOR_MOUTH_ID_MM / 2;
  const largeOuterR = largeBoreR + wall;
  const z = socket.z;
  const zLarge = z - (largeOuterR - fitR);
  const segs = Math.max(48, segments);
  const dir: [number, number, number] = [0, -1, 0];
  const yMouth = socket.yMouth;
  const spigotLen = adaptorSpigotLenMm(socket.yStep - yMouth);
  const yTip = yMouth + spigotLen;
  const yBell = yMouth - ADAPTOR_TAPER_MM;
  const span = (r: number, y0: number, y1: number, zc: number) =>
    aimedCylinder(r, Math.abs(y1 - y0), [0, (y0 + y1) / 2, zc], dir, segs);

  // Spigot stays a true cylinder inside the inlet. The hull starts at the rim, so the
  // flare cannot swell the inserted length and meet the inlet wall.
  const spigot = span(fitR, yTip, yMouth - 0.2, z);
  const taper = hulls.hull(
    span(fitR, yMouth - 0.35, yMouth - 0.05, z),
    span(largeOuterR, yBell, yBell + 0.4, zLarge),
  );
  const shell = booleans.union(spigot, taper);
  // Bore is a union, not one hull: hulling the large mouth back to the spigot tip would cone the spigot open.
  const boreSpigot = span(smallBoreR, yTip + 0.45, yMouth - 0.25, z);
  const boreTaper = hulls.hull(
    span(smallBoreR, yMouth - 0.4, yMouth - 0.05, z),
    span(largeBoreR, yBell - 0.5, yBell + 0.2, zLarge),
  );
  return booleans.subtract(shell, booleans.union(boreSpigot, boreTaper));
}

/**
 * Lean hovering disk: lipped floor, outer rim, open inner hole, radial ribs,
 * plus a circumferential washer stop so added washers cannot slide inward down the cone.
 * `gapMm` is the drawn lip clearance. The pocket recess stays the machined depth.
 * `setup.thicknessMm` is the overall wall height above the flying face.
 */
async function buildLeanDisk(
  setup: Setup,
  gapMm: number,
  washerMm: number,
  bodySegments: number,
  faceSegments = bodySegments,
): Promise<Geom3> {
  const skin = DISK_SKIN_MM;
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  const wallH = Math.max(setup.thicknessMm, skin * 2);
  const face = rotorFaceProfile(setup, gapMm);

  // Flying-face floor at `faceSegments`; ribs/rim stay at preview `bodySegments`.
  const floor = assembleShell(face, FACE_SKIN_MM, "above", faceSegments);

  // Outer rim wall, inset from the floor OD. Height follows the local face.
  const rRim = Math.max(rInner + 3 * skin, rOuter - OUTER_RIM_INSET_MM);
  const outerRim = revolveWall(sliceProfile(face, rRim - skin, rRim), (z) => z, (z) => z + wallH, bodySegments);

  // Washer pocket: centered on the mid-land. Circumferential wall at the washer ID
  // keeps the stack from sliding inward down the cone; the inner hole edge stays open.
  const fit = WASHER_FIT_CLEARANCE_MM;
  const washerD = Math.max(washerMm, skin * 2);
  const rMid = 0.5 * (rInner + rOuter);
  const rWasherIn = Math.max(rInner + skin, rMid - washerD / 2 - fit);
  const retainer = revolveWall(
    sliceProfile(face, rWasherIn - skin, rWasherIn),
    (z) => z,
    (z) => z + wallH,
    bodySegments,
  );

  let disk = booleans.union(floor, outerRim, retainer);
  await yieldToUi();

  const ribCount = washerBayCount(setup, washerD);
  for (let i = 0; i < ribCount; i += 1) {
    const theta = (i / ribCount) * Math.PI * 2;
    // Sketch in XY with Y = height, extrude thickness in Z, then tip up so height becomes Z
    // and thickness becomes Y — a true radial vertical wall before rotateZ.
    const web = primitives.polygon({ points: bandPoints(face, (z) => z, (z) => z + wallH) });
    const slab = extrusions.extrudeLinear({ height: skin }, web);
    const upright = transforms.rotateX(Math.PI / 2, slab);
    const centered = transforms.translate([0, skin / 2, 0], upright);
    disk = booleans.union(disk, transforms.rotateZ(theta, centered));
    if (i % 2 === 1) await yieldToUi();
  }

  return disk;
}

/** Same rib / rim / retainer pattern as the disk, hanging below the lipped plate. */
async function addMirroredStatorWalls(
  plate: Geom3,
  args: {
    setup: Setup;
    rStatorIn: number;
    rStatorOut: number;
    face: Pt2[];
    wallH: number;
    washerMm: number;
    segments: number;
  },
): Promise<Geom3> {
  const { setup, face, wallH, washerMm, segments } = args;
  const skin = DISK_SKIN_MM;
  const statorMm = STATOR_SKIN_MM;
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  // Wall tops use the flying face (not the underside) so they bury into the plate
  // skin and CSG-union cleanly — coplanar under-only contact left a visible gap.
  const heel = (z: number) => z - statorMm - wallH;
  const top = (z: number) => z;

  const rRim = Math.max(rInner + 3 * skin, rOuter - OUTER_RIM_INSET_MM);
  const outerRim = revolveWall(sliceProfile(face, rRim - skin, rRim), heel, top, segments);

  const fit = WASHER_FIT_CLEARANCE_MM;
  const washerD = Math.max(washerMm, skin * 2);
  const rMid = 0.5 * (rInner + rOuter);
  const rWasherIn = Math.max(rInner + skin, rMid - washerD / 2 - fit);
  const retainer = revolveWall(sliceProfile(face, rWasherIn - skin, rWasherIn), heel, top, segments);

  let stator = booleans.union(plate, outerRim, retainer);
  await yieldToUi();

  // Ribs sit midway between every two orifices (not the disk washer-bay count).
  const ribs = statorRibCount(setup.nOrifices);
  const rRib0 = args.rStatorIn;
  const rRib1 = args.rStatorOut;
  for (let j = 0; j < ribs; j += 1) {
    const theta = statorRibTheta(j, setup.nOrifices);
    const web = primitives.polygon({ points: bandPoints(sliceProfile(face, rRib0, rRib1), heel, top) });
    const slab = extrusions.extrudeLinear({ height: skin }, web);
    const upright = transforms.rotateX(Math.PI / 2, slab);
    const centered = transforms.translate([0, skin / 2, 0], upright);
    stator = booleans.union(stator, transforms.rotateZ(theta, centered));
    if (j % 2 === 1) await yieldToUi();
  }

  return stator;
}

/**
 * Fused stator + distributor: plate, underside ribs, hollow torus, and one
 * continuous orifice cone per hole. Ribs union into the torus (no clearance
 * groove); conical contacts are a single wall, not a male/female pair.
 */
async function buildFusedStator(args: {
  setup: Setup;
  orificeMm: number;
  washerMm: number;
  bodySegments: number;
  faceSegments?: number;
}): Promise<Geom3> {
  const { setup, orificeMm, washerMm, bodySegments } = args;
  const faceSegments = args.faceSegments ?? bodySegments;
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  const alpha = (setup.angleDeg * Math.PI) / 180;
  const statorMm = STATOR_SKIN_MM;
  const feed = rInner + setup.feedFrac * (rOuter - rInner);
  const face = statorFaceProfile(setup);
  const { boreR, tubeOuterR, holeR, outerTipR, tanHalf, layout, zTubeCenterFromFace } = distributorConeFit(orificeMm);
  const stubR = Math.max(tubeOuterR + 0.5, feed);
  const zRef = zOnProfile(face, feed);
  const zTubeCenter = zRef - zTubeCenterFromFace;
  const wallH = STATOR_WALL_DEPTH_MM;

  const rStatorIn = Math.max(0.05, rInner - STATOR_OVERHANG_MM);
  const rStatorOut = rOuter + STATOR_OUTER_OVERHANG_MM;
  // Contact face at `faceSegments`; everything else stays at preview `bodySegments`.
  const plate = assembleShell(face, statorMm, "below", faceSegments);

  // Plate + ribs/rim/retainer — no torus clearance cut; union will merge into the tube.
  let body = await addMirroredStatorWalls(plate, {
    setup,
    rStatorIn,
    rStatorOut,
    face,
    wallH,
    washerMm,
    segments: bodySegments,
  });

  const ringSegs = Math.max(24, bodySegments);
  const tubeSegs = Math.max(12, Math.min(24, Math.round(bodySegments / 2)));
  const majorR = stubR;
  const outer = primitives.torus({
    innerRadius: tubeOuterR,
    outerRadius: majorR,
    innerSegments: tubeSegs,
    outerSegments: ringSegs,
  });
  const bore = primitives.torus({
    innerRadius: boreR,
    outerRadius: majorR,
    innerSegments: tubeSegs,
    outerSegments: ringSegs,
  });
  const boreCut = transforms.translate([0, 0, zTubeCenter], bore);
  const plenum = transforms.translate([0, 0, zTubeCenter], booleans.subtract(outer, bore));
  // Ribs indent into the torus and become one solid with it.
  body = booleans.union(body, plenum);
  await yieldToUi();

  const coneLen = layout.coneHeight + Math.min(0.25, DISTRIBUTOR_WALL_MM * 0.2);
  const marginOuter = coneTrimMargin(outerTipR, alpha, tanHalf);
  const marginInner = coneTrimMargin(holeR, alpha, tanHalf);
  const zConeTop = zRef + marginOuter;
  const zConeBot = zRef - coneLen;
  const rConeBot = coneRadiusAt(outerTipR, zRef, zConeBot, tanHalf);
  const rConeTop = coneRadiusAt(outerTipR, zRef, zConeTop, tanHalf);
  const coneSegs = Math.max(8, Math.min(16, Math.round(bodySegments / 3)));
  const rAirBot = Math.min(coneRadiusAt(holeR, zRef, zTubeCenter, tanHalf), boreR * 0.85);
  const rAirTop = coneRadiusAt(holeR, zRef, zRef + marginInner, tanHalf);

  for (let i = 0; i < Math.max(setup.nOrifices, 0); i += 1) {
    const theta = orificeTheta(i, setup.nOrifices);
    const x = stubR * Math.cos(theta);
    const y = stubR * Math.sin(theta);
    // One common cone wall from the tube through the plate (no separate seat sleeve).
    const frustum = verticalFrustum(x, y, zConeBot, zConeTop, rConeBot, rConeTop, coneSegs);
    body = booleans.union(body, booleans.subtract(frustum, boreCut));
    const airway = verticalFrustum(x, y, zTubeCenter, zRef + marginInner, rAirBot, Math.max(rAirTop, holeR), coneSegs);
    body = booleans.subtract(body, airway);
    await yieldToUi();
  }

  const inletLen = distributorInletLenMm(setup);
  const inletDir: [number, number, number] = [0, -1, 0];
  const yCenter = -majorR;
  const yCrest = -(majorR + tubeOuterR);
  const yFree = yCrest - inletLen;
  const ySolidStop = yCenter + 0.2;
  const inletBoreR = Math.max(DISTRIBUTOR_INLET_BORE_MM / 2, boreR);
  const inletOuterR = inletBoreR + DISTRIBUTOR_WALL_MM;
  // Large pipe overlaps the torus cap (a real volume, not a tangent). A neck at the
  // torus OD continues through the ring the way the original stub did.
  const yOverlap = yCrest + 0.4;
  const yNeckFrom = yCrest - 0.2;
  const atInlet = (y: number): [number, number, number] => [0, y, zTubeCenter];
  const inletShell = aimedCylinder(inletOuterR, yOverlap - yFree, atInlet((yFree + yOverlap) / 2), inletDir, tubeSegs);
  const neckShell = aimedCylinder(tubeOuterR, ySolidStop - yNeckFrom, atInlet((yNeckFrom + ySolidStop) / 2), inletDir, tubeSegs);
  body = booleans.union(body, booleans.subtract(booleans.union(inletShell, neckShell), boreCut));
  // Enlarged bore stays outside the torus. The torus-sized bore overlaps it and runs into the ring.
  const yLargeBoreStop = yCrest - 0.25;
  const yLargeBoreFree = yFree - 0.5;
  const yBoreStop = yCenter + Math.min(0.8, boreR * 0.3);
  const yBoreFree = yLargeBoreStop - 0.35;
  body = booleans.subtract(
    body,
    booleans.union(
      aimedCylinder(inletBoreR, yLargeBoreStop - yLargeBoreFree, atInlet((yLargeBoreFree + yLargeBoreStop) / 2), inletDir, tubeSegs),
      aimedCylinder(boreR, yBoreStop - yBoreFree, atInlet((yBoreFree + yBoreStop) / 2), inletDir, tubeSegs),
    ),
  );
  await yieldToUi();

  const rCap = rOuter + STATOR_OUTER_OVERHANG_MM + inletLen + tubeOuterR + 10;
  body = booleans.subtract(body, aboveStatorFace(face, rCap, bodySegments));
  await yieldToUi();

  return body;
}

export async function buildAssembly(params: AssemblyParams): Promise<AssemblySolids> {
  const { setup, orificeMm, washerMm } = params;
  const segments = params.segments ?? previewSegmentsForSetup(setup);
  const gap = params.gapMm;

  const disk = await buildLeanDisk(setup, gap, washerMm, segments);
  await yieldToUi();

  const stator = await buildFusedStator({ setup, orificeMm, washerMm, bodySegments: segments });
  const adaptor = buildInletAdaptor(setup, segments);

  return { disk, stator, adaptor };
}

/** STL disk: high-res contact floor only; ribs/rim at preview resolution. */
export async function buildDiskForExport(params: Omit<AssemblyParams, "gapMm" | "segments"> & { faceSegments?: number; bodySegments?: number }): Promise<Geom3> {
  const bodySegments = params.bodySegments ?? previewSegmentsForSetup(params.setup);
  const faceSegments = params.faceSegments ?? exportFaceSegmentsForSetup(params.setup);
  return buildLeanDisk(params.setup, 0, params.washerMm, bodySegments, faceSegments);
}

/** STL stator: high-res contact plate only; ribs/torus/cones at preview resolution. */
export async function buildStatorForExport(params: Omit<AssemblyParams, "gapMm" | "segments"> & { faceSegments?: number; bodySegments?: number }): Promise<Geom3> {
  const bodySegments = params.bodySegments ?? previewSegmentsForSetup(params.setup);
  const faceSegments = params.faceSegments ?? exportFaceSegmentsForSetup(params.setup);
  return buildFusedStator({
    setup: params.setup,
    orificeMm: params.orificeMm,
    washerMm: params.washerMm,
    bodySegments,
    faceSegments,
  });
}

/** STL adaptor. Roundness follows the mouth, not the contact-face segment count. */
export function buildAdaptorForExport(params: Omit<AssemblyParams, "gapMm" | "segments"> & { bodySegments?: number }): Geom3 {
  const bodySegments = params.bodySegments ?? previewSegmentsForSetup(params.setup);
  return buildInletAdaptor(params.setup, bodySegments);
}

export function assemblyExtents(setup: Setup): { rOuter: number; feed: number; faceAtFeed: number } {
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  const feed = rInner + setup.feedFrac * (rOuter - rInner);
  return { rOuter: rOuter + STATOR_OUTER_OVERHANG_MM, feed, faceAtFeed: zOnProfile(statorFaceProfile(setup), feed) };
}

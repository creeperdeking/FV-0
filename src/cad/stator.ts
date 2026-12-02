/**
 * Stator plate, underside ribs, and distributor plenum (torus, orifice cones, inlet).
 * The plenum is cut on the horizontal plane through the middle of the torus, so it
 * prints as an upper piece (plate, ribs, cones, top of the tube) and a lower piece
 * (bottom of the tube, fins, and sole). The inlet socket is the surface the adaptor
 * spigot fits, so both pieces read it from here.
 */
import { booleans, extrusions, hulls, measurements, primitives, transforms } from "@jscad/modeling";
import type { Geom3 } from "@jscad/modeling/src/geometries/types";
import type { Setup } from "../physics";
import {
  DISK_SKIN_MM,
  DISTRIBUTOR_BORE_MM,
  DISTRIBUTOR_FIN_BITE_MM,
  DISTRIBUTOR_FIN_PITCH_MM,
  DISTRIBUTOR_FIN_THICK_MM,
  DISTRIBUTOR_INLET_FOOT_INSET_MM,
  DISTRIBUTOR_INLET_BORE_MM,
  DISTRIBUTOR_SOLE_MM,
  SUPPORT_DROP_MM,
  DISTRIBUTOR_WALL_MM,
  INLET_WIDE_STRAIGHT_MM,
  INLET_FLARE_MM,
  INLET_FLARE_WIDTH_MM,
  INLET_NECK_MM,
  INLET_RELEASE_DEG,
  INLET_RELEASE_MM,
  OUTER_RIM_INSET_MM,
  STATOR_ABOVE_TORUS_MM,
  STATOR_OUTER_OVERHANG_MM,
  STATOR_RIB_BITE_MM,
  STATOR_OVERHANG_MM,
  STATOR_SKIN_MM,
  STATOR_WALL_DEPTH_MM,
  WASHER_FIT_CLEARANCE_MM,
} from "./dimensions";
import {
  aboveStatorFace,
  aimedCylinder,
  aimedFrustum,
  assembleShell,
  bandPoints,
  revolveWall,
  sliceProfile,
  statorFaceProfile,
  verticalFrustum,
  yieldToUi,
  zOnProfile,
  type Pt2,
} from "./shape";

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

/** Height of the shared foot plane (mm). The distributor ring and the adaptor feet sit on it. */
export function distributorGroundZMm(setup: Setup): number {
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  const feed = rInner + setup.feedFrac * (rOuter - rInner);
  const zTubeCenter = zOnProfile(statorFaceProfile(setup), feed) - distributorTipHeightMm();
  const inletOuterR = Math.max(DISTRIBUTOR_INLET_BORE_MM / 2, DISTRIBUTOR_BORE_MM / 2) + DISTRIBUTOR_WALL_MM;
  return zTubeCenter - inletOuterR - SUPPORT_DROP_MM;
}

/** Distance from the torus crest to the stator rim along the inlet (mm). */
function inletFlushMm(setup: Setup): number {
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  const feed = rInner + setup.feedFrac * (rOuter - rInner);
  const tubeOuterR = DISTRIBUTOR_BORE_MM / 2 + DISTRIBUTOR_WALL_MM;
  const stubR = Math.max(tubeOuterR + 0.5, feed);
  const rStatorOut = rOuter + STATOR_OUTER_OVERHANG_MM;
  return Math.max(0.5, rStatorOut - stubR - tubeOuterR);
}

/**
 * Inlet length outside the torus wall (mm), from the crest to the mouth.
 * `INLET_NECK_MM` eases from the enlarged socket down to the torus diameter,
 * then `INLET_FLARE_MM` widens to the ring. The enlarged socket then runs
 * straight for `INLET_WIDE_STRAIGHT_MM` and opens over `INLET_RELEASE_MM`.
 * When the rim is farther out than that socket, the straight run grows so the
 * mouth still clears the rim.
 */
export function distributorInletLenMm(setup: Setup): number {
  const wide = INLET_WIDE_STRAIGHT_MM + INLET_RELEASE_MM;
  return Math.max(inletFlushMm(setup), wide) + INLET_NECK_MM + INLET_FLARE_MM;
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

/** Half-angle in degrees for UI copy (depends on orifice size via tip OD). */
export function distributorConeAngleDeg(orificeMm: number): number {
  return (distributorConeFit(orificeMm).layout.halfAngle * 180) / Math.PI;
}

export type InletSocket = {
  /** Tube axis height (mm). */
  z: number;
  /** Inlet mouth plane, at the stator rim (mm, −Y). */
  yMouth: number;
  /** Where the enlarged inlet bore steps down to the torus bore (mm, −Y). */
  yStep: number;
  inletBoreR: number;
};

/** Height of the horizontal cut through the middle of the torus tube (mm). */
export function distributorSplitZMm(setup: Setup): number {
  return inletSocket(setup).z;
}

/** Mouth and step of the enlarged inlet bore. The stator inlet cut uses the same step. */
export function inletSocket(setup: Setup): InletSocket {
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
    // Blend down to the torus diameter, then the flare, between this step and the crest.
    yStep: yCrest - INLET_NECK_MM - INLET_FLARE_MM,
    inletBoreR: DISTRIBUTOR_INLET_BORE_MM / 2,
  };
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
    /** Torus volume the ribs, rim, and retainer must stay out of. They end inside the tube wall. */
    ribClip: Geom3;
  },
): Promise<Geom3> {
  const { setup, face, wallH, washerMm, segments, ribClip } = args;
  const skin = DISK_SKIN_MM;
  const statorMm = STATOR_SKIN_MM;
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  // Wall tops use the flying face (not the underside) so they bury into the plate
  // skin and CSG-union cleanly — coplanar under-only contact left a visible gap.
  const heel = (z: number) => z - statorMm - wallH;
  const top = (z: number) => z;

  const rRim = Math.max(rInner + 3 * skin, rOuter - OUTER_RIM_INSET_MM);
  // The rim and the retainer are full circles, so where they cross the tube they stop in the wall, like the ribs.
  const outerRim = booleans.subtract(revolveWall(sliceProfile(face, rRim - skin, rRim), heel, top, segments), ribClip);

  const fit = WASHER_FIT_CLEARANCE_MM;
  const washerD = Math.max(washerMm, skin * 2);
  const rMid = 0.5 * (rInner + rOuter);
  const rWasherIn = Math.max(rInner + skin, rMid - washerD / 2 - fit);
  const retainer = booleans.subtract(
    revolveWall(sliceProfile(face, rWasherIn - skin, rWasherIn), heel, top, segments),
    ribClip,
  );

  let stator = booleans.union(plate, outerRim, retainer);
  await yieldToUi();

  // Ribs sit midway between every two orifices (not the disk washer-bay count).
  // They are cut on the torus wall: the full-depth web would cross the bore.
  const ribCount = statorRibCount(setup.nOrifices);
  const rRib0 = args.rStatorIn;
  const rRib1 = args.rStatorOut;
  let ribs: Geom3 | null = null;
  for (let j = 0; j < ribCount; j += 1) {
    const theta = statorRibTheta(j, setup.nOrifices);
    const web = primitives.polygon({ points: bandPoints(sliceProfile(face, rRib0, rRib1), heel, top) });
    const slab = extrusions.extrudeLinear({ height: skin }, web);
    const upright = transforms.rotateX(Math.PI / 2, slab);
    const centered = transforms.translate([0, skin / 2, 0], upright);
    const rib = transforms.rotateZ(theta, centered);
    ribs = ribs ? booleans.union(ribs, rib) : rib;
    if (j % 2 === 1) await yieldToUi();
  }
  if (ribs) stator = booleans.union(stator, booleans.subtract(ribs, ribClip));

  return stator;
}

/** Short elliptic disk. Axis along Y, width along X, height along Z. */
function inletDisk(halfWidth: number, halfHeight: number, y: number, z: number, segments: number): Geom3 {
  const disk = primitives.cylinderElliptic({
    height: 0.6,
    startRadius: [halfWidth, halfHeight],
    endRadius: [halfWidth, halfHeight],
    segments,
    center: [0, 0, 0],
  });
  // Cylinder axis is Z and the section is X–Y. Stand it so the axis lies along Y and Y becomes Z.
  const stood = transforms.rotateX(Math.PI / 2, disk);
  return transforms.translate([0, y, z], stood);
}

/** Half-width of the flare where it meets the torus. Height stays the tube radius. */
function inletFlareHalfWidth(yFlare: number, yCenter: number, tubeOuterR: number, majorR: number): number {
  const yCrest = yCenter - tubeOuterR;
  const span = Math.max(yCenter - yFlare, 1);
  const fraction = Math.min(1, Math.max(0.3, (yCrest - yFlare) / span));
  // Half-width at the crest is `INLET_FLARE_WIDTH_MM / 2`. Keep the buried end inside the tube.
  const maxHalf = Math.sqrt(Math.max(0, tubeOuterR * (2 * majorR + tubeOuterR))) - 0.6;
  const want = tubeOuterR + (INLET_FLARE_WIDTH_MM / 2 - tubeOuterR) / fraction;
  return Math.max(tubeOuterR, Math.min(want, Math.max(tubeOuterR, maxHalf)));
}

/**
 * Widening from the straight neck into the torus. Height stays the tube height and
 * the axis stays on the tube centre, so the joint meets the ring in its middle.
 * The wide end sits inside the tube, which closes the joint instead of leaving a gap.
 */
function inletFlare(args: {
  yFlare: number;
  yCenter: number;
  tubeOuterR: number;
  boreR: number;
  /** Torus centreline radius. The wide end must stay inside this tube. */
  majorR: number;
  z: number;
  segments: number;
}): { shell: Geom3; bore: Geom3; boreClear: Geom3 } {
  const { yFlare, yCenter, tubeOuterR, boreR, majorR, z, segments } = args;
  const halfWide = inletFlareHalfWidth(yFlare, yCenter, tubeOuterR, majorR);
  const wall = DISTRIBUTOR_WALL_MM;
  // Cones are trimmed to this, a little outside the bore, so no coplanar sliver is left in the mouth.
  const clear = 0.4;
  const shell = hulls.hull(
    inletDisk(tubeOuterR, tubeOuterR, yFlare, z, segments),
    inletDisk(halfWide, tubeOuterR, yCenter, z, segments),
  );
  const bore = hulls.hull(
    inletDisk(boreR, boreR, yFlare, z, segments),
    inletDisk(Math.max(boreR, halfWide - wall), boreR, yCenter, z, segments),
  );
  const boreClear = hulls.hull(
    inletDisk(boreR + clear, boreR + clear, yFlare, z, segments),
    inletDisk(Math.max(boreR, halfWide - wall) + clear, boreR + clear, yCenter, z, segments),
  );
  return { shell, bore, boreClear };
}

/** Smoothstep, flat at both ends so a blend meets the neighbouring cylinders without a kink. */
function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/**
 * Solid of revolution along the inlet (−Y) whose radius eases from `rAtMouth`
 * to `rAtTorus`. `yMouthSide` is the enlarged end, `yTorusSide` the smaller end.
 */
function inletBlend(
  rAtMouth: number,
  rAtTorus: number,
  yMouthSide: number,
  yTorusSide: number,
  z: number,
  segments: number,
): Geom3 {
  const steps = 8;
  const span = yTorusSide - yMouthSide;
  const dir: [number, number, number] = [0, -1, 0];
  const pieces: Geom3[] = [];
  for (let i = 0; i < steps; i += 1) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const y0 = yMouthSide + span * t0;
    const y1 = yMouthSide + span * t1;
    const r0 = rAtMouth + (rAtTorus - rAtMouth) * smoothstep(t0);
    const r1 = rAtMouth + (rAtTorus - rAtMouth) * smoothstep(t1);
    // +normal is −Y, so the mouth-side radius is the +normal end.
    pieces.push(aimedFrustum(r1, r0, y1 - y0, [0, (y0 + y1) / 2, z], dir, segments));
  }
  return pieces.length === 1 ? pieces[0]! : booleans.union(...pieces);
}

const SUPPORT_ARC_STEPS = 16;

type InletFoot = {
  yMouth: number;
  yRelease: number;
  yStep: number;
  yFlare: number;
  yCenter: number;
  inletOuterR: number;
  tubeOuterR: number;
  releaseTan: number;
  halfWide: number;
};

/** Outer half-width and half-height of the inlet shell at station y. */
function inletOuterSection(y: number, foot: InletFoot): { halfW: number; halfH: number } {
  const { yRelease, yStep, yFlare, yCenter, inletOuterR, tubeOuterR, releaseTan, halfWide } = foot;
  if (y <= yRelease) {
    const radius = inletOuterR + Math.max(0, yRelease - y) * releaseTan;
    return { halfW: radius, halfH: radius };
  }
  if (y <= yStep) return { halfW: inletOuterR, halfH: inletOuterR };
  if (y <= yFlare) {
    const t = (y - yStep) / Math.max(yFlare - yStep, 1e-6);
    const radius = inletOuterR + (tubeOuterR - inletOuterR) * smoothstep(t);
    return { halfW: radius, halfH: radius };
  }
  const t = Math.min(1, Math.max(0, (y - yFlare) / Math.max(yCenter - yFlare, 1e-6)));
  return { halfW: tubeOuterR + (halfWide - tubeOuterR) * t, halfH: tubeOuterR };
}

/**
 * Transverse gusset under the inlet. The top follows the tube wall; the foot
 * sits on the shared ground plane. The arc stays inside the wall, clear of the bore.
 */
function inletGusset(halfW: number, halfH: number, zCenter: number, zGround: number): Geom3 {
  const bite = Math.min(DISTRIBUTOR_FIN_BITE_MM, halfW * 0.4, halfH * 0.4);
  const rx = halfW - bite;
  const ry = halfH - bite;
  const points: [number, number][] = [
    [-halfW, zGround],
    [halfW, zGround],
    [halfW, zCenter],
  ];
  for (let i = 0; i <= SUPPORT_ARC_STEPS; i += 1) {
    const theta = -Math.PI * (i / SUPPORT_ARC_STEPS);
    points.push([rx * Math.cos(theta), zCenter + ry * Math.sin(theta)]);
  }
  points.push([-halfW, zCenter]);
  const slab = extrusions.extrudeLinear({ height: DISTRIBUTOR_FIN_THICK_MM }, primitives.polygon({ points }));
  return transforms.translate([0, DISTRIBUTOR_FIN_THICK_MM / 2, 0], transforms.rotateX(Math.PI / 2, slab));
}

/**
 * Sole and fins under the inlet, from the torus ring to short of the mouth.
 * The plate widens with the tube. Fins meet the lower wall and stop short of the bore.
 */
function inletFootSupport(foot: InletFoot, zTubeCenter: number, zGround: number): Geom3 {
  const yEnd = foot.yMouth + DISTRIBUTOR_INLET_FOOT_INSET_MM;
  const span = Math.max(foot.yCenter - yEnd, DISTRIBUTOR_FIN_PITCH_MM);
  const gaps = Math.max(1, Math.round(span / DISTRIBUTOR_FIN_PITCH_MM));
  const step = span / gaps;
  const stations: number[] = [];
  for (let i = 0; i <= gaps; i += 1) stations.push(foot.yCenter - i * step);
  const pads: Geom3[] = [];
  const fins: Geom3[] = [];
  // Crest of the tube. Stations closer to the ring centre are inside the torus,
  // where the flare is only an internal widening.
  const yCrest = foot.yCenter - foot.tubeOuterR;
  for (const y of stations) {
    const { halfW, halfH } = inletOuterSection(y, foot);
    const buried = y > yCrest;
    pads.push(
      primitives.cuboid({
        size: [2 * halfW, DISTRIBUTOR_FIN_THICK_MM, DISTRIBUTOR_SOLE_MM],
        center: [0, y, zGround + DISTRIBUTOR_SOLE_MM / 2],
      }),
    );
    // A gusset inside the ring follows the flare, crosses the bore, and the union
    // cuts a slot through the tube beside the inlet. The ring fins carry that part.
    if (!buried) {
      fins.push(transforms.translate([0, y - DISTRIBUTOR_FIN_THICK_MM / 2, 0], inletGusset(halfW, halfH, zTubeCenter, zGround)));
    }
  }
  const plate: Geom3[] = [];
  for (let i = 0; i < pads.length - 1; i += 1) plate.push(hulls.hull(pads[i]!, pads[i + 1]!));
  return booleans.union(...fins, ...plate);
}

/**
 * Thin ring on the shared foot plane, and flat radial fins from that ring up
 * to the lower half of the torus. Fins in the inlet's wedge are left out;
 * the inlet has its own sole and gussets, stopping short of the mouth.
 */
function distributorSupport(args: {
  majorR: number;
  tubeOuterR: number;
  zTubeCenter: number;
  zGround: number;
  segments: number;
  inlet: InletFoot;
}): Geom3 {
  const { majorR, tubeOuterR, zTubeCenter, zGround, segments } = args;
  const innerR = Math.max(0.5, majorR - tubeOuterR);
  const outerR = majorR + tubeOuterR;
  const plate = transforms.translate(
    [0, 0, zGround + DISTRIBUTOR_SOLE_MM / 2],
    booleans.subtract(
      primitives.cylinder({ radius: outerR, height: DISTRIBUTOR_SOLE_MM, segments }),
      primitives.cylinder({ radius: innerR, height: DISTRIBUTOR_SOLE_MM + 1, segments }),
    ),
  );
  const rPath = Math.max(tubeOuterR * 0.5, tubeOuterR - DISTRIBUTOR_FIN_BITE_MM);
  const points: [number, number][] = [
    [innerR, zGround],
    [outerR, zGround],
    [majorR + rPath, zTubeCenter],
  ];
  for (let i = 1; i <= SUPPORT_ARC_STEPS; i += 1) {
    const theta = -Math.PI * (i / SUPPORT_ARC_STEPS);
    points.push([majorR + rPath * Math.cos(theta), zTubeCenter + rPath * Math.sin(theta)]);
  }
  const slab = extrusions.extrudeLinear({ height: DISTRIBUTOR_FIN_THICK_MM }, primitives.polygon({ points }));
  const stood = transforms.translate([0, DISTRIBUTOR_FIN_THICK_MM / 2, 0], transforms.rotateX(Math.PI / 2, slab));
  const count = Math.max(8, Math.round((2 * Math.PI * majorR) / DISTRIBUTOR_FIN_PITCH_MM));
  const inletHalf = Math.asin(Math.min(0.95, (INLET_FLARE_WIDTH_MM / 2 + DISTRIBUTOR_FIN_THICK_MM) / majorR));
  const inletAngle = -Math.PI / 2;
  const fins: Geom3[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (2 * Math.PI * i) / count;
    let delta = angle - inletAngle;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    while (delta < -Math.PI) delta += 2 * Math.PI;
    if (Math.abs(delta) < inletHalf) continue;
    fins.push(transforms.rotateZ(angle, stood));
  }
  const ring = fins.length > 0 ? booleans.union(plate, ...fins) : plate;
  return booleans.union(ring, inletFootSupport(args.inlet, zTubeCenter, zGround));
}

/**
 * Fused stator + distributor: plate, underside ribs, hollow torus, and one
 * continuous orifice cone per hole. Ribs fuse into the tube wall and stop
 * there; conical contacts are a single wall, not a male/female pair.
 */
export async function buildStator(args: {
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
  const ringSegs = Math.max(24, bodySegments);
  const tubeSegs = Math.max(12, Math.min(24, Math.round(bodySegments / 2)));
  const majorR = stubR;
  // Same tube tessellation as the plenum, shrunk by the bite, so a rib ends in the
  // wall and the bore torus sits entirely inside this cutter.
  const ribClip = transforms.translate(
    [0, 0, zTubeCenter],
    primitives.torus({
      innerRadius: Math.max(boreR + 0.2, tubeOuterR - STATOR_RIB_BITE_MM),
      outerRadius: majorR,
      innerSegments: tubeSegs,
      outerSegments: ringSegs,
    }),
  );
  // Contact face at `faceSegments`; everything else stays at preview `bodySegments`.
  const plate = assembleShell(face, statorMm, "below", faceSegments);

  // Plate + ribs/rim/retainer. Ribs fuse into the tube wall and stop there.
  let body = await addMirroredStatorWalls(plate, {
    setup,
    rStatorIn,
    rStatorOut,
    face,
    wallH,
    washerMm,
    segments: bodySegments,
    ribClip,
  });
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
  // Joined solid. The bore is cut once, after the inlet, cones, and foot.
  const plenum = transforms.translate([0, 0, zTubeCenter], outer);
  // Ribs already stop inside the wall, so this union fuses them without crossing the bore.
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
  // Kept so the inlet, which is unioned afterwards, cannot fill these openings back in.
  const airways: Geom3[] = [];
  // Full cone walls. Restored after the inlet passage is cut. The ring bore is removed once, at the end.
  const coneWalls: Geom3[] = [];
  // Slightly inside the cone wall. The inlet is cut to this so it overlaps the wall and fuses, without covering the cone.
  const coneBites: Geom3[] = [];

  for (let i = 0; i < Math.max(setup.nOrifices, 0); i += 1) {
    const theta = orificeTheta(i, setup.nOrifices);
    const x = stubR * Math.cos(theta);
    const y = stubR * Math.sin(theta);
    // One common cone wall from the tube through the plate (no separate seat sleeve).
    const frustum = verticalFrustum(x, y, zConeBot, zConeTop, rConeBot, rConeTop, coneSegs);
    coneWalls.push(frustum);
    body = booleans.union(body, frustum);
    const airway = verticalFrustum(x, y, zTubeCenter, zRef + marginInner, rAirBot, Math.max(rAirTop, holeR), coneSegs);
    airways.push(airway);
    coneBites.push(
      verticalFrustum(x, y, zConeBot - 0.4, zConeTop, Math.max(0.2, rConeBot - 0.35), Math.max(0.2, rConeTop - 0.35), coneSegs),
    );
    body = booleans.subtract(body, airway);
    await yieldToUi();
  }

  const inletLen = distributorInletLenMm(setup);
  const inletDir: [number, number, number] = [0, -1, 0];
  const yCenter = -majorR;
  const ySolidStop = yCenter + 0.2;
  const inletBoreR = Math.max(DISTRIBUTOR_INLET_BORE_MM / 2, boreR);
  const inletOuterR = inletBoreR + DISTRIBUTOR_WALL_MM;
  // The enlarged socket eases down to the torus diameter across the neck, then the
  // flare widens across the ring. The blend is tangent at both ends, so the wall
  // has no square corner there. The torus-sized shell still runs into the torus.
  const { yMouth, yStep } = inletSocket(setup);
  const yFlare = yStep + INLET_NECK_MM;
  const yLargeIntoNeck = yStep + 0.15;
  const yNeckIntoLarge = yFlare - 0.15;
  const atInlet = (y: number): [number, number, number] => [0, y, zTubeCenter];
  // The socket fits the adaptor until `INLET_RELEASE_MM` short of the mouth, then both
  // the bore and the outer wall open at `INLET_RELEASE_DEG` so the wall stays the same thickness.
  const release = Math.min(INLET_RELEASE_MM, Math.max(0.8, yStep - yMouth - 3));
  const yRelease = yMouth + release;
  const releaseTan = Math.tan((INLET_RELEASE_DEG * Math.PI) / 180);
  const yShellJoin = yRelease - 0.25;
  const inletShell = booleans.union(
    aimedCylinder(inletOuterR, yLargeIntoNeck - yShellJoin, atInlet((yShellJoin + yLargeIntoNeck) / 2), inletDir, tubeSegs),
    aimedFrustum(
      inletOuterR,
      inletOuterR + release * releaseTan,
      release,
      atInlet((yMouth + yRelease) / 2),
      inletDir,
      tubeSegs,
    ),
  );
  const neckShell = aimedCylinder(tubeOuterR, ySolidStop - yNeckIntoLarge, atInlet((yNeckIntoLarge + ySolidStop) / 2), inletDir, tubeSegs);
  const blendShell = inletBlend(inletOuterR, tubeOuterR, yStep, yFlare, zTubeCenter, tubeSegs);
  const blendBore = inletBlend(inletBoreR, boreR, yStep, yFlare, zTubeCenter, tubeSegs);
  const flare = inletFlare({
    yFlare,
    yCenter,
    tubeOuterR,
    boreR,
    majorR,
    z: zTubeCenter,
    segments: Math.max(tubeSegs, 24),
  });
  // Enlarged bore stops where the blend starts. The torus-sized bore runs on from the flare.
  const yLargeBoreStop = yStep + 0.12;
  const yLargeBoreFree = yMouth - 0.5;
  const yBoreStop = yCenter + Math.min(0.8, boreR * 0.3);
  const yBoreFree = yLargeBoreStop - 0.35;
  const mouthBoreR = inletBoreR + release * releaseTan;
  let inletSolid = booleans.subtract(
    booleans.union(inletShell, blendShell, neckShell, flare.shell),
    booleans.union(
      blendBore,
      aimedCylinder(inletBoreR, yLargeBoreStop - yLargeBoreFree, atInlet((yLargeBoreFree + yLargeBoreStop) / 2), inletDir, tubeSegs),
      aimedFrustum(inletBoreR, mouthBoreR, release, atInlet((yMouth + yRelease) / 2), inletDir, tubeSegs),
      aimedCylinder(mouthBoreR, 0.7, atInlet(yMouth - 0.15), inletDir, tubeSegs),
      aimedCylinder(boreR, yBoreStop - yBoreFree, atInlet((yBoreFree + yBoreStop) / 2), inletDir, tubeSegs),
      flare.bore,
    ),
  );
  // The wide flare would otherwise cover the cones beside the inlet. Stop it inside each cone wall.
  if (coneBites.length > 0) {
    inletSolid = booleans.subtract(inletSolid, coneBites.length === 1 ? coneBites[0]! : booleans.union(...coneBites));
  }
  body = booleans.union(body, inletSolid);
  // The inlet is hollow, but the torus wall still spans the mouth. Cut the passage through the whole part.
  const passage = booleans.union(
    aimedCylinder(boreR, yBoreStop - yBoreFree, atInlet((yBoreFree + yBoreStop) / 2), inletDir, tubeSegs),
    flare.bore,
  );
  body = booleans.subtract(body, passage);
  // That cut nicks the cones beside the mouth. Put their walls back, but not the part that hangs into the passage.
  if (coneWalls.length > 0) {
    const walls = coneWalls.length === 1 ? coneWalls[0]! : booleans.union(...coneWalls);
    const clearOfMouth = booleans.union(
      aimedCylinder(boreR + 0.4, yBoreStop - yBoreFree, atInlet((yBoreFree + yBoreStop) / 2), inletDir, tubeSegs),
      flare.boreClear,
    );
    body = booleans.union(body, booleans.subtract(walls, clearOfMouth));
  }
  if (airways.length > 0) body = booleans.subtract(body, airways.length === 1 ? airways[0]! : booleans.union(...airways));
  await yieldToUi();

  // The inlet underside is 1 mm below the torus. The ring and the adaptor feet
  // share a plane `SUPPORT_DROP_MM` below that. Radial fins bridge the ring to the tube,
  // and the same sole runs on under the inlet to the mouth.
  const zGround = zTubeCenter - inletOuterR - SUPPORT_DROP_MM;
  body = booleans.union(
    body,
    distributorSupport({
      majorR,
      tubeOuterR,
      zTubeCenter,
      zGround,
      segments: ringSegs,
      inlet: {
        yMouth,
        yRelease,
        yStep,
        yFlare,
        yCenter,
        inletOuterR,
        tubeOuterR,
        releaseTan,
        halfWide: inletFlareHalfWidth(yFlare, yCenter, tubeOuterR, majorR),
      },
    }),
  );
  await yieldToUi();

  const rCap = rOuter + STATOR_OUTER_OVERHANG_MM + inletLen + tubeOuterR + 10;
  body = booleans.subtract(body, aboveStatorFace(face, rCap, bodySegments));
  await yieldToUi();

  // Hollow the ring after the inlet, cones, and foot are joined.
  body = booleans.subtract(body, boreCut);
  await yieldToUi();

  return body;
}

export type DistributorHalves = {
  /** Plate, ribs, cones, and everything on or above the torus centre. */
  upper: Geom3;
  /** Fins, sole, and everything on or below the torus centre. */
  lower: Geom3;
};

/**
 * Cut a fused stator/distributor on the XY plane through the torus centre.
 * Each half keeps the face on that plane, so the two prints meet when stacked.
 */
export function cutDistributorHalves(solid: Geom3, zCut: number): DistributorHalves {
  const bounds = measurements.measureBoundingBox(solid);
  const pad = 2;
  const x0 = bounds[0][0] - pad;
  const x1 = bounds[1][0] + pad;
  const y0 = bounds[0][1] - pad;
  const y1 = bounds[1][1] + pad;
  const slab = (z0: number, z1: number) =>
    primitives.cuboid({
      size: [x1 - x0, y1 - y0, Math.max(z1 - z0, 0.05)],
      center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
    });
  return {
    upper: booleans.intersect(solid, slab(zCut, bounds[1][2] + pad)),
    lower: booleans.intersect(solid, slab(bounds[0][2] - pad, zCut)),
  };
}

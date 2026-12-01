/**
 * Bleed on the adaptor's straight mouth.
 *
 * A boss on the top (clear of the flat bottom) has a cone seat opening into the bore.
 * The printed plug carries a plain M3 nut. The printed cap bayonets onto the boss.
 * An M3×16 socket-head screw drops through the cap and threads into that nut.
 * Clockwise, viewed from above, climbs the nut and lifts the plug off the seat.
 * The thread holds it there. Backing the screw off lets the plug fall shut.
 *
 * Hardware, not printed: one M3×16 socket-head cap screw and one plain M3 nut.
 * The nut slides into the plug before the plug goes into the boss. The screw
 * goes in last, from the top, after the cap is locked.
 */
import { booleans, primitives, transforms } from "@jscad/modeling";
import type { Geom3 } from "@jscad/modeling/src/geometries/types";
import type { Setup } from "../physics";
import {
  ADAPTOR_FIT_RADIAL_MM,
  ADAPTOR_MOUTH_ID_MM,
  ADAPTOR_MOUTH_STRAIGHT_MM,
  ADAPTOR_TAPER_MM,
  ADAPTOR_WALL_MM,
  BLEED_CONE_HALF_DEG,
  BLEED_LIFT_MM,
  BLEED_THROAT_MM,
} from "./dimensions";
import { aimedCylinder, verticalFrustum } from "./shape";
import { inletSocket } from "./stator";

const NUT_FLATS_MM = 5.5;
const NUT_THICK_MM = 2.4;
const NUT_POCKET_FLATS_MM = NUT_FLATS_MM + 0.4;
const NUT_POCKET_THICK_MM = NUT_THICK_MM + 0.4;
const SCREW_HOLE_R = 1.8;

/** Plug is drawn this far off the seat so the two printed solids do not occupy the same space. */
const SHOWN_LIFT_MM = 0.15;

const SEAT_R0 = 3.25;
const SEAT_R1 = 4.75;
const BOSS_R = 10;
const WELL = 11.2;
const STEM = 10.4;
const STEM_LEN = 14;
const BOSS_ABOVE_CONE = STEM_LEN + BLEED_LIFT_MM + 2;
const CAP_ROOF = 3.2;
const CAP_SKIRT = 8;
const LUG_W = 6;
const LUG_H = 2.4;
const LUG_OUT = 2.2;

export type AdaptorMouth = {
  zLarge: number;
  yMouth: number;
  yBell: number;
  yEnd: number;
  largeBoreR: number;
  largeOuterR: number;
  fitR: number;
};

/** Straight-mouth frame shared by the adaptor tube and the bleed. */
export function adaptorMouthFrame(setup: Setup): AdaptorMouth {
  const socket = inletSocket(setup);
  const largeBoreR = ADAPTOR_MOUTH_ID_MM / 2;
  const largeOuterR = largeBoreR + ADAPTOR_WALL_MM;
  const fitR = socket.inletBoreR - ADAPTOR_FIT_RADIAL_MM;
  const yBell = socket.yMouth - ADAPTOR_TAPER_MM;
  return {
    zLarge: socket.z + (largeOuterR - fitR),
    yMouth: socket.yMouth,
    yBell,
    yEnd: yBell - ADAPTOR_MOUTH_STRAIGHT_MM,
    largeBoreR,
    largeOuterR,
    fitR,
  };
}

type BleedStation = AdaptorMouth & {
  y: number;
  zCrown: number;
  zCone0: number;
  zCone1: number;
  coneH: number;
  zBossTop: number;
  halfRad: number;
};

function station(setup: Setup): BleedStation {
  const mouth = adaptorMouthFrame(setup);
  const halfRad = (BLEED_CONE_HALF_DEG * Math.PI) / 180;
  const coneH = (SEAT_R1 - SEAT_R0) / Math.tan(halfRad);
  const zCrown = mouth.zLarge + mouth.largeOuterR;
  const zCone0 = zCrown;
  const zCone1 = zCrown + coneH;
  return {
    ...mouth,
    y: (mouth.yEnd + mouth.yBell) / 2,
    zCrown,
    zCone0,
    zCone1,
    coneH,
    zBossTop: zCone1 + BOSS_ABOVE_CONE,
    halfRad,
  };
}

function zCyl(radius: number, z0: number, z1: number, x: number, y: number, segments: number): Geom3 {
  return verticalFrustum(x, y, z0, z1, radius, radius, segments);
}

/** Hex prism. Across-flats is the width between parallel faces. A flat faces ±Y. */
function hexPrism(acrossFlats: number, height: number, center: [number, number, number]): Geom3 {
  const radius = acrossFlats / 2 / Math.cos(Math.PI / 6);
  // A 6-gon starts with a vertex on +X, so a flat already faces ±Y, the direction the slot is wide in.
  const prism = primitives.cylinder({ height, radius, segments: 6, center: [0, 0, 0] });
  return transforms.translate(center, prism);
}

/** Box centered on a radial line of the boss. Angle 0 points toward +Y. */
function radialBox(
  yBoss: number,
  angle: number,
  r0: number,
  r1: number,
  width: number,
  z0: number,
  z1: number,
): Geom3 {
  const box = primitives.cuboid({
    center: [0, yBoss + (r0 + r1) / 2, (z0 + z1) / 2],
    size: [width, Math.abs(r1 - r0), Math.abs(z1 - z0)],
  });
  return transforms.translate([0, yBoss, 0], transforms.rotateZ(angle, transforms.translate([0, -yBoss, 0], box)));
}

/** Union the boss and lugs, then cut the seat, the square well, and the side vents. */
export function attachBleed(body: Geom3, setup: Setup, segments: number): Geom3 {
  const s = station(setup);
  const segs = Math.max(48, segments);
  const throatR = BLEED_THROAT_MM / 2;
  const zRoot = s.zLarge + s.largeBoreR - 0.6;
  const boss = zCyl(BOSS_R, zRoot, s.zBossTop, 0, s.y, segs);
  const borePatch = aimedCylinder(s.largeBoreR, 22, [0, s.y, s.zLarge], [0, 1, 0], segs);
  const throat = zCyl(throatR, s.zLarge + s.largeBoreR - 1.2, s.zCone0 + 0.25, 0, s.y, segs);
  const cone = verticalFrustum(0, s.y, s.zCone0, s.zCone1, SEAT_R0, SEAT_R1, segs);
  const well = primitives.cuboid({
    center: [0, s.y, (s.zCone1 + s.zBossTop + 1) / 2],
    size: [WELL, WELL, s.zBossTop + 1 - s.zCone1],
  });
  const zWin = s.zCone1 + 3.2;
  const windows = aimedCylinder(2.3, BOSS_R * 2 + 8, [0, s.y, zWin], [1, 0, 0], segs);
  const cuts = booleans.union(borePatch, throat, cone, well, windows);
  return booleans.subtract(booleans.union(body, boss, lugPair(s)), cuts);
}

function lugPair(s: BleedStation): Geom3 {
  const z0 = s.zBossTop - 1 - LUG_H;
  const z1 = s.zBossTop - 1;
  const mk = (angle: number) => radialBox(s.y, angle, BOSS_R - 0.4, BOSS_R + LUG_OUT - 0.15, LUG_W, z0, z1);
  return booleans.union(mk(0), mk(Math.PI));
}

/** Cone plug, shown just off the seat. The nut pocket is the side slot near the top. */
export function buildBleedPlug(setup: Setup, segments: number): Geom3 {
  const s = station(setup);
  const segs = Math.max(48, segments);
  const lift = SHOWN_LIFT_MM;
  const tip = 0.35;
  const z0 = s.zCone0 + lift + tip;
  const z1 = s.zCone1 + lift;
  const r0 = SEAT_R0 + tip * Math.tan(s.halfRad);
  const cone = verticalFrustum(0, s.y, z0, z1, r0, SEAT_R1, segs);
  const stemTop = z1 + STEM_LEN;
  // Stay above the cone mouth. The square stem is wider than the seat, so it must not descend into the ledge.
  const stemBot = s.zCone1 + lift * 0.5;
  const stem = primitives.cuboid({
    center: [0, s.y, (stemBot + stemTop) / 2],
    size: [STEM, STEM, stemTop - stemBot],
  });
  const nutTop = stemTop - 1.3;
  const nutBot = nutTop - NUT_POCKET_THICK_MM;
  const nutCenterZ = (nutTop + nutBot) / 2;
  const nut = hexPrism(NUT_POCKET_FLATS_MM, NUT_POCKET_THICK_MM, [0, s.y, nutCenterZ]);
  const slot = primitives.cuboid({
    center: [STEM / 4 + 0.4, s.y, nutCenterZ],
    size: [STEM / 2 + 1.2, NUT_POCKET_FLATS_MM, NUT_POCKET_THICK_MM],
  });
  const screw = zCyl(SCREW_HOLE_R, nutBot - 8, stemTop + 0.4, 0, s.y, 24);
  return booleans.subtract(booleans.union(cone, stem), booleans.union(nut, slot, screw));
}

/** Bayonet cap. The screw head bears on the roof; the hole below it is clearance only. */
export function buildBleedCap(setup: Setup, segments: number): Geom3 {
  const s = station(setup);
  const segs = Math.max(48, segments);
  const outerR = BOSS_R + LUG_OUT + 2.2;
  const innerR = BOSS_R + 0.5;
  const zTop = s.zBossTop + CAP_ROOF;
  const zSkirt = s.zBossTop - CAP_SKIRT;
  const shell = booleans.subtract(
    zCyl(outerR, zSkirt, zTop, 0, s.y, segs),
    zCyl(innerR, zSkirt - 0.4, s.zBossTop, 0, s.y, segs),
  );
  const zLug0 = s.zBossTop - 1 - LUG_H;
  const zLug1 = s.zBossTop - 1;
  const angles = [0, 15, 30, 40].flatMap((deg) => [deg, deg + 180].map((d) => (d * Math.PI) / 180));
  const groove = angles.map((angle) =>
    radialBox(s.y, angle, BOSS_R - 0.3, BOSS_R + LUG_OUT + 0.9, LUG_W + 2, zLug0 - 0.55, zLug1 + 0.55),
  );
  const entries = [40, 220].map((deg) =>
    radialBox(s.y, (deg * Math.PI) / 180, BOSS_R - 0.3, BOSS_R + LUG_OUT + 0.9, LUG_W + 2, zSkirt - 0.2, zLug1 + 0.55),
  );
  const stops = [-36, 144].map((deg) =>
    radialBox(s.y, (deg * Math.PI) / 180, BOSS_R + 0.4, BOSS_R + LUG_OUT + 0.4, 2.2, zLug0 + 0.25, zLug1 - 0.25),
  );
  const screw = zCyl(SCREW_HOLE_R, s.zBossTop - 0.6, zTop + 0.4, 0, s.y, 24);
  const opened = booleans.subtract(shell, booleans.union(...groove, ...entries, screw));
  return booleans.union(opened, ...stops);
}


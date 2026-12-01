/**
 * Adjustable bleed on the adaptor's reduced straight run.
 *
 * Physical role
 * -------------
 * The adaptor carries supply air from the large mouth into the distributor.
 * This bleed is a side branch from that bore to atmosphere, upstream of the
 * stator. Opening it dumps part of the supply, so plenum pressure falls
 * without touching the pump. It is in parallel with the bearing, not a
 * throttle in the main passage.
 *
 * On the Small prototype the bearing uses about 15 L/min at only ~0.003 bar.
 * A hole of a few millimetres passes a similar flow. A sub-millimetre needle
 * passes well under 1 L/min here, so it would not be a useful setting. The
 * throat (`BLEED_THROAT_MM`, 5.5 mm) is the full-open stop. Smaller settings
 * come from the cone gap, not from a finer hole.
 *
 * Air path
 * --------
 * Shut: the plug cone is seated. The only route out of the bore is the
 * distributor.
 * Open: bore → throat through the tube wall → annular gap around the lifted
 * cone → square well → two round windows on the ±X sides of the boss →
 * atmosphere. The windows are larger than the throat, so they do not set
 * the rate. At a small lift the cone gap is the restrictor. Near full lift
 * the throat is smaller than that gap and takes over.
 *
 * Cone gap. Half-angle α = `BLEED_CONE_HALF_DEG` (20°). An axial lift h opens
 * a gap h·sin(α) normal to the seat. The flow area is about π·D·h·sin(α),
 * with D the local seat diameter (between Ø6.5 and Ø9.5). Full travel is
 * `BLEED_LIFT_MM` (4 mm).
 *
 * Why this arrangement
 * --------------------
 * The boss stands on the crown of the reduced straight run (+Z). The adaptor's
 * flat generators are the bottom (−Z); a boss there would stop the part sitting
 * flat. That run is a constant Ø28.8/Ø30.8 tube, so the boss does not land on
 * the taper or on the neck that opens to Ø32.8.
 *
 * A sleeve around that tube cannot be the valve. A sleeve that will
 * turn needs ~0.2 mm of clearance, and the leak around that whole
 * circumference is far larger than the bearing flow, so it cannot shut.
 * The seal is a small cone instead. The running clearance is only the
 * square stem in the square well (0.4 mm per side), which is a guide, not
 * the seal.
 *
 * The plug must not spin when the screw turns, or the nut would turn with
 * it and the lift would not change. The stem is square and the well is
 * square, so the plug can only slide on Z. The nut sits in a hex pocket in
 * the stem, flats facing the side slot, so the nut itself cannot rotate
 * either. The screw head is above the cap, where a hex key can reach it.
 * The cap's centre hole is clearance only. The head bears on the roof.
 *
 * Kinematics, viewed from above (right-hand M3):
 *   Clockwise advances the screw downward. The head is stopped by the cap,
 *   so the nut climbs the screw and the plug lifts. That OPENS the bleed.
 *   This is the opposite of a faucet, where clockwise pushes a washer shut.
 *   The thread holds the plug up. Air force on the seat is negligible at
 *   the design pressure (a few millinewtons), so the thread, not the
 *   pressure, keeps the setting.
 *   Counter-clockwise walks the nut down. Gravity also pulls the plug onto
 *   the seat, because the boss is on top. Press the key down while closing
 *   so the head stays on the roof; otherwise the screw backs out and the
 *   plug stays where it is. Once the plug is seated, more counter-clockwise
 *   only lifts the head off the cap. The plug remains shut.
 *
 * `SHOWN_LIFT_MM` (0.15 mm) is not an operating point. The plug solid is
 * drawn that far off the seat so it does not occupy the same volume as the
 * adaptor. Seating it is the last of the counter-clockwise travel, with the
 * hex key pressed down so the head stays on the cap.
 *
 * Hardware, not printed: one M3×`BLEED_SCREW_LENGTH_MM` socket-head cap
 * screw and one plain M3 nut (5.5 mm across flats, 2.4 mm thick). The 16 mm
 * length still has thread in the nut at both ends of the 4 mm travel, and
 * the hole under the nut is long enough for the tip when the plug is up.
 *
 * Assembly
 * --------
 * 1. Slide the nut into the plug's +X slot until it sits in the hex.
 * 2. Drop the plug into the boss, cone down. The square stem fits the well
 *    in one orientation. The cone (Ø9.5) passes the square well (11.2 mm).
 * 3. Set the cap on with its entry slots over the lugs (40° from the locked
 *    position), push down, and turn toward the lugs until the stop.
 * 4. Insert the screw from the top and catch the nut.
 *
 * Coordinates are the adaptor's: Z up, the tube runs along −Y, and the large
 * end is the more negative Y. The boss axis is vertical through the middle
 * of the reduced straight run.
 */
import { booleans, primitives, transforms } from "@jscad/modeling";
import type { Geom3 } from "@jscad/modeling/src/geometries/types";
import type { Setup } from "../physics";
import {
  ADAPTOR_BODY_ID_MM,
  ADAPTOR_BODY_STRAIGHT_MM,
  ADAPTOR_FIT_RADIAL_MM,
  ADAPTOR_MOUTH_ID_MM,
  ADAPTOR_MOUTH_STRAIGHT_MM,
  ADAPTOR_NECK_MM,
  ADAPTOR_STUB_MM,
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

/**
 * Axial gap between the drawn plug and the seat (mm).
 * Keeps the two solids from occupying the same volume. The plug reaches the
 * seat by the counter-clockwise travel, not by this offset.
 */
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
  /** Centre height of the reduced straight run. */
  zBody: number;
  /** Centre height of the Ø32.8 mouth. */
  zLarge: number;
  yMouth: number;
  /** End of the straight spigot outside the distributor, start of the taper. */
  yStub: number;
  /** End of the eccentric taper, start of the reduced straight run. */
  yBell: number;
  /** End of the reduced straight run, start of the expanding neck. */
  yNeck: number;
  /** End of the neck, start of the Ø32.8 straight mouth. */
  yLip: number;
  /** Open end of the Ø32.8 mouth. */
  yEnd: number;
  bodyBoreR: number;
  bodyOuterR: number;
  largeBoreR: number;
  largeOuterR: number;
  fitR: number;
};

/**
 * Frame of the adaptor beyond the spigot. The eccentric taper opens to the
 * reduced straight run, a neck opens that to the mouth, and every circle shares
 * the spigot's bottom tangent so the piece sits flat. The bleed boss is placed
 * from the reduced run, where the diameter is constant.
 */
export function adaptorMouthFrame(setup: Setup): AdaptorMouth {
  const socket = inletSocket(setup);
  const bodyBoreR = ADAPTOR_BODY_ID_MM / 2;
  const bodyOuterR = bodyBoreR + ADAPTOR_WALL_MM;
  const largeBoreR = ADAPTOR_MOUTH_ID_MM / 2;
  const largeOuterR = largeBoreR + ADAPTOR_WALL_MM;
  const fitR = socket.inletBoreR - ADAPTOR_FIT_RADIAL_MM;
  const yStub = socket.yMouth - ADAPTOR_STUB_MM;
  const yBell = yStub - ADAPTOR_TAPER_MM;
  const yNeck = yBell - ADAPTOR_BODY_STRAIGHT_MM;
  const yLip = yNeck - ADAPTOR_NECK_MM;
  const bottom = socket.z - fitR;
  return {
    zBody: bottom + bodyOuterR,
    zLarge: bottom + largeOuterR,
    yMouth: socket.yMouth,
    yStub,
    yBell,
    yNeck,
    yLip,
    yEnd: yLip - ADAPTOR_MOUTH_STRAIGHT_MM,
    bodyBoreR,
    bodyOuterR,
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

/** Boss axis at mid-length of the reduced straight run, cone starting on its crown. */
function station(setup: Setup): BleedStation {
  const mouth = adaptorMouthFrame(setup);
  const halfRad = (BLEED_CONE_HALF_DEG * Math.PI) / 180;
  const coneH = (SEAT_R1 - SEAT_R0) / Math.tan(halfRad);
  const zCrown = mouth.zBody + mouth.bodyOuterR;
  const zCone0 = zCrown;
  const zCone1 = zCrown + coneH;
  return {
    ...mouth,
    y: (mouth.yNeck + mouth.yBell) / 2,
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

/**
 * Add the bleed boss to the finished adaptor tube.
 *
 * The boss blank is a vertical cylinder rooted through the 1 mm wall and a
 * little into the bore, then `borePatch` cuts the Ø28.8 passage back out so
 * the supply path is not blocked. Above the crown: a Ø5.5 throat, the 20°
 * cone seat (small end down), a square well the plug drops into, and a
 * horizontal ±X window pair just above the seat. Lugs for the cap sit under
 * the top rim, on ±Y, so the windows do not cut them.
 */
export function attachBleed(body: Geom3, setup: Setup, segments: number): Geom3 {
  const s = station(setup);
  const segs = Math.max(48, segments);
  const throatR = BLEED_THROAT_MM / 2;
  const zRoot = s.zBody + s.bodyBoreR - 0.6;
  const boss = zCyl(BOSS_R, zRoot, s.zBossTop, 0, s.y, segs);
  const borePatch = aimedCylinder(s.bodyBoreR, 22, [0, s.y, s.zBody], [0, 1, 0], segs);
  const throat = zCyl(throatR, s.zBody + s.bodyBoreR - 1.2, s.zCone0 + 0.25, 0, s.y, segs);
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

/**
 * Printed plug: cone, square stem, and the captive M3 nut.
 *
 * The cone matches the seat and is drawn `SHOWN_LIFT_MM` above it. The tip is
 * truncated so it cannot land in the throat before the cone faces meet; a
 * ledge in the seat (throat Ø5.5, cone starting at Ø6.5) is the same guard.
 * The stem starts above that ledge. It is wider than the seat, so if it
 * descended into the cone mouth it would embed in the boss.
 *
 * The nut pocket is a hex with flats facing ±Y and a slot out the +X face.
 * The screw hole is Ø3.6 through the top of the stem, through the nut, and
 * 8 mm below it for the screw tip at full lift. Nothing here is threaded in
 * resin. The metal nut is the thread.
 */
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

/**
 * Printed cap. It does not meter the air. It gives the screw head a fixed seat
 * and keeps that seat on the boss while the plug climbs the screw.
 *
 * The skirt clears the boss by 0.5 mm radially. Two lugs on the boss are drawn
 * locked, at 0° and 180° (local +Y and −Y). The skirt is cut with entry slots
 * 40° away and a short chain of pockets between the slot and the lug, which is
 * the quarter-turn the cap travels. Stops just past the locked angle keep it
 * from spinning on around and falling off the other way. Turn back to the
 * entry slots to take it off.
 *
 * The roof hole is Ø3.6, a clearance fit on an M3 screw. The head bears on the
 * top face of the roof. There is no thread in the cap.
 */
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


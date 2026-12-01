/**
 * Eccentric adaptor that slips into the distributor inlet.
 * Both ends are tangent to the same bottom plane, so that side is straight
 * and the piece can lie on it. The flare grows upward, outside the plate.
 */
import { booleans, extrusions, hulls, primitives, transforms } from "@jscad/modeling";
import type { Geom3 } from "@jscad/modeling/src/geometries/types";
import type { Setup } from "../physics";
import { attachBleed, adaptorMouthFrame } from "./bleed";
import {
  ADAPTOR_FIN_BITE_MM,
  ADAPTOR_FIN_PITCH_MM,
  ADAPTOR_FIN_REACH_MM,
  ADAPTOR_FIN_THICK_MM,
  ADAPTOR_SPIGOT_MM,
  ADAPTOR_WALL_MM,
  DISTRIBUTOR_WALL_MM,
} from "./dimensions";
import { aimedCylinder } from "./shape";
import { inletSocket } from "./stator";

/**
 * Spigot length that stays inside the enlarged inlet socket, short of the step down to the torus bore.
 */
function adaptorSpigotLenMm(socketMm: number): number {
  const room = socketMm - 0.4;
  if (room < 1) return Math.max(0.4, socketMm * 0.6);
  return Math.min(ADAPTOR_SPIGOT_MM, room);
}

/**
 * Separate adaptor. A round spigot slips into the inlet. Beyond the rim an
 * eccentric taper opens to `ADAPTOR_MOUTH_ID_MM`, then a straight run of
 * `ADAPTOR_MOUTH_STRAIGHT_MM` continues that bore. Both cylinders are tangent
 * to the same bottom plane (−Z), so that side is straight and the piece can
 * lie on it. The flare grows upward, outside the plate.
 *
 * After the tube is closed, `attachBleed` adds the vent boss on the crown of
 * that straight run. The boss, the plug, and the cap are one mechanism;
 * `bleed.ts` describes the air path and how the screw sets it.
 */
export function buildAdaptor(setup: Setup, segments: number): Geom3 {
  const socket = inletSocket(setup);
  const mouth = adaptorMouthFrame(setup);
  const wall = ADAPTOR_WALL_MM;
  const { fitR, largeBoreR, largeOuterR, zLarge, yMouth, yBell, yEnd } = mouth;
  const smallBoreR = fitR - wall;
  const z = socket.z;
  const segs = Math.max(48, segments);
  const dir: [number, number, number] = [0, -1, 0];
  const spigotLen = adaptorSpigotLenMm(socket.yStep - yMouth);
  const yTip = yMouth + spigotLen;
  const span = (r: number, y0: number, y1: number, zc: number) =>
    aimedCylinder(r, Math.abs(y1 - y0), [0, (y0 + y1) / 2, zc], dir, segs);

  // Spigot stays a true cylinder inside the inlet. The hull starts at the rim, so the
  // flare cannot swell the inserted length and meet the inlet wall. The large cylinder
  // continues past the taper as the straight mouth.
  const spigot = span(fitR, yTip, yMouth - 0.2, z);
  const taper = hulls.hull(
    span(fitR, yMouth - 0.35, yMouth - 0.05, z),
    span(largeOuterR, yEnd, yBell + 0.4, zLarge),
  );
  const shell = booleans.union(spigot, taper);
  // Bore is a union, not one hull: hulling the large mouth back to the spigot tip would cone the spigot open.
  const boreSpigot = span(smallBoreR, yTip + 0.45, yMouth - 0.25, z);
  const boreTaper = hulls.hull(
    span(smallBoreR, yMouth - 0.4, yMouth - 0.05, z),
    span(largeBoreR, yEnd - 0.5, yBell + 0.2, zLarge),
  );
  const tube = booleans.subtract(shell, booleans.union(boreSpigot, boreTaper));
  // Triangular fins on the lower sides, outside the inlet. The spigot stays a plain cylinder.
  // Ground is the distributor's underside: the inlet skin, below the adaptor's own tangent.
  const zGround = z - socket.inletBoreR - DISTRIBUTOR_WALL_MM;
  const withFeet = booleans.union(tube, adaptorFins({ yMouth, yBell, yEnd, fitR, largeOuterR, zBottom: z - fitR, zGround }));
  // Boss is on the finished tube so the main bore already exists and can be
  // re-opened where the boss root dips into it. Mechanism: bleed.ts.
  return attachBleed(withFeet, setup, segs);
}

/**
 * Outer radius at station y. Both ends of the eccentric tube are tangent to the
 * same bottom plane, so a station between them is the circle interpolated between
 * those two radii.
 */
function adaptorOuterRadiusAt(y: number, yMouth: number, yBell: number, fitR: number, largeOuterR: number): number {
  if (y <= yBell) return largeOuterR;
  const span = yMouth - yBell;
  const t = span <= 0 ? 1 : Math.min(1, Math.max(0, (yMouth - y) / span));
  return fitR + t * (largeOuterR - fitR);
}

/**
 * One straight triangular plate. The vertical edge is the side of the tube,
 * bitten into the wall; the base lies on the ground and reaches outward.
 * Sign +1 is the +X side, −1 the −X side.
 */
function sideFin(y: number, radius: number, zBottom: number, zGround: number, sign: 1 | -1): Geom3 {
  const zSide = zBottom + radius;
  const xWall = sign * (radius - ADAPTOR_FIN_BITE_MM);
  const xOuter = sign * (radius + ADAPTOR_FIN_REACH_MM);
  const points: [number, number][] =
    sign > 0
      ? [
          [xWall, zGround],
          [xOuter, zGround],
          [xWall, zSide],
        ]
      : [
          [xOuter, zGround],
          [xWall, zGround],
          [xWall, zSide],
        ];
  const slab = extrusions.extrudeLinear({ height: ADAPTOR_FIN_THICK_MM }, primitives.polygon({ points }));
  // Extrusion is along +Z. Rotate so that axis lies along Y and the polygon's Y becomes Z.
  const stood = transforms.rotateX(Math.PI / 2, slab);
  return transforms.translate([0, y + ADAPTOR_FIN_THICK_MM / 2, 0], stood);
}

/**
 * Fins on both sides of the lower half, spaced along the tube outside the inlet.
 * Every base ends on the distributor underside, so the adaptor meets the same ground.
 */
function adaptorFins(args: {
  yMouth: number;
  yBell: number;
  yEnd: number;
  fitR: number;
  largeOuterR: number;
  zBottom: number;
  zGround: number;
}): Geom3 {
  const { yMouth, yBell, yEnd, fitR, largeOuterR, zBottom, zGround } = args;
  const margin = ADAPTOR_FIN_THICK_MM / 2 + 0.4;
  const y0 = yMouth - margin;
  const y1 = yEnd + margin;
  const span = y0 - y1;
  const gaps = Math.max(1, Math.round(span / ADAPTOR_FIN_PITCH_MM));
  const step = span / gaps;
  const fins: Geom3[] = [];
  for (let i = 0; i <= gaps; i += 1) {
    const y = y0 - i * step;
    const radius = adaptorOuterRadiusAt(y, yMouth, yBell, fitR, largeOuterR);
    fins.push(sideFin(y, radius, zBottom, zGround, 1));
    fins.push(sideFin(y, radius, zBottom, zGround, -1));
  }
  return booleans.union(fins);
}

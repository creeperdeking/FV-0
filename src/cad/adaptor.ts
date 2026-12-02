/**
 * Eccentric adaptor that slips into the distributor inlet.
 * Both ends are tangent to the same bottom plane, so that side is straight
 * and the piece can lie on it. The flare grows upward, outside the plate.
 */
import { booleans, extrusions, hulls, primitives, transforms } from "@jscad/modeling";
import type { Geom3 } from "@jscad/modeling/src/geometries/types";
import type { Setup } from "../physics";
import {
  ADAPTOR_FIN_BITE_MM,
  ADAPTOR_FIN_PITCH_MM,
  ADAPTOR_FIN_PLATE_MM,
  ADAPTOR_FIN_REACH_MM,
  ADAPTOR_FIN_THICK_MM,
  ADAPTOR_FIT_RADIAL_MM,
  ADAPTOR_MOUTH_ID_MM,
  ADAPTOR_MOUTH_RELEASE_DEG,
  ADAPTOR_MOUTH_RELEASE_MM,
  ADAPTOR_MOUTH_STRAIGHT_MM,
  ADAPTOR_SPIGOT_MM,
  ADAPTOR_STUB_MM,
  ADAPTOR_TAPER_MM,
  ADAPTOR_WALL_MM,
  DISTRIBUTOR_WALL_MM,
  SUPPORT_DROP_MM,
} from "./dimensions";
import { aimedCylinder, aimedFrustum } from "./shape";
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
 * Separate adaptor. A round spigot slips into the inlet and stays straight for
 * `ADAPTOR_STUB_MM` past the rim. One eccentric cone then opens, at a constant
 * slope, up to `ADAPTOR_MOUTH_ID_MM`. `ADAPTOR_MOUTH_STRAIGHT_MM` continues
 * that larger bore. Over the last `ADAPTOR_MOUTH_RELEASE_MM` the mouth opens
 * outward at `ADAPTOR_MOUTH_RELEASE_DEG`, bore and wall together. Up to that
 * station every circle is tangent to the same bottom plane (−Z), so that side
 * is straight and the piece can lie on it. The flare grows upward.
 */
export function buildAdaptor(setup: Setup, segments: number): Geom3 {
  const socket = inletSocket(setup);
  const mouth = adaptorMouthFrame(setup);
  const wall = ADAPTOR_WALL_MM;
  const { fitR, largeBoreR, largeOuterR, zLarge, yMouth, yStub, yLip, yEnd } = mouth;
  const smallBoreR = fitR - wall;
  const z = socket.z;
  const segs = Math.max(48, segments);
  const dir: [number, number, number] = [0, -1, 0];
  const spigotLen = adaptorSpigotLenMm(socket.yStep - yMouth);
  const yTip = yMouth + spigotLen;
  const span = (r: number, y0: number, y1: number, zc: number) =>
    aimedCylinder(r, Math.abs(y1 - y0), [0, (y0 + y1) / 2, zc], dir, segs);
  // The straight mouth stops `ADAPTOR_MOUTH_RELEASE_MM` short of the tip, then both
  // the bore and the outer wall open at `ADAPTOR_MOUTH_RELEASE_DEG`.
  const release = Math.min(ADAPTOR_MOUTH_RELEASE_MM, Math.max(0.8, yLip - yEnd - 1));
  const yRelease = yEnd + release;
  const releaseTan = Math.tan((ADAPTOR_MOUTH_RELEASE_DEG * Math.PI) / 180);
  const atMouth = (y: number): [number, number, number] => [0, y, zLarge];

  // Spigot stays a true cylinder through the inlet and for `ADAPTOR_STUB_MM` past the rim.
  // The hull starts at the end of that stub, so the taper cannot swell back into the distributor.
  const spigot = span(fitR, yTip, yStub - 0.2, z);
  // One hull from the stub to the mouth, so the cone has a single slope.
  const cone = hulls.hull(
    span(fitR, yStub - 0.35, yStub + 0.05, z),
    span(largeOuterR, yRelease - 0.3, yLip + 0.4, zLarge),
  );
  const mouthOuterR = largeOuterR + release * releaseTan;
  const opening = aimedFrustum(largeOuterR, mouthOuterR, release, atMouth((yEnd + yRelease) / 2), dir, segs);
  const shell = booleans.union(spigot, cone, opening);
  // Bore is a union, not one hull: hulling the mouth back to the spigot tip would cone the spigot open.
  const boreSpigot = span(smallBoreR, yTip + 0.45, yStub - 0.25, z);
  const boreCone = hulls.hull(
    span(smallBoreR, yStub - 0.4, yStub + 0.05, z),
    span(largeBoreR, yRelease - 0.35, yLip + 0.2, zLarge),
  );
  const mouthBoreR = largeBoreR + release * releaseTan;
  const boreOpening = aimedFrustum(largeBoreR, mouthBoreR, release, atMouth((yEnd + yRelease) / 2), dir, segs);
  const boreTip = aimedCylinder(mouthBoreR, 0.7, atMouth(yEnd - 0.15), dir, segs);
  const tube = booleans.subtract(shell, booleans.union(boreSpigot, boreCone, boreOpening, boreTip));
  // Triangular fins on the lower sides, outside the inlet. The spigot stays a plain cylinder.
  // Feet share the distributor sole's plane, below the inlet underside.
  const zGround = z - socket.inletBoreR - DISTRIBUTOR_WALL_MM - SUPPORT_DROP_MM;
  const withFeet = booleans.union(
    tube,
    adaptorFins({ yStub, yLip, yEnd, fitR, largeOuterR, zBottom: z - fitR, zGround }),
  );
  return withFeet;
}

export type AdaptorMouth = {
  /** Centre height of the Ø32.8 mouth. */
  zLarge: number;
  yMouth: number;
  /** End of the straight spigot outside the distributor, start of the cone. */
  yStub: number;
  /** End of the cone, start of the Ø32.8 straight mouth. */
  yLip: number;
  /** Open end of the Ø32.8 mouth. */
  yEnd: number;
  largeBoreR: number;
  largeOuterR: number;
  fitR: number;
};

/**
 * Stations along the tube past the spigot. One eccentric cone runs from the
 * stub to the mouth, and every circle shares the spigot's bottom tangent so
 * the piece sits flat.
 */
export function adaptorMouthFrame(setup: Setup): AdaptorMouth {
  const socket = inletSocket(setup);
  const largeBoreR = ADAPTOR_MOUTH_ID_MM / 2;
  const largeOuterR = largeBoreR + ADAPTOR_WALL_MM;
  const fitR = socket.inletBoreR - ADAPTOR_FIT_RADIAL_MM;
  const yStub = socket.yMouth - ADAPTOR_STUB_MM;
  const yLip = yStub - ADAPTOR_TAPER_MM;
  const bottom = socket.z - fitR;
  return {
    zLarge: bottom + largeOuterR,
    yMouth: socket.yMouth,
    yStub,
    yLip,
    yEnd: yLip - ADAPTOR_MOUTH_STRAIGHT_MM,
    largeBoreR,
    largeOuterR,
    fitR,
  };
}

/**
 * Outer radius at station y. The cone grows in a straight line from the stub
 * to the mouth, and both circles stay tangent to the same bottom plane.
 */
function adaptorOuterRadiusAt(
  y: number,
  yStub: number,
  yLip: number,
  yEnd: number,
  fitR: number,
  largeOuterR: number,
): number {
  const release = Math.min(ADAPTOR_MOUTH_RELEASE_MM, Math.max(0.8, yLip - yEnd - 1));
  const yRelease = yEnd + release;
  if (y <= yRelease) {
    const grown = Math.min(release, yRelease - y) * Math.tan((ADAPTOR_MOUTH_RELEASE_DEG * Math.PI) / 180);
    return largeOuterR + grown;
  }
  if (y <= yLip) return largeOuterR;
  if (y >= yStub) return fitR;
  const span = yStub - yLip;
  const t = span <= 0 ? 1 : (yStub - y) / span;
  return fitR + t * (largeOuterR - fitR);
}

const FIN_CURVE_STEPS = 16;

/**
 * One fin. The inner edge is the tube wall, from the side down to the bottom,
 * so there is no gap against the circumference. The outer edge is straight,
 * from that side down to the ground, and the base lies on the ground.
 * Sign +1 is the +X side, −1 the −X side.
 */
function sideFin(y: number, radius: number, zBottom: number, zGround: number, sign: 1 | -1): Geom3 {
  const zCenter = zBottom + radius;
  const rPath = Math.max(radius - ADAPTOR_FIN_BITE_MM, radius * 0.5);
  const points: [number, number][] = [];
  for (let i = 0; i <= FIN_CURVE_STEPS; i += 1) {
    const theta = (-Math.PI / 2) * (i / FIN_CURVE_STEPS);
    points.push([sign * rPath * Math.cos(theta), zCenter + rPath * Math.sin(theta)]);
  }
  points.push([0, zGround]);
  points.push([sign * (radius + ADAPTOR_FIN_REACH_MM), zGround]);
  if (sign < 0) points.reverse();
  const slab = extrusions.extrudeLinear({ height: ADAPTOR_FIN_THICK_MM }, primitives.polygon({ points }));
  // Extrusion is along +Z. Rotate so that axis lies along Y and the polygon's Y becomes Z.
  const stood = transforms.rotateX(Math.PI / 2, slab);
  return transforms.translate([0, y + ADAPTOR_FIN_THICK_MM / 2, 0], stood);
}

/**
 * Fins on both sides of the lower half, spaced along the tube outside the inlet,
 * plus the plate on the distributor underside that joins every base.
 */
function adaptorFins(args: {
  yStub: number;
  yLip: number;
  yEnd: number;
  fitR: number;
  largeOuterR: number;
  zBottom: number;
  zGround: number;
}): Geom3 {
  const { yStub, yLip, yEnd, fitR, largeOuterR, zBottom, zGround } = args;
  const margin = ADAPTOR_FIN_THICK_MM / 2 + 0.4;
  const y0 = yStub - margin;
  const y1 = yEnd + margin;
  const span = y0 - y1;
  const gaps = Math.max(1, Math.round(span / ADAPTOR_FIN_PITCH_MM));
  const step = span / gaps;
  const parts: Geom3[] = [];
  const pads: Geom3[] = [];
  for (let i = 0; i <= gaps; i += 1) {
    const y = y0 - i * step;
    const radius = adaptorOuterRadiusAt(y, yStub, yLip, yEnd, fitR, largeOuterR);
    // The release is a cone about the mouth centre, so its bottom drops below the shared tangent.
    const zFoot = radius > largeOuterR ? zBottom + largeOuterR - radius : zBottom;
    parts.push(sideFin(y, radius, zFoot, zGround, 1));
    parts.push(sideFin(y, radius, zFoot, zGround, -1));
    pads.push(
      primitives.cuboid({
        size: [2 * (radius + ADAPTOR_FIN_REACH_MM), ADAPTOR_FIN_THICK_MM, ADAPTOR_FIN_PLATE_MM],
        center: [0, y, zGround + ADAPTOR_FIN_PLATE_MM / 2],
      }),
    );
  }
  // Each span follows the fins beside it, so the plate widens with the cone.
  for (let i = 0; i < pads.length - 1; i += 1) parts.push(hulls.hull(pads[i]!, pads[i + 1]!));
  return booleans.union(parts);
}

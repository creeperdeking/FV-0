/**
 * Drop-in disk weight: a solid resin ring of the disk's inner and outer
 * diameter, with one leg per washer bay. The legs slide in from above and the
 * ring sits just clear of the wall tops.
 *
 * The ring height is chosen so the printed disk plus this piece weighs the same
 * as a solid annulus of `thicknessMm` at `DISK_WEIGH_TARGET_G_CM3`. Both prints
 * use the cured ELEGOO standard resin density.
 */
import { booleans, extrusions, primitives, transforms } from "@jscad/modeling";
import type { Geom2, Geom3 } from "@jscad/modeling/src/geometries/types";
import type { Setup } from "../physics";
import { diskLayout } from "./disk";
import {
  DISK_WEIGH_TARGET_G_CM3,
  FACE_SKIN_MM,
  RESIN_DENSITY_G_CM3,
  WEIGH_FLOOR_CLEAR_MM,
  WEIGH_LEG_CLEAR_MM,
  WEIGH_SEAT_MM,
} from "./dimensions";
import { bandOnRoof, revolveOnRoof, rotorFaceProfile, rotorRoofFn, sliceProfile, yieldToUi, type Pt2 } from "./shape";

/** How far each leg bites into the ring so the print is one shell (mm). */
const WEIGH_BITE_MM = 0.15;

export type DiskWeighSpec = {
  /** Vertical thickness of the ring (mm). */
  heightMm: number;
  legCount: number;
  /** Printed disk mass at the resin density (g). */
  diskG: number;
  /** This piece, at the resin density (g). */
  weighG: number;
  /** Solid annulus at the target density (g). */
  targetG: number;
};

function polyArea(pts: Pt2[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const [r0, z0] = pts[i]!;
    const [r1, z1] = pts[(i + 1) % pts.length]!;
    sum += r0 * z1 - r1 * z0;
  }
  return Math.abs(sum) / 2;
}

/** Volume of a closed (r, z) polygon revolved about Z (mm³). */
function revolutionVolume(pts: Pt2[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const [r0, z0] = pts[i]!;
    const [r1, z1] = pts[(i + 1) % pts.length]!;
    sum += (r0 + r1) * (r0 * z1 - r1 * z0);
  }
  return (Math.abs(sum) * Math.PI) / 3;
}

function bandVolume(slice: Pt2[], top: (r: number) => number): number {
  return revolutionVolume(bandOnRoof(slice, top));
}

/** Smooth volume of the printed disk, overlaps removed (mm³). Independent of the drawn gap. */
export function diskPrintVolumeMm3(setup: Setup, washerMm: number): number {
  const { skin, wallH, rRim, rWasherIn, ribCount } = diskLayout(setup, washerMm);
  const face = rotorFaceProfile(setup, 0);
  const floorRoof = rotorRoofFn(setup, 0, FACE_SKIN_MM);
  const wallRoof = rotorRoofFn(setup, 0, wallH);
  const floor = bandOnRoof(face, floorRoof);
  const vFloor = revolutionVolume(floor);
  const vRibs = polyArea(bandOnRoof(face, wallRoof)) * skin * ribCount;
  const vRibsInFloor = polyArea(floor) * skin * ribCount;

  const aboveFloor = (r0: number, r1: number): number => {
    const slice = sliceProfile(face, r0, r1);
    return (polyArea(bandOnRoof(slice, wallRoof)) - polyArea(bandOnRoof(slice, floorRoof))) * skin * ribCount;
  };
  const wall = (r0: number, r1: number, top: (r: number) => number) => bandVolume(sliceProfile(face, r0, r1), top);

  const vRim = wall(rRim - skin, rRim, wallRoof) - wall(rRim - skin, rRim, floorRoof);
  const vRetainer = wall(rWasherIn - skin, rWasherIn, wallRoof) - wall(rWasherIn - skin, rWasherIn, floorRoof);
  return vFloor + vRim + vRetainer + vRibs - vRibsInFloor - aboveFloor(rRim - skin, rRim) - aboveFloor(rWasherIn - skin, rWasherIn);
}

export function diskWeighSpec(setup: Setup, washerMm: number): DiskWeighSpec {
  const { skin, rInner, rOuter, wallH, rRim, rWasherIn, ribCount } = diskLayout(setup, washerMm);
  const face = rotorFaceProfile(setup, 0);
  const floorRoof = rotorRoofFn(setup, 0, FACE_SKIN_MM);
  const wallRoof = rotorRoofFn(setup, 0, wallH);
  const rLegIn = rWasherIn + WEIGH_LEG_CLEAR_MM;
  const rLegOut = rRim - skin - WEIGH_LEG_CLEAR_MM;
  const halfAngle = Math.PI / ribCount - (skin / 2 + WEIGH_LEG_CLEAR_MM) / rLegIn;
  if (!(rLegOut > rLegIn + 1) || !(halfAngle > 0.02)) {
    throw new Error("disk weight legs do not fit the washer bays");
  }
  const legSlice = spanSlice(face, (r) => floorRoof(r) + WEIGH_FLOOR_CLEAR_MM, rLegIn, rLegOut);
  const legTop = (r: number) => wallRoof(r) + WEIGH_SEAT_MM;
  const vLeg = bandVolume(legSlice, legTop) * ((2 * halfAngle) / (2 * Math.PI));
  const vLegs = vLeg * ribCount;
  const vDisk = diskPrintVolumeMm3(setup, washerMm);
  const vSolid = Math.PI * (rOuter ** 2 - rInner ** 2) * setup.thicknessMm;
  const vNeeded = (DISK_WEIGH_TARGET_G_CM3 / RESIN_DENSITY_G_CM3) * vSolid - vDisk;
  const vRing = vNeeded - vLegs;
  const area = Math.PI * (rOuter ** 2 - rInner ** 2);
  const heightMm = vRing / area;
  if (!(heightMm > 0.5)) {
    throw new Error(`disk weight ring would be ${heightMm.toFixed(2)} mm; the legs already pass the target mass`);
  }
  const toG = (mm3: number) => (mm3 * RESIN_DENSITY_G_CM3) / 1000;
  return {
    heightMm,
    legCount: ribCount,
    diskG: toG(vDisk),
    weighG: toG(vLegs + vRing),
    targetG: (vSolid * DISK_WEIGH_TARGET_G_CM3) / 1000,
  };
}

function spanSlice(face: Pt2[], zAt: (r: number) => number, r0: number, r1: number): Pt2[] {
  const pts: Pt2[] = [[r0, zAt(r0)]];
  for (const [r] of face) {
    if (r > r0 + 1e-6 && r < r1 - 1e-6 && Math.abs(r - pts[pts.length - 1]![0]) > 1e-6) pts.push([r, zAt(r)]);
  }
  pts.push([r1, zAt(r1)]);
  return pts;
}

function radiiOf(face: Pt2[]): number[] {
  const out: number[] = [];
  for (const [r] of face) {
    if (out.length === 0 || Math.abs(out[out.length - 1]! - r) > 1e-6) out.push(r);
  }
  return out;
}

/**
 * Ring plus one leg per bay. `gapMm` must match the disk this piece drops into,
 * so the legs follow that disk's floor.
 */
export async function buildDiskWeigh(
  setup: Setup,
  gapMm: number,
  washerMm: number,
  segments: number,
): Promise<Geom3> {
  const spec = diskWeighSpec(setup, washerMm);
  const { skin, wallH, rRim, rWasherIn, ribCount } = diskLayout(setup, washerMm);
  const face = rotorFaceProfile(setup, gapMm);
  const floorRoof = rotorRoofFn(setup, gapMm, FACE_SKIN_MM);
  const wallRoof = rotorRoofFn(setup, gapMm, wallH);
  const seat = (r: number) => wallRoof(r) + WEIGH_SEAT_MM;
  const ringSlice = radiiOf(face).map((r) => [r, seat(r)] as Pt2);
  let solid = revolveOnRoof(ringSlice, (r) => seat(r) + spec.heightMm, segments);

  const rLegIn = rWasherIn + WEIGH_LEG_CLEAR_MM;
  const rLegOut = rRim - skin - WEIGH_LEG_CLEAR_MM;
  const halfAngle = Math.PI / ribCount - (skin / 2 + WEIGH_LEG_CLEAR_MM) / rLegIn;
  const delta = 2 * halfAngle;
  const legSlice = spanSlice(face, (r) => floorRoof(r) + WEIGH_FLOOR_CLEAR_MM, rLegIn, rLegOut);
  const legPoly: Geom2 = primitives.polygon({ points: bandOnRoof(legSlice, (r) => seat(r) + WEIGH_BITE_MM) });
  const sweepSegments = Math.max(3, Math.ceil((2 * Math.PI * 6) / delta));
  const leg = extrusions.extrudeRotate({ segments: sweepSegments, startAngle: -delta / 2, angle: delta }, legPoly);

  for (let i = 0; i < ribCount; i += 1) {
    const theta = ((i + 0.5) / ribCount) * Math.PI * 2;
    solid = booleans.union(solid, transforms.rotateZ(theta, leg));
    if (i % 2 === 1) await yieldToUi();
  }

  return solid;
}

/**
 * Hovering disk: lipped floor, outer rim, open inner hole, radial ribs,
 * and a circumferential washer stop.
 */
import { booleans, extrusions, primitives, transforms } from "@jscad/modeling";
import type { Geom3 } from "@jscad/modeling/src/geometries/types";
import type { Setup } from "../physics";
import { DISK_SKIN_MM, FACE_SKIN_MM, OUTER_RIM_INSET_MM, WASHER_FIT_CLEARANCE_MM } from "./dimensions";
import { bandOnRoof, revolveOnRoof, rotorFaceProfile, rotorRoofFn, sliceProfile, yieldToUi } from "./shape";

/** Radii and rib count shared by the disk and the drop-in weight. */
export function diskLayout(setup: Setup, washerMm: number): {
  skin: number;
  rInner: number;
  rOuter: number;
  wallH: number;
  washerD: number;
  rRim: number;
  rWasherIn: number;
  ribCount: number;
} {
  const skin = DISK_SKIN_MM;
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  const wallH = Math.max(setup.thicknessMm, skin * 2);
  const washerD = Math.max(washerMm, skin * 2);
  const rMid = 0.5 * (rInner + rOuter);
  const rRim = Math.max(rInner + 3 * skin, rOuter - OUTER_RIM_INSET_MM);
  const rWasherIn = Math.max(rInner + skin, rMid - washerD / 2 - WASHER_FIT_CLEARANCE_MM);
  return {
    skin,
    rInner,
    rOuter,
    wallH,
    washerD,
    rRim,
    rWasherIn,
    ribCount: washerBayCount(setup, washerD),
  };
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

/**
 * Lean hovering disk: lipped floor, outer rim, open inner hole, radial ribs,
 * plus a circumferential washer stop so added washers cannot slide inward down the cone.
 * `gapMm` is the drawn lip clearance. The pocket recess stays the machined depth.
 * `setup.thicknessMm` is the overall wall height above the flying face.
 */
export async function buildDisk(
  setup: Setup,
  gapMm: number,
  washerMm: number,
  bodySegments: number,
  faceSegments = bodySegments,
): Promise<Geom3> {
  const { skin, wallH, rRim, rWasherIn, ribCount } = diskLayout(setup, washerMm);
  const face = rotorFaceProfile(setup, gapMm);
  // Pocket skin stays FACE_SKIN thick. Lip roofs rise to meet it, so the top
  // is one surface. Ribs and the rim use the same roof at the wall height.
  const floorRoof = rotorRoofFn(setup, gapMm, FACE_SKIN_MM);
  const wallRoof = rotorRoofFn(setup, gapMm, wallH);

  // Flying-face floor at `faceSegments`; ribs/rim stay at preview `bodySegments`.
  const floor = revolveOnRoof(face, floorRoof, faceSegments);

  // Outer rim wall, inset from the floor OD.
  const outerRim = revolveOnRoof(sliceProfile(face, rRim - skin, rRim), wallRoof, bodySegments);

  // Washer pocket: centered on the mid-land. Circumferential wall at the washer ID
  // keeps the stack from sliding inward down the cone; the inner hole edge stays open.
  const retainer = revolveOnRoof(sliceProfile(face, rWasherIn - skin, rWasherIn), wallRoof, bodySegments);

  let disk = booleans.union(floor, outerRim, retainer);
  await yieldToUi();

  for (let i = 0; i < ribCount; i += 1) {
    const theta = (i / ribCount) * Math.PI * 2;
    // Sketch in XY with Y = height, extrude thickness in Z, then tip up so height becomes Z
    // and thickness becomes Y — a true radial vertical wall before rotateZ.
    const web = primitives.polygon({ points: bandOnRoof(face, wallRoof) });
    const slab = extrusions.extrudeLinear({ height: skin }, web);
    const upright = transforms.rotateX(Math.PI / 2, slab);
    const centered = transforms.translate([0, skin / 2, 0], upright);
    disk = booleans.union(disk, transforms.rotateZ(theta, centered));
    if (i % 2 === 1) await yieldToUi();
  }

  return disk;
}

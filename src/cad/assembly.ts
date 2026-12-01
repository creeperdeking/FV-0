/**
 * Parametric FV-0 assembly in JSCAD (@jscad/modeling).
 * Solids are Z-up; convert with jscadToThree for the viewer.
 *
 * Each piece is built in its own module: `disk.ts`, `diskWeigh.ts`, `stator.ts`
 * (plate and distributor), `adaptor.ts`, and the bleed plug and cap in `bleed.ts`.
 * Shared flying-face geometry lives in `shape.ts`.
 */
import type { Geom3 } from "@jscad/modeling/src/geometries/types";
import type { Setup } from "../physics";
import { buildAdaptor } from "./adaptor";
import { buildBleedCap, buildBleedPlug } from "./bleed";
import { buildDisk, washerBayCount } from "./disk";
import { buildDiskWeigh, diskWeighSpec } from "./diskWeigh";
import { loadCachedSolid } from "./geometryCache";
import {
  ADAPTOR_BODY_ID_MM,
  ADAPTOR_BODY_STRAIGHT_MM,
  ADAPTOR_FIT_RADIAL_MM,
  ADAPTOR_MOUTH_ID_MM,
  ADAPTOR_MOUTH_RELEASE_DEG,
  ADAPTOR_MOUTH_RELEASE_MM,
  ADAPTOR_MOUTH_STRAIGHT_MM,
  ADAPTOR_NECK_MM,
  ADAPTOR_SPIGOT_MM,
  ADAPTOR_STUB_MM,
  ADAPTOR_TAPER_MM,
  ADAPTOR_WALL_MM,
  BLEED_LIFT_MM,
  BLEED_SCREW_LENGTH_MM,
  BLEED_THROAT_MM,
  DISK_SKIN_MM,
  DISK_WEIGH_TARGET_G_CM3,
  DISTRIBUTOR_BORE_MM,
  DISTRIBUTOR_INLET_BORE_MM,
  DISTRIBUTOR_SOLE_MM,
  DISTRIBUTOR_WALL_MM,
  FACE_SKIN_MM,
  INLET_EXTENSION_MM,
  INLET_FLARE_MM,
  INLET_FLARE_WIDTH_MM,
  INLET_NECK_MM,
  INLET_RELEASE_DEG,
  INLET_RELEASE_MM,
  OUTER_RIM_INSET_MM,
  RESIN_DENSITY_G_CM3,
  STATOR_ABOVE_TORUS_MM,
  STATOR_OUTER_OVERHANG_MM,
  STATOR_OVERHANG_MM,
  STATOR_RIB_BITE_MM,
  STATOR_SKIN_MM,
  STATOR_WALL_DEPTH_MM,
  SUPPORT_DROP_MM,
  WASHER_FIT_CLEARANCE_MM,
} from "./dimensions";
import { lipToLipRiseMm, statorFaceProfile, yieldToUi, zOnProfile } from "./shape";
import {
  buildStator,
  distributorConeAngleDeg,
  distributorConeLayout,
  distributorConeLayoutAtHeight,
  distributorGroundZMm,
  distributorInletLenMm,
  distributorTipHeightMm,
  orificeTheta,
  statorRibCount,
  statorRibTheta,
  type DistributorConeLayout,
} from "./stator";

export {
  ADAPTOR_BODY_ID_MM,
  ADAPTOR_BODY_STRAIGHT_MM,
  ADAPTOR_FIT_RADIAL_MM,
  ADAPTOR_MOUTH_ID_MM,
  ADAPTOR_MOUTH_RELEASE_DEG,
  ADAPTOR_MOUTH_RELEASE_MM,
  ADAPTOR_MOUTH_STRAIGHT_MM,
  ADAPTOR_NECK_MM,
  ADAPTOR_SPIGOT_MM,
  ADAPTOR_STUB_MM,
  ADAPTOR_TAPER_MM,
  ADAPTOR_WALL_MM,
  BLEED_LIFT_MM,
  BLEED_SCREW_LENGTH_MM,
  BLEED_THROAT_MM,
  DISK_SKIN_MM,
  DISK_WEIGH_TARGET_G_CM3,
  DISTRIBUTOR_BORE_MM,
  DISTRIBUTOR_INLET_BORE_MM,
  DISTRIBUTOR_SOLE_MM,
  DISTRIBUTOR_WALL_MM,
  FACE_SKIN_MM,
  INLET_EXTENSION_MM,
  INLET_FLARE_MM,
  INLET_FLARE_WIDTH_MM,
  INLET_NECK_MM,
  INLET_RELEASE_DEG,
  INLET_RELEASE_MM,
  OUTER_RIM_INSET_MM,
  RESIN_DENSITY_G_CM3,
  STATOR_ABOVE_TORUS_MM,
  STATOR_OUTER_OVERHANG_MM,
  STATOR_OVERHANG_MM,
  STATOR_RIB_BITE_MM,
  STATOR_SKIN_MM,
  STATOR_WALL_DEPTH_MM,
  SUPPORT_DROP_MM,
  WASHER_FIT_CLEARANCE_MM,
};
export { lipToLipRiseMm, washerBayCount };
export { diskWeighSpec };
export {
  distributorConeAngleDeg,
  distributorConeLayout,
  distributorConeLayoutAtHeight,
  distributorGroundZMm,
  distributorInletLenMm,
  distributorTipHeightMm,
  orificeTheta,
  statorRibCount,
  statorRibTheta,
};
export type { DistributorConeLayout };

/**
 * Version of each solid. Bump the one piece whose builder changed.
 * A parameter edit rebuilds only the pieces that read that parameter.
 */
export const PART_REV = {
  disk: 2,
  diskWeigh: 1,
  stator: 3,
  adaptor: 7,
  bleedPlug: 5,
  bleedCap: 5,
} as const;

export type AssemblyPart = keyof typeof PART_REV;

/** Joined piece versions. The viewer reloads when any piece version changes. */
export const CAD_GEOMETRY_REV = `${PART_REV.disk}.${PART_REV.diskWeigh}.${PART_REV.stator}.${PART_REV.adaptor}.${PART_REV.bleedPlug}.${PART_REV.bleedCap}`;

/** Setup fields the hovering disk actually reads. Other setup edits leave it cached. */
const DISK_SETUP = [
  "innerMm",
  "outerMm",
  "angleDeg",
  "thicknessMm",
  "gapUm",
  "pocketGapMm",
  "lipInnerMm",
  "lipOuterMm",
  "lateralMarginMm",
] as const satisfies readonly (keyof Setup)[];

/** Setup fields the stator and distributor read. Orifice diameter is passed beside these. */
const STATOR_SETUP = [
  "innerMm",
  "outerMm",
  "angleDeg",
  "nOrifices",
  "feedFrac",
  "lipInnerMm",
  "lipOuterMm",
  "lateralMarginMm",
] as const satisfies readonly (keyof Setup)[];

/** Setup fields that move the inlet socket, and therefore the adaptor and bleed parts. */
const SOCKET_SETUP = [
  "innerMm",
  "outerMm",
  "angleDeg",
  "feedFrac",
  "lipInnerMm",
  "lipOuterMm",
  "lateralMarginMm",
] as const satisfies readonly (keyof Setup)[];

function pickedSetup(setup: Setup, fields: readonly (keyof Setup)[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const field of fields) out[field] = setup[field];
  return out;
}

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
  /** Resin ring with a leg in each washer bay. Drops onto the disk from above. */
  diskWeigh: Geom3;
  /** Fused stator plate, underside ribs, and distributor plenum. */
  stator: Geom3;
  /**
   * Eccentric supply tube, plus the bleed boss on the reduced straight run.
   * The boss vents the bore to atmosphere when the plug is lifted. See bleed.ts.
   */
  adaptor: Geom3;
  /**
   * Cone that seats in the bleed boss. Drawn 0.15 mm open so it is a separate
   * solid. An M3 nut in the stem is what the screw threads into.
   */
  bleedPlug: Geom3;
  /**
   * Bayonet cap on the bleed boss. The M3 screw head bears on its roof;
   * the cap itself has no thread and does not set the flow.
   */
  bleedCap: Geom3;
};

export type AssemblyParams = {
  setup: Setup;
  gapMm: number;
  orificeMm: number;
  /** Washer outer diameter (mm). Slots sit on the mid-land; a ring wall stops them sliding outward. */
  washerMm: number;
  segments?: number;
};

function cachedPart(
  part: AssemblyPart,
  inputs: unknown,
  build: () => Geom3 | Promise<Geom3>,
): Promise<{ solid: Geom3; source: "memory" | "browser" | "built" }> {
  return loadCachedSolid(part, PART_REV[part], inputs, build);
}

/** Build assembly solids. Each piece is reused until its version or its own inputs change. */
export async function getCachedAssembly(params: AssemblyParams): Promise<AssemblySolids> {
  return buildAssembly(params);
}

export async function buildAssembly(params: AssemblyParams): Promise<AssemblySolids> {
  const { setup, orificeMm, washerMm } = params;
  const segments = params.segments ?? previewSegmentsForSetup(setup);
  const gap = params.gapMm;

  const disk = await cachedPart("disk", { ...pickedSetup(setup, DISK_SETUP), gapMm: gap, washerMm, segments }, () =>
    buildDisk(setup, gap, washerMm, segments),
  );
  if (disk.source === "built") await yieldToUi();

  const diskWeigh = await cachedPart(
    "diskWeigh",
    { ...pickedSetup(setup, DISK_SETUP), gapMm: gap, washerMm, segments },
    () => buildDiskWeigh(setup, gap, washerMm, segments),
  );
  if (diskWeigh.source === "built") await yieldToUi();

  const stator = await cachedPart(
    "stator",
    { ...pickedSetup(setup, STATOR_SETUP), orificeMm, washerMm, segments },
    () => buildStator({ setup, orificeMm, washerMm, bodySegments: segments }),
  );
  if (stator.source === "built") await yieldToUi();

  const socket = { ...pickedSetup(setup, SOCKET_SETUP), segments };
  const adaptor = await cachedPart("adaptor", socket, () => buildAdaptor(setup, segments));
  if (adaptor.source === "built") await yieldToUi();
  const bleedPlug = await cachedPart("bleedPlug", socket, () => buildBleedPlug(setup, segments));
  if (bleedPlug.source === "built") await yieldToUi();
  const bleedCap = await cachedPart("bleedCap", socket, () => buildBleedCap(setup, segments));

  return {
    disk: disk.solid,
    diskWeigh: diskWeigh.solid,
    stator: stator.solid,
    adaptor: adaptor.solid,
    bleedPlug: bleedPlug.solid,
    bleedCap: bleedCap.solid,
  };
}

/** STL disk: high-res contact floor only; ribs/rim at preview resolution. */
export async function buildDiskForExport(
  params: Omit<AssemblyParams, "gapMm" | "segments"> & { faceSegments?: number; bodySegments?: number },
): Promise<Geom3> {
  const bodySegments = params.bodySegments ?? previewSegmentsForSetup(params.setup);
  const faceSegments = params.faceSegments ?? exportFaceSegmentsForSetup(params.setup);
  return buildDisk(params.setup, 0, params.washerMm, bodySegments, faceSegments);
}

/** STL disk weight. Gap 0 matches the printed disk. The ring is held to 0.05 mm of round. */
export async function buildDiskWeighForExport(
  params: Omit<AssemblyParams, "gapMm" | "segments"> & { bodySegments?: number },
): Promise<Geom3> {
  const bodySegments = params.bodySegments ?? segmentsForRadiusMm(params.setup.outerMm / 2, 0.05);
  return buildDiskWeigh(params.setup, 0, params.washerMm, bodySegments);
}

/** STL stator: high-res contact plate only; ribs/torus/cones at preview resolution. */
export async function buildStatorForExport(
  params: Omit<AssemblyParams, "gapMm" | "segments"> & { faceSegments?: number; bodySegments?: number },
): Promise<Geom3> {
  const bodySegments = params.bodySegments ?? previewSegmentsForSetup(params.setup);
  const faceSegments = params.faceSegments ?? exportFaceSegmentsForSetup(params.setup);
  return buildStator({
    setup: params.setup,
    orificeMm: params.orificeMm,
    washerMm: params.washerMm,
    bodySegments,
    faceSegments,
  });
}

/** STL adaptor. Roundness follows the mouth, not the contact-face segment count. */
export function buildAdaptorForExport(
  params: Omit<AssemblyParams, "gapMm" | "segments"> & { bodySegments?: number },
): Geom3 {
  const bodySegments = params.bodySegments ?? previewSegmentsForSetup(params.setup);
  return buildAdaptor(params.setup, bodySegments);
}

/** STL bleed plug. */
export function buildBleedPlugForExport(params: Omit<AssemblyParams, "gapMm" | "segments"> & { bodySegments?: number }): Geom3 {
  const bodySegments = params.bodySegments ?? previewSegmentsForSetup(params.setup);
  return buildBleedPlug(params.setup, bodySegments);
}

/** STL bleed cap. */
export function buildBleedCapForExport(params: Omit<AssemblyParams, "gapMm" | "segments"> & { bodySegments?: number }): Geom3 {
  const bodySegments = params.bodySegments ?? previewSegmentsForSetup(params.setup);
  return buildBleedCap(params.setup, bodySegments);
}

export function assemblyExtents(setup: Setup): { rOuter: number; feed: number; faceAtFeed: number } {
  const rInner = setup.innerMm / 2;
  const rOuter = setup.outerMm / 2;
  const feed = rInner + setup.feedFrac * (rOuter - rInner);
  return { rOuter: rOuter + STATOR_OUTER_OVERHANG_MM, feed, faceAtFeed: zOnProfile(statorFaceProfile(setup), feed) };
}

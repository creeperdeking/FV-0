/**
 * Parametric FV-0 assembly in JSCAD (@jscad/modeling).
 * Solids are Z-up; convert with jscadToThree for the viewer.
 *
 * Each piece is built in its own module: `disk.ts`, `stator.ts` (plate and
 * distributor), `adaptor.ts`, and the bleed plug and cap in `bleed.ts`.
 * Shared flying-face geometry lives in `shape.ts`.
 */
import type { Geom3 } from "@jscad/modeling/src/geometries/types";
import type { Setup } from "../physics";
import { buildAdaptor } from "./adaptor";
import { buildBleedCap, buildBleedPlug } from "./bleed";
import { buildDisk, washerBayCount } from "./disk";
import {
  ADAPTOR_FIT_RADIAL_MM,
  ADAPTOR_MOUTH_ID_MM,
  ADAPTOR_MOUTH_STRAIGHT_MM,
  ADAPTOR_SPIGOT_MM,
  ADAPTOR_TAPER_MM,
  ADAPTOR_WALL_MM,
  BLEED_LIFT_MM,
  BLEED_SCREW_LENGTH_MM,
  BLEED_THROAT_MM,
  DISK_SKIN_MM,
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
  distributorInletLenMm,
  distributorTipHeightMm,
  orificeTheta,
  statorRibCount,
  statorRibTheta,
  type DistributorConeLayout,
} from "./stator";

export {
  ADAPTOR_FIT_RADIAL_MM,
  ADAPTOR_MOUTH_ID_MM,
  ADAPTOR_MOUTH_STRAIGHT_MM,
  ADAPTOR_SPIGOT_MM,
  ADAPTOR_TAPER_MM,
  ADAPTOR_WALL_MM,
  BLEED_LIFT_MM,
  BLEED_SCREW_LENGTH_MM,
  BLEED_THROAT_MM,
  DISK_SKIN_MM,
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
export {
  distributorConeAngleDeg,
  distributorConeLayout,
  distributorConeLayoutAtHeight,
  distributorInletLenMm,
  distributorTipHeightMm,
  orificeTheta,
  statorRibCount,
  statorRibTheta,
};
export type { DistributorConeLayout };

/** Bump when solid-building logic changes so the viewer can force a rebuild after HMR. */
export const CAD_GEOMETRY_REV = 70;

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
  /** Fused stator plate, underside ribs, and distributor plenum. */
  stator: Geom3;
  /**
   * Eccentric supply tube, plus the bleed boss on the straight mouth.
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

/** Build assembly solids (cached). Yields between heavy CSG steps so the UI can paint. */
export async function getCachedAssembly(params: AssemblyParams): Promise<AssemblySolids> {
  const key = assemblyCacheKey(params);
  if (assemblyCache && assemblyCache.key === key) return assemblyCache.solids;
  const solids = await buildAssembly(params);
  assemblyCache = { key, solids };
  return solids;
}

export async function buildAssembly(params: AssemblyParams): Promise<AssemblySolids> {
  const { setup, orificeMm, washerMm } = params;
  const segments = params.segments ?? previewSegmentsForSetup(setup);
  const gap = params.gapMm;

  const disk = await buildDisk(setup, gap, washerMm, segments);
  await yieldToUi();

  const stator = await buildStator({ setup, orificeMm, washerMm, bodySegments: segments });
  const adaptor = buildAdaptor(setup, segments);
  const bleedPlug = buildBleedPlug(setup, segments);
  const bleedCap = buildBleedCap(setup, segments);

  return { disk, stator, adaptor, bleedPlug, bleedCap };
}

/** STL disk: high-res contact floor only; ribs/rim at preview resolution. */
export async function buildDiskForExport(
  params: Omit<AssemblyParams, "gapMm" | "segments"> & { faceSegments?: number; bodySegments?: number },
): Promise<Geom3> {
  const bodySegments = params.bodySegments ?? previewSegmentsForSetup(params.setup);
  const faceSegments = params.faceSegments ?? exportFaceSegmentsForSetup(params.setup);
  return buildDisk(params.setup, 0, params.washerMm, bodySegments, faceSegments);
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

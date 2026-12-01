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

/** How far outside the torus crest the enlarged inlet bore stops (mm). Shared with the adaptor socket. */
export const INLET_STEP_OUTSIDE_CREST_MM = 0.25;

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

/** Straight tube of the mouth diameter beyond the taper (mm). */
export const ADAPTOR_MOUTH_STRAIGHT_MM = 30;

/** Bleed cone half-angle from the boss axis (degrees). Lift opens an annular gap of sin(this). */
export const BLEED_CONE_HALF_DEG = 20;

/** Hole through the adaptor wall under the bleed seat (mm). Full-open area is this throat. */
export const BLEED_THROAT_MM = 5.5;

/** How far the screw can lift the plug off the seat (mm). */
export const BLEED_LIFT_MM = 4;

/** M3 socket-head cap screw, length under the head (mm). One plain M3 nut sits in the plug. */
export const BLEED_SCREW_LENGTH_MM = 16;

/** How far the spigot is meant to enter the inlet (mm), shortened if the socket is shorter. */
export const ADAPTOR_SPIGOT_MM = 12;

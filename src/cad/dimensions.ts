/** Rib and rim thickness (mm). The flying faces use `FACE_SKIN_MM`. */
export const DISK_SKIN_MM = 1;

/** Rotor floor and stator plate thickness, measured vertically (mm). */
export const FACE_SKIN_MM = 2;

/** Extra clearance around each washer so it drops into the bay (mm). */
export const WASHER_FIT_CLEARANCE_MM = 0.3;

/**
 * Cured density of the ELEGOO standard 405 nm resin (g/cm³).
 * Product sheet solid density; the January 2024 SDS lists the liquid at 1.05.
 */
export const RESIN_DENSITY_G_CM3 = 1.195;

/** Solid-annulus density the disk weight is sized to match (g/cm³). */
export const DISK_WEIGH_TARGET_G_CM3 = 1.8;

/** Gap between a weight leg and the bay walls, radially and sideways (mm). */
export const WEIGH_LEG_CLEAR_MM = 0.5;

/** Gap between a weight leg and the disk floor (mm). */
export const WEIGH_FLOOR_CLEAR_MM = 0.4;

/** Gap between the weight ring and the tops of the disk walls (mm). */
export const WEIGH_SEAT_MM = 0.2;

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
 * The ribs cross that gap and then stop in the tube wall.
 */
export const STATOR_ABOVE_TORUS_MM = 5;

/**
 * How far a stator rib enters the torus wall (mm).
 * Kept under `DISTRIBUTOR_WALL_MM` so the rib fuses to the tube and the bore stays clear.
 */
export const STATOR_RIB_BITE_MM = 0.4;

/** Distributor torus: internal bore diameter (mm). */
export const DISTRIBUTOR_BORE_MM = 15;

/** Distributor torus: wall thickness around the bore (mm). The inlet uses the same wall. */
export const DISTRIBUTOR_WALL_MM = 1;

/**
 * Inlet bore (mm). 2 mm larger than the torus bore, so the adaptor has a socket
 * and the hole can step down to `DISTRIBUTOR_BORE_MM` outside the torus.
 * The wall stays `DISTRIBUTOR_WALL_MM`, which leaves the inlet shell 1 mm
 * outside the torus tube.
 */
export const DISTRIBUTOR_INLET_BORE_MM = DISTRIBUTOR_BORE_MM + 2;

/**
 * Length of the blend from the enlarged socket down to the torus diameter (mm).
 * Both the bore and the outer wall ease across this length, tangent at each end,
 * instead of meeting in a square step.
 */
export const INLET_NECK_MM = 5;

/**
 * Length of the gentle enlargement where the inlet meets the torus (mm).
 * The width grows from the tube diameter to `INLET_FLARE_WIDTH_MM` at the ring.
 */
export const INLET_FLARE_MM = 20;

/** Width of the inlet across the torus where the two meet (mm). */
export const INLET_FLARE_WIDTH_MM = 30;

/**
 * Extra inlet length past the stator rim (mm), on top of the neck and the flare.
 * The enlarged socket continues past the rim so it is deeper than the adaptor insertion.
 */
export const INLET_EXTENSION_MM = 25;

/** Open-end bore (mm). The neck expands up to this. */
export const ADAPTOR_MOUTH_ID_MM = 32.8;

/** Bore of the straight run after the eccentric taper (mm). Four millimetres under the open end. */
export const ADAPTOR_BODY_ID_MM = 28.8;

/** Adaptor wall (mm). Same skin as the distributor. */
export const ADAPTOR_WALL_MM = DISTRIBUTOR_WALL_MM;

/** Radial slip clearance between the adaptor spigot and the inlet bore (mm). */
export const ADAPTOR_FIT_RADIAL_MM = 0.2;

/**
 * How far inside the inlet mouth the socket starts opening away from the adaptor (mm).
 * The fit stays tight until this station.
 */
export const INLET_RELEASE_MM = 10;

/** Angle from the inlet axis at which that opening moves away from the adaptor (degrees). */
export const INLET_RELEASE_DEG = 15;

/**
 * Straight run of the spigot diameter outside the distributor mouth (mm),
 * before the eccentric taper. Keeps the taper clear of the inlet's opening.
 */
export const ADAPTOR_STUB_MM = 5;

/**
 * Length of the eccentric taper (mm). The whole diameter growth is on one side,
 * up to `ADAPTOR_BODY_ID_MM`, so the bottom stays a straight generator.
 */
export const ADAPTOR_TAPER_MM = 40;

/** Straight run at `ADAPTOR_BODY_ID_MM` (mm), between the eccentric taper and the neck. */
export const ADAPTOR_BODY_STRAIGHT_MM = 30;

/**
 * Length of the neck that opens from `ADAPTOR_BODY_ID_MM` to `ADAPTOR_MOUTH_ID_MM` (mm).
 * The bottom stays on the same tangent, so the 4 mm of diameter growth is on the top.
 */
export const ADAPTOR_NECK_MM = 10;

/** Straight tube of the mouth diameter beyond the neck (mm). */
export const ADAPTOR_MOUTH_STRAIGHT_MM = 30;

/**
 * How far inside the open end the mouth starts opening outward (mm).
 * The bore stays at `ADAPTOR_MOUTH_ID_MM` until this station.
 */
export const ADAPTOR_MOUTH_RELEASE_MM = 10;

/** Angle from the mouth axis at which that opening moves outward (degrees). */
export const ADAPTOR_MOUTH_RELEASE_DEG = 15;

/**
 * Bleed-seat half-angle from the vertical boss axis (degrees).
 * An axial lift h opens a gap h·sin(this) normal to the cone. The flow area
 * is about π·D·h·sin(this), D being the seat diameter the plug is crossing.
 * See `src/cad/bleed.ts` for the air path and the screw direction.
 */
export const BLEED_CONE_HALF_DEG = 20;

/**
 * Bleed throat through the adaptor wall (mm). Full-open area of the vent.
 * At the Small prototype's ~0.003 bar this passes on the order of the
 * bearing's own air use. Partial openings are smaller and are set by the cone.
 */
export const BLEED_THROAT_MM = 5.5;

/**
 * Plug travel off the seat (mm). The boss and the screw length are sized
 * around this. Clockwise from above uses the travel to open the bleed.
 */
export const BLEED_LIFT_MM = 4;

/**
 * M3 socket-head cap screw, length under the head (mm).
 * Long enough to stay threaded in the nut in the plug at both ends of
 * `BLEED_LIFT_MM`. The nut is a plain M3 (not printed). The cap and the plug are.
 */
export const BLEED_SCREW_LENGTH_MM = 16;

/**
 * How far the spigot enters the inlet (mm). Longer than `INLET_EXTENSION_MM`,
 * and still short of the bore step on the Small prototype. Shortened if a
 * socket is shallower than this.
 */
export const ADAPTOR_SPIGOT_MM = 28;

/**
 * Spacing of the adaptor fins along the tube outside the inlet (mm).
 * The spigot stays smooth so it can still slip into the socket.
 */
export const ADAPTOR_FIN_PITCH_MM = 18;

/** Thickness of each triangular fin along the tube (mm). */
export const ADAPTOR_FIN_THICK_MM = 2;

/**
 * How far each fin's base reaches outward past the side of the tube (mm).
 * The base lies on the shared foot plane, `SUPPORT_DROP_MM` below the inlet underside.
 */
export const ADAPTOR_FIN_REACH_MM = 8;

/** How far the fin follows inside the tube wall (mm). Kept under `ADAPTOR_WALL_MM`. */
export const ADAPTOR_FIN_BITE_MM = 0.6;

/**
 * Thickness of the plate that joins the fins (mm).
 * It sits on the shared foot plane and the fins carry it up to the tube.
 */
export const ADAPTOR_FIN_PLATE_MM = 1.6;

/**
 * How far the distributor sole and the adaptor feet extend below the inlet
 * underside (mm). Both bottoms stay on this same plane.
 */
export const SUPPORT_DROP_MM = 6;

/**
 * Thickness of the flat ring the distributor fins stand on (mm).
 * It lies on the shared foot plane, `SUPPORT_DROP_MM` below the inlet underside.
 */
export const DISTRIBUTOR_SOLE_MM = 1.6;

/** Thickness of each radial fin under the torus (mm). */
export const DISTRIBUTOR_FIN_THICK_MM = 2;

/** Spacing of those fins along the torus centerline (mm). */
export const DISTRIBUTOR_FIN_PITCH_MM = 20;

/** How far a fin follows into the torus wall (mm). Kept under `DISTRIBUTOR_WALL_MM`. */
export const DISTRIBUTOR_FIN_BITE_MM = 0.6;

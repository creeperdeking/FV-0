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
 * Inlet bore (mm). 3 mm larger than the torus bore, so the hole can step down
 * to `DISTRIBUTOR_BORE_MM` outside the torus. One of those millimetres is
 * clearance around the adaptor spigot, which keeps its own diameter.
 * The wall stays `DISTRIBUTOR_WALL_MM`, which leaves the inlet shell 1.5 mm
 * outside the torus tube.
 */
export const DISTRIBUTOR_INLET_BORE_MM = DISTRIBUTOR_BORE_MM + 3;

/**
 * Length of the blend from the enlarged socket down to the torus diameter (mm).
 * Both the bore and the outer wall ease across this length, tangent at each end,
 * instead of meeting in a square step.
 */
export const INLET_NECK_MM = 5;

/**
 * Length of the enlargement where the inlet meets the torus (mm).
 * The width still grows from the tube diameter to `INLET_FLARE_WIDTH_MM` at the ring,
 * so this length sets how steep that opening is.
 */
export const INLET_FLARE_MM = 10;

/** Width of the inlet across the torus where the two meet (mm). */
export const INLET_FLARE_WIDTH_MM = 30;

/**
 * Constant-diameter length of the enlarged inlet socket (mm), between the neck
 * blend and the outward opening at the mouth.
 */
export const INLET_WIDE_STRAIGHT_MM = 10;

/** Open-end bore (mm). The eccentric cone opens up to this. */
export const ADAPTOR_MOUTH_ID_MM = 33.8;

/**
 * Bore of the intermediate straight run (mm). Four millimetres under the mouth.
 */
export const ADAPTOR_BODY_ID_MM = 29.8;

/** Length of that intermediate straight run (mm). */
export const ADAPTOR_BODY_STRAIGHT_MM = 20;

/** Oblong slots through the intermediate straight run. */
export const ADAPTOR_SLOT_COUNT = 5;
/** Overall length of each slot, along the tube (mm). */
export const ADAPTOR_SLOT_LENGTH_MM = 15;
/** Width of each slot (mm). */
export const ADAPTOR_SLOT_WIDTH_MM = 1;
/** Arc between neighbouring slots, measured on the outside (mm). */
export const ADAPTOR_SLOT_PITCH_MM = 10;

/** Adaptor wall (mm). Same skin as the distributor. */
export const ADAPTOR_WALL_MM = DISTRIBUTOR_WALL_MM;

/**
 * Outside diameter of the adaptor spigot (mm).
 * It does not follow the inlet bore. The inlet is larger, and the difference is clearance.
 */
export const ADAPTOR_SPIGOT_OD_MM = 16.6;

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
 * Combined length of the two eccentric cone pieces (mm). They share one slope.
 * A straight run at `ADAPTOR_BODY_ID_MM` sits between them. The bottom stays a straight generator.
 */
export const ADAPTOR_TAPER_MM = 50;

/**
 * Length from the end of the cone to the open tip (mm).
 * The last `ADAPTOR_MOUTH_RELEASE_MM` of this opens outward.
 */
export const ADAPTOR_MOUTH_STRAIGHT_MM = 20;

/**
 * How far inside the open end the mouth starts opening outward (mm).
 * The bore stays at `ADAPTOR_MOUTH_ID_MM` until this station.
 */
export const ADAPTOR_MOUTH_RELEASE_MM = 10;

/** Angle from the mouth axis at which that opening moves outward (degrees). */
export const ADAPTOR_MOUTH_RELEASE_DEG = 15;

/**
 * How far the spigot enters the inlet (mm). Shortened when the enlarged socket
 * is shallower than this, so the tip stays short of the bore step.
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

/**
 * How far the inlet foot stops short of the mouth (mm).
 * The last gusset stays inside the upper shell instead of reaching past it.
 */
export const DISTRIBUTOR_INLET_FOOT_INSET_MM = 6;

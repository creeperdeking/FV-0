import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button, Form } from "react-bootstrap";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  ADAPTOR_BODY_STRAIGHT_MM,
  ADAPTOR_MOUTH_STRAIGHT_MM,
  ADAPTOR_NECK_MM,
  ADAPTOR_STUB_MM,
  ADAPTOR_TAPER_MM,
  INLET_EXTENSION_MM,
  INLET_FLARE_MM,
  INLET_NECK_MM,
  assemblyExtents,
  CAD_GEOMETRY_REV,
  distributorGroundZMm,
  exportFaceSegmentsForSetup,
  getCachedAssembly,
  previewSegmentsForSetup,
  STATOR_OUTER_OVERHANG_MM,
  STL_FORM_ERROR_MM,
} from "../cad/assembly";
import { meshFromGeom3 } from "../cad/jscadToThree";
import { exportPartStl, type StlPart } from "../cad/stlExport";
import type { Setup } from "../physics";

const PART_KEYS = ["disk", "diskWeigh", "stator", "adaptor", "bleedPlug", "bleedCap"] as const;
type PartKey = (typeof PART_KEYS)[number];

const PART_LABELS: Record<PartKey, string> = {
  disk: "Disk",
  diskWeigh: "Disk weight",
  stator: "Stator + distributor",
  adaptor: "Adaptor",
  bleedPlug: "Bleed plug",
  bleedCap: "Bleed cap",
};

const DEFAULT_VISIBLE: Record<PartKey, boolean> = {
  disk: true,
  diskWeigh: true,
  stator: true,
  adaptor: true,
  bleedPlug: true,
  bleedCap: true,
};

const PART_VISIBILITY_KEY = "fv0-cad-parts-visible";
const SECTION_YZ_KEY = "fv0-cad-section-yz";
const SECTION_XZ_KEY = "fv0-cad-section-xz";
const SECTION_XZ_Y_KEY = "fv0-cad-section-xz-y";
const CAMERA_KEY = "fv0-cad-camera";

type CameraState = {
  position: [number, number, number];
  target: [number, number, number];
  zoom: number;
};

function readStoredVisibility(): Record<PartKey, boolean> {
  try {
    const raw = localStorage.getItem(PART_VISIBILITY_KEY);
    if (!raw) return { ...DEFAULT_VISIBLE };
    const parsed = JSON.parse(raw) as Partial<Record<PartKey, unknown>>;
    const next = { ...DEFAULT_VISIBLE };
    for (const key of PART_KEYS) {
      if (typeof parsed[key] === "boolean") next[key] = parsed[key];
    }
    return next;
  } catch {
    return { ...DEFAULT_VISIBLE };
  }
}

function readStoredSectionYz(): boolean {
  try {
    return localStorage.getItem(SECTION_YZ_KEY) === "1";
  } catch {
    return false;
  }
}

function readStoredSectionXz(): boolean {
  try {
    return localStorage.getItem(SECTION_XZ_KEY) === "1";
  } catch {
    return false;
  }
}

function readStoredSectionXzY(): number {
  try {
    const value = Number(localStorage.getItem(SECTION_XZ_Y_KEY));
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

/** Model-Y span of the solids, with a little room past each end (mm). */
function sectionXzRangeMm(outerMm: number): { min: number; max: number } {
  const rim = outerMm / 2 + STATOR_OUTER_OVERHANG_MM;
  return {
    min:
      -rim -
      INLET_EXTENSION_MM -
      INLET_NECK_MM -
      INLET_FLARE_MM -
      ADAPTOR_STUB_MM -
      ADAPTOR_TAPER_MM -
      ADAPTOR_BODY_STRAIGHT_MM -
      ADAPTOR_NECK_MM -
      ADAPTOR_MOUTH_STRAIGHT_MM -
      5,
    max: rim + 5,
  };
}

function isVec3Tuple(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    typeof value[0] === "number" &&
    typeof value[1] === "number" &&
    typeof value[2] === "number" &&
    value.every((n) => Number.isFinite(n))
  );
}

function clearStoredCamera(): void {
  try {
    localStorage.removeItem(CAMERA_KEY);
  } catch {
    /* ignore */
  }
}

/** Reject degenerate views (eye on target, absurd zoom) that leave a blank canvas. */
function isUsableCameraState(state: CameraState, span: number): boolean {
  if (!(state.zoom >= 0.05 && state.zoom <= 80)) return false;
  const dx = state.position[0] - state.target[0];
  const dy = state.position[1] - state.target[1];
  const dz = state.position[2] - state.target[2];
  const dist = Math.hypot(dx, dy, dz);
  const minDist = Math.max(1, span * 0.05);
  const maxDist = Math.max(span * 80, minDist * 2);
  return dist >= minDist && dist <= maxDist;
}

function readStoredCamera(span: number): CameraState | null {
  try {
    const raw = localStorage.getItem(CAMERA_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CameraState>;
    if (!isVec3Tuple(parsed.position) || !isVec3Tuple(parsed.target)) {
      clearStoredCamera();
      return null;
    }
    if (typeof parsed.zoom !== "number" || !Number.isFinite(parsed.zoom) || parsed.zoom <= 0) {
      clearStoredCamera();
      return null;
    }
    const state: CameraState = { position: parsed.position, target: parsed.target, zoom: parsed.zoom };
    if (!isUsableCameraState(state, span)) {
      clearStoredCamera();
      return null;
    }
    return state;
  } catch {
    clearStoredCamera();
    return null;
  }
}

function writeStoredCamera(camera: THREE.OrthographicCamera, controls: OrbitControls, span: number): void {
  try {
    const state: CameraState = {
      position: camera.position.toArray() as [number, number, number],
      target: controls.target.toArray() as [number, number, number],
      zoom: camera.zoom,
    };
    if (!isUsableCameraState(state, span)) return;
    localStorage.setItem(CAMERA_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

function applyCameraState(
  camera: THREE.OrthographicCamera,
  controls: OrbitControls,
  state: CameraState,
  span: number,
): void {
  camera.position.fromArray(state.position);
  controls.target.fromArray(state.target);
  camera.zoom = state.zoom;
  camera.near = Math.max(0.05, span * 0.001);
  camera.far = span * 40;
  camera.updateProjectionMatrix();
}

/**
 * Model (JSCAD) YZ plane is x = 0. After Z-up → Y-up conversion that becomes
 * Three.js x = 0 — a vertical cut through the inlet. The kept half is x ≤ 0.
 */
const SECTION_YZ_PLANE = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);

/**
 * Model XZ plane is y = constant. Model Y becomes Three.js Z, so the plane is
 * Three z = yMm. The kept half is model y ≥ yMm (Three z ≥ yMm).
 */
const SECTION_XZ_PLANE = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

type SectionClip = { yz: boolean; xz: boolean; yMm: number };

/** Model Z is Three.js Y. The disk rises by the slider; the weight rises twice that, so both gaps open by the same amount. */
function applyViewSpread(root: THREE.Object3D, spreadCm: number): void {
  const mm = spreadCm * 10;
  const disk = root.getObjectByName("disk");
  const weigh = root.getObjectByName("diskWeigh");
  if (disk) disk.position.y = mm;
  if (weigh) weigh.position.y = mm * 2;
}

function applySectionClipping(root: THREE.Object3D, clip: SectionClip): void {
  const planes: THREE.Plane[] = [];
  if (clip.yz) planes.push(SECTION_YZ_PLANE);
  if (clip.xz) {
    SECTION_XZ_PLANE.constant = -clip.yMm;
    planes.push(SECTION_XZ_PLANE);
  }
  const enabled = planes.length > 0;
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      const standard = material as THREE.MeshStandardMaterial;
      standard.clippingPlanes = planes;
      standard.clipShadows = enabled;
      standard.needsUpdate = true;
    }
  });
}

function disposeObject(object: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => materials.add(item));
    else if (material) materials.add(material);
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

type CadInputs = {
  setup: Setup;
  gapUm: number;
  orificeMm: number;
  washerMm: number;
};

function cadSignature(inputs: CadInputs): string {
  return JSON.stringify(inputs);
}

type Props = CadInputs;

/** True isometric direction in a Y-up scene (equal foreshortening on X/Y/Z). */
const ISO_DIR = new THREE.Vector3(1, 1, 1).normalize();

const GROUND_GRID_STEP_MM = 10;

/** 1 cm grid on the shared foot plane. Model Z is Three.js Y. */
function replaceGroundGrid(scene: THREE.Scene, setup: Setup): void {
  const previous = scene.getObjectByName("ground-grid");
  if (previous) {
    scene.remove(previous);
    disposeObject(previous);
  }
  const rim = setup.outerMm / 2 + STATOR_OUTER_OVERHANG_MM;
  const span = sectionXzRangeMm(setup.outerMm);
  const reach = Math.max(rim, Math.abs(span.min), Math.abs(span.max));
  const half = Math.ceil((reach + 30) / GROUND_GRID_STEP_MM) * GROUND_GRID_STEP_MM;
  const size = half * 2;
  const grid = new THREE.GridHelper(size, size / GROUND_GRID_STEP_MM, 0xa89884, 0xcfc6b8);
  grid.name = "ground-grid";
  grid.position.y = distributorGroundZMm(setup) - 0.15;
  const materials = Array.isArray(grid.material) ? grid.material : [grid.material];
  for (const material of materials) {
    material.transparent = true;
    material.opacity = 0.9;
    material.depthWrite = false;
  }
  scene.add(grid);
}

type View = {
  camera: THREE.OrthographicCamera;
  controls: OrbitControls;
  scene: THREE.Scene;
  content: THREE.Group;
  sun: THREE.DirectionalLight;
  renderer: THREE.WebGLRenderer;
  span: number;
  faceAtFeed: number;
  framed: boolean;
  fitOrtho: (span: number) => void;
};

function frameIsometric(camera: THREE.OrthographicCamera, controls: OrbitControls, span: number, targetY: number): void {
  const target = new THREE.Vector3(0, targetY, 0);
  const distance = span * 4;
  camera.position.copy(target).addScaledVector(ISO_DIR, distance);
  camera.near = Math.max(0.05, span * 0.001);
  camera.far = span * 40;
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  controls.target.copy(target);
}

const AssemblyView: React.FC<Props> = ({ setup, gapUm, orificeMm, washerMm }) => {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<View | null>(null);
  const pending = useMemo(() => ({ setup, gapUm, orificeMm, washerMm }), [setup, gapUm, orificeMm, washerMm]);
  const pendingSig = useMemo(() => cadSignature(pending), [pending]);
  const [built, setBuilt] = useState<CadInputs>(pending);
  const [builtSig, setBuiltSig] = useState(pendingSig);
  const [builtRev, setBuiltRev] = useState(CAD_GEOMETRY_REV);
  const [building, setBuilding] = useState(true);
  const [exporting, setExporting] = useState<StlPart | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [visible, setVisible] = useState<Record<PartKey, boolean>>(readStoredVisibility);
  const [sectionYz, setSectionYz] = useState(readStoredSectionYz);
  const [sectionXz, setSectionXz] = useState(readStoredSectionXz);
  const [sectionXzY, setSectionXzY] = useState(readStoredSectionXzY);
  const xzRange = useMemo(() => sectionXzRangeMm(setup.outerMm), [setup.outerMm]);
  const sectionXzYClamped = Math.min(xzRange.max, Math.max(xzRange.min, sectionXzY));
  const faceSegs = useMemo(() => exportFaceSegmentsForSetup(setup), [setup]);
  const bodySegs = useMemo(() => previewSegmentsForSetup(setup), [setup]);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const [spreadCm, setSpreadCm] = useState(0);
  const spreadCmRef = useRef(0);
  spreadCmRef.current = spreadCm;
  const meshedSolid = useRef<Partial<Record<PartKey, object>>>({});
  const clipRef = useRef<SectionClip>({ yz: sectionYz, xz: sectionXz, yMm: sectionXzYClamped });
  clipRef.current = { yz: sectionYz, xz: sectionXz, yMm: sectionXzYClamped };
  const stale = pendingSig !== builtSig || builtRev !== CAD_GEOMETRY_REV;

  useEffect(() => {
    try {
      localStorage.setItem(PART_VISIBILITY_KEY, JSON.stringify(visible));
    } catch {
      /* ignore */
    }
  }, [visible]);

  useEffect(() => {
    try {
      localStorage.setItem(SECTION_YZ_KEY, sectionYz ? "1" : "0");
      localStorage.setItem(SECTION_XZ_KEY, sectionXz ? "1" : "0");
      localStorage.setItem(SECTION_XZ_Y_KEY, String(sectionXzYClamped));
    } catch {
      /* ignore */
    }
    const live = view.current;
    if (!live) return;
    live.renderer.localClippingEnabled = sectionYz || sectionXz;
    applySectionClipping(live.content, { yz: sectionYz, xz: sectionXz, yMm: sectionXzYClamped });
  }, [sectionYz, sectionXz, sectionXzYClamped]);

  useEffect(() => {
    const element = host.current;
    if (!element) return undefined;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#f3f0e8");
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 1_000_000);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.localClippingEnabled = clipRef.current.yz || clipRef.current.xz;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    element.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    const persistCamera = () => {
      const live = view.current;
      if (!live?.framed || live.span <= 0) return;
      writeStoredCamera(camera, controls, live.span);
    };
    controls.addEventListener("end", persistCamera);
    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const sun = new THREE.DirectionalLight(0xffffff, 1.25);
    scene.add(sun);
    const content = new THREE.Group();
    scene.add(content);

    const fitOrtho = (span: number) => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (width === 0 || height === 0) return;
      const aspect = width / height;
      // Half-extent so the disk diameter (~2×span) fills most of the view with margin.
      // The weight rises twice the slider distance, so the frame grows to keep all three in view.
      const liftMm = spreadCmRef.current * 10;
      const half = Math.max(span * 1.35, span * 0.55 + liftMm * 2);
      camera.left = -half * aspect;
      camera.right = half * aspect;
      camera.top = half;
      camera.bottom = -half;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };

    view.current = { camera, controls, scene, content, sun, renderer, span: 0, faceAtFeed: 0, framed: false, fitOrtho };

    const resize = () => {
      if (!view.current) return;
      fitOrtho(view.current.span || 1);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);

    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      // Skip work while the Geometry tab is hidden (zero-size host).
      if (element.clientWidth === 0 || element.clientHeight === 0) return;
      controls.update();
      renderer.render(scene, camera);
    };
    draw();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      persistCamera();
      controls.removeEventListener("end", persistCamera);
      controls.dispose();
      const grid = scene.getObjectByName("ground-grid");
      if (grid) disposeObject(grid);
      disposeObject(content);
      renderer.dispose();
      element.removeChild(renderer.domElement);
      view.current = null;
    };
  }, []);

  useEffect(() => {
    const current = view.current;
    if (!current) return;

    let cancel = false;
    setBuilding(true);

    const run = async () => {
      // Let the app chrome paint before starting heavy CSG.
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (cancel || !view.current) return;

      const live = view.current;
      replaceGroundGrid(live.scene, built.setup);
      const realGapMm = Math.max(built.gapUm, 0) * 1e-3;
      const { rOuter, faceAtFeed } = assemblyExtents(built.setup);

      const solids = await getCachedAssembly({
        setup: built.setup,
        gapMm: realGapMm,
        orificeMm: built.orificeMm,
        washerMm: built.washerMm,
        segments: previewSegmentsForSetup(built.setup),
      });
      if (cancel || !view.current) return;

      const parts: { key: PartKey; solid: typeof solids.disk; color: number; roughness: number }[] = [
        { key: "stator", solid: solids.stator, color: 0x5f6f82, roughness: 0.55 },
        { key: "disk", solid: solids.disk, color: 0xd4a24c, roughness: 0.62 },
        { key: "diskWeigh", solid: solids.diskWeigh, color: 0x3e4c59, roughness: 0.55 },
        { key: "adaptor", solid: solids.adaptor, color: 0x4f7d6d, roughness: 0.5 },
        { key: "bleedPlug", solid: solids.bleedPlug, color: 0xd08a3a, roughness: 0.45 },
        { key: "bleedCap", solid: solids.bleedCap, color: 0xdec27a, roughness: 0.45 },
      ];
      const shown = visibleRef.current;
      for (const part of parts) {
        const existing = live.content.getObjectByName(part.key);
        if (existing && meshedSolid.current[part.key] === part.solid) continue;
        if (existing) {
          live.content.remove(existing);
          disposeObject(existing);
        }
        const mesh = meshFromGeom3(part.solid, part.color, part.roughness);
        mesh.name = part.key;
        mesh.visible = shown[part.key];
        live.content.add(mesh);
        meshedSolid.current[part.key] = part.solid;
        applyViewSpread(live.content, spreadCmRef.current);
        // Yield between meshing parts so the tab stays interactive.
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        if (cancel) return;
      }
      live.renderer.localClippingEnabled = clipRef.current.yz || clipRef.current.xz;
      applySectionClipping(live.content, clipRef.current);

      live.sun.position.copy(ISO_DIR).multiplyScalar(rOuter * 3);
      const firstFrame = !live.framed;
      live.span = rOuter;
      live.faceAtFeed = faceAtFeed;
      live.fitOrtho(rOuter);
      if (firstFrame) {
        const stored = readStoredCamera(rOuter);
        if (stored) {
          applyCameraState(live.camera, live.controls, stored, rOuter);
        } else {
          frameIsometric(live.camera, live.controls, rOuter, faceAtFeed);
        }
        live.framed = true;
        writeStoredCamera(live.camera, live.controls, rOuter);
      } else {
        // Keep the current view across CAD reloads; only refresh clip planes for scale.
        live.camera.near = Math.max(0.05, rOuter * 0.001);
        live.camera.far = rOuter * 40;
        live.camera.updateProjectionMatrix();
        writeStoredCamera(live.camera, live.controls, rOuter);
      }
      live.controls.update();
      if (!cancel) setBuilding(false);
    };

    void run();
    return () => {
      cancel = true;
    };
  }, [built, builtRev]);

  useEffect(() => {
    const live = view.current;
    if (!live) return;
    for (const key of PART_KEYS) {
      const object = live.content.getObjectByName(key);
      if (object) object.visible = visible[key];
    }
  }, [visible]);

  useEffect(() => {
    const live = view.current;
    if (!live) return;
    applyViewSpread(live.content, spreadCm);
    if (live.span > 0) live.fitOrtho(live.span);
  }, [spreadCm]);

  const reload = () => {
    setBuilt(pending);
    setBuiltSig(pendingSig);
    setBuiltRev(CAD_GEOMETRY_REV);
  };

  const resetView = () => {
    const live = view.current;
    if (!live || live.span <= 0) return;
    frameIsometric(live.camera, live.controls, live.span, live.faceAtFeed);
    live.framed = true;
    live.controls.update();
    writeStoredCamera(live.camera, live.controls, live.span);
  };

  const togglePart = (key: PartKey) => {
    setVisible((current) => ({ ...current, [key]: !current[key] }));
  };

  const downloadStl = async (part: StlPart) => {
    if (exporting) return;
    setExporting(part);
    setExportNote(null);
    try {
      const result = await exportPartStl(
        part,
        { setup: pending.setup, orificeMm: pending.orificeMm, washerMm: pending.washerMm },
        (progress) => {
          if (progress.phase === "building") {
            setExportNote(
              `Building ${part}: contact face ${progress.faceSegments} seg (≤${STL_FORM_ERROR_MM * 1e3} µm), body ${progress.bodySegments} seg…`,
            );
          } else if (progress.phase === "serializing") {
            setExportNote("Writing STL…");
          }
        },
      );
      setExportNote(
        `Downloaded ${part} STL (face ${result.faceSegments} / body ${result.bodySegments} seg, ≤${result.formErrorUm} µm on contact).`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Export failed";
      setExportNote(message);
    } finally {
      setExporting(null);
    }
  };

  // Solid-building HMR does not change setup params. A piece-version change reloads the view;
  // unchanged pieces come back from the cache.
  useEffect(() => {
    const hot = (import.meta as ImportMeta & {
      hot?: { accept: (dep: string, cb: () => void) => void };
    }).hot;
    if (!hot) return undefined;
    hot.accept("../cad/assembly", () => {
      setBuilt({ ...pending });
      setBuiltSig(cadSignature(pending));
      setBuiltRev(CAD_GEOMETRY_REV);
    });
    return undefined;
  }, [pending]);

  return (
    <div>
      <div className="d-flex align-items-center gap-2 mb-2 flex-wrap">
        <Button variant={stale ? "dark" : "outline-secondary"} size="sm" onClick={reload} disabled={building || !!exporting}>
          Reload CAD view
        </Button>
        <Button variant="outline-secondary" size="sm" onClick={resetView} disabled={building || !!exporting}>
          Reset view
        </Button>
        <Button
          variant="outline-dark"
          size="sm"
          onClick={() => void downloadStl("disk")}
          disabled={building || !!exporting}
          title={`Contact floor at ${faceSegs} seg (≤${STL_FORM_ERROR_MM * 1e3} µm); ribs/rim at ${bodySegs} seg`}
        >
          {exporting === "disk" ? "Exporting disk…" : "Download disk STL"}
        </Button>
        <Button
          variant="outline-dark"
          size="sm"
          onClick={() => void downloadStl("diskWeigh")}
          disabled={building || !!exporting}
          title="Resin ring with a leg in each washer bay. Drops onto the disk from above."
        >
          {exporting === "diskWeigh" ? "Exporting weight…" : "Download disk weight STL"}
        </Button>
        <Button
          variant="outline-dark"
          size="sm"
          onClick={() => void downloadStl("stator")}
          disabled={building || !!exporting}
          title={`Contact plate at ${faceSegs} seg (≤${STL_FORM_ERROR_MM * 1e3} µm); ribs/torus/cones at ${bodySegs} seg`}
        >
          {exporting === "stator" ? "Exporting stator…" : "Download stator STL"}
        </Button>
        <Button
          variant="outline-dark"
          size="sm"
          onClick={() => void downloadStl("adaptor")}
          disabled={building || !!exporting}
          title="Eccentric inlet adaptor"
        >
          {exporting === "adaptor" ? "Exporting adaptor…" : "Download adaptor STL"}
        </Button>
        <Button
          variant="outline-dark"
          size="sm"
          onClick={() => void downloadStl("bleedPlug")}
          disabled={building || !!exporting}
          title="Cone plug. Slide an M3 nut into the side pocket before fitting it."
        >
          {exporting === "bleedPlug" ? "Exporting plug…" : "Download bleed plug STL"}
        </Button>
        <Button
          variant="outline-dark"
          size="sm"
          onClick={() => void downloadStl("bleedCap")}
          disabled={building || !!exporting}
          title="Bayonet cap. The M3 screw head bears on the roof."
        >
          {exporting === "bleedCap" ? "Exporting cap…" : "Download bleed cap STL"}
        </Button>
        {stale ? <span className="small text-secondary">CAD or parameters changed — rebuild to see the new solids</span> : null}
        {building ? <span className="small text-secondary">Building…</span> : null}
        {exportNote ? <span className="small text-secondary">{exportNote}</span> : null}
      </div>
      <div className="d-flex align-items-center gap-3 mb-2 flex-wrap">
        <span className="small text-secondary">Show</span>
        {PART_KEYS.map((key) => (
          <Form.Check
            key={key}
            type="switch"
            id={`cad-part-${key}`}
            label={PART_LABELS[key]}
            checked={visible[key]}
            onChange={() => togglePart(key)}
            className="mb-0"
          />
        ))}
        <div className="d-flex align-items-center gap-2">
          <span className="small text-secondary">Separation</span>
          <Form.Range
            id="cad-view-spread"
            style={{ width: 180 }}
            min={0}
            max={5}
            step={0.01}
            value={spreadCm}
            aria-label="View separation between stator, disk, and disk weight, in centimetres"
            title="Lifts the disk off the stator, and the weight off the disk, by this same distance. Zero keeps the true lip gap."
            onChange={(event) => setSpreadCm(Number(event.target.value))}
          />
          <span className="small text-secondary" style={{ minWidth: "4.2rem" }}>
            {spreadCm.toFixed(2)} cm
          </span>
        </div>
        <Form.Check
          type="switch"
          id="cad-section-yz"
          label="Section YZ"
          checked={sectionYz}
          onChange={() => setSectionYz((value) => !value)}
          className="mb-0"
          title="Clip on the model YZ plane to look inside"
        />
        <div className="d-flex align-items-center gap-2">
          <Form.Check
            type="switch"
            id="cad-section-xz"
            label="Section XZ"
            checked={sectionXz}
            onChange={() => setSectionXz((value) => !value)}
            className="mb-0"
            title="Clip on a model XZ plane. The slider moves that plane along Y and keeps the +Y side."
          />
          <Form.Range
            id="cad-section-xz-y"
            style={{ width: 160 }}
            min={xzRange.min}
            max={xzRange.max}
            step={0.5}
            value={sectionXzYClamped}
            disabled={!sectionXz}
            aria-label="Section XZ position along Y, in millimetres"
            onChange={(event) => setSectionXzY(Number(event.target.value))}
          />
          <span className="small text-secondary" style={{ minWidth: "4.5rem" }}>
            {sectionXzYClamped.toFixed(1)} mm
          </span>
        </div>
      </div>
      <div ref={host} style={{ height: 680, borderRadius: 8, overflow: "hidden" }} />
    </div>
  );
};

export default AssemblyView;

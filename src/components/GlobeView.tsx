"use client";

// Low-poly toy planet: flat-shaded sea sphere, raised Natural Earth 110m land, 6-sided hotspot pillars.
// Loaded client-side only (see GlobeClient). Prop names follow the react-globe.gl README.

import { useEffect, useMemo, useRef, useState } from "react";
import Globe, { type GlobeMethods } from "react-globe.gl";
import * as THREE from "three";
import { theme } from "@/theme";
import { formatUsd, topCategory, type GlobeCountry, type GlobeFile } from "@/lib/globe-data";
import { loadLand, type LandFeature } from "@/lib/land";

// Geometry, in globe-radius units unless noted (three-globe's globe radius is 100 scene units).
const SEA_CURVATURE_DEG = 12; // coarse sea sphere: visible facets
const LAND_ALTITUDE = 0.012; // land raised slightly above the sea
const LAND_CAP_CURVATURE_DEG = 6; // coarse land caps: visible facets
const PILLAR_BASE_ALTITUDE = LAND_ALTITUDE * 0.6; // sink the base into the land a little
const PILLAR_HEIGHT_MIN = 0.035; // visible minimum so small countries still show
const PILLAR_HEIGHT_MAX = 0.42;
const PILLAR_RADIUS_MIN = 0.9; // scene units
const PILLAR_RADIUS_MAX = 2.6;
const START_VIEW = { lat: 22, lng: 15, altitude: 2.3 }; // Africa and Europe
const AUTO_ROTATE_SPEED = 0.35;
const RESUME_AFTER_MS = 4000;

type Hotspot = GlobeCountry & { height: number; radius: number; color: string; category: string };

const logScale = (v: number, lo: number, hi: number, outLo: number, outHi: number) => {
  const a = Math.log(Math.max(v, 1e-9));
  const l = Math.log(Math.max(lo, 1e-9));
  const h = Math.log(Math.max(hi, 1e-9));
  return h > l ? outLo + ((a - l) / (h - l)) * (outHi - outLo) : (outLo + outHi) / 2;
};

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function hotspotLabel(h: Hotspot): string {
  const l = theme.label;
  return `<div style="background:${l.background};border:1px solid ${l.border};color:${l.text};padding:6px 9px;border-radius:6px;font:12px/1.35 system-ui,sans-serif;white-space:nowrap">
    <div style="font-weight:600">${escapeHtml(h.name)}</div>
    <div style="color:${l.muted}">${h.activeEvents} active event${h.activeEvents === 1 ? "" : "s"} · ${formatUsd(h.volume24hUsd)} 24h</div>
  </div>`;
}

function useWindowSize() {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return size;
}

export default function GlobeView() {
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const { width, height } = useWindowSize();
  const [data, setData] = useState<GlobeFile | null>(null);

  useEffect(() => {
    fetch("/globe.json")
      .then((r) => {
        if (!r.ok) throw new Error(`GET /globe.json failed: HTTP ${r.status}`);
        return r.json();
      })
      .then(setData)
      .catch((err) => console.error(err));
  }, []);

  const land = useMemo(() => loadLand(theme.land.length), []);

  const materials = useMemo(() => {
    const caps = theme.land.map((c) => new THREE.MeshPhongMaterial({ color: c, flatShading: true, shininess: 6 }));
    const sides = theme.land.map(
      (c) => new THREE.MeshPhongMaterial({ color: new THREE.Color(c).multiplyScalar(1 - theme.landSideDarken), flatShading: true, shininess: 4 }),
    );
    const sea = new THREE.MeshPhongMaterial({ color: theme.sea, flatShading: true, shininess: 14 });
    return { caps, sides, sea };
  }, []);

  const hotspots: Hotspot[] = useMemo(() => {
    if (!data) return [];
    const vols = data.countries.map((c) => c.volume24hUsd);
    const counts = data.countries.map((c) => c.activeEvents);
    const [vLo, vHi] = [Math.min(...vols), Math.max(...vols)];
    const [nLo, nHi] = [Math.min(...counts), Math.max(...counts)];
    return data.countries.map((c) => {
      const category = topCategory(c);
      return {
        ...c,
        category,
        color: theme.category[category] ?? theme.categoryFallback,
        height: logScale(c.volume24hUsd, vLo, vHi, PILLAR_HEIGHT_MIN, PILLAR_HEIGHT_MAX),
        radius: logScale(c.activeEvents, nLo, nHi, PILLAR_RADIUS_MIN, PILLAR_RADIUS_MAX),
      };
    });
  }, [data]);

  // Expose hotspot data for checks in the browser console / automation.
  useEffect(() => {
    (window as any).__globeHotspots = hotspots.map((h) => ({ code: h.code, lat: h.lat, lng: h.lng, height: h.height, radius: h.radius, category: h.category }));
  }, [hotspots]);

  const pillarMaterials = useMemo(() => new Map<string, THREE.MeshPhongMaterial>(), []);
  const makePillar = (d: object) => {
    const h = d as Hotspot;
    const units = h.height * 100;
    // 6-sided prism along +Z (the layer points +Z away from the globe), base at the origin.
    const geom = new THREE.CylinderGeometry(h.radius, h.radius, units, 6, 1).rotateX(Math.PI / 2).translate(0, 0, units / 2);
    let mat = pillarMaterials.get(h.color);
    if (!mat) {
      mat = new THREE.MeshPhongMaterial({ color: h.color, flatShading: true, shininess: 20 });
      pillarMaterials.set(h.color, mat);
    }
    return new THREE.Mesh(geom, mat);
  };

  // Lights, camera start, auto-rotate that pauses on interaction. Runs on mount (and re-runs cleanly under
  // React Strict Mode's mount/unmount/mount), instead of onGlobeReady, which could fire before the ref was set.
  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;
    // Development-only debug handle for automated checks (camera moves, screen projection). Not set in production.
    if (process.env.NODE_ENV !== "production") (window as any).__globe = g;
    const ambient = new THREE.AmbientLight(theme.light.ambient, 1.1);
    const key = new THREE.DirectionalLight(theme.light.key, 2.2);
    g.lights([ambient, key]);
    g.pointOfView(START_VIEW, 0);

    const camera = g.camera();
    const controls = g.controls() as any;
    const placeKeyLight = () => {
      // Keep the key light at the viewer's upper right, wherever the camera has orbited to.
      camera.updateMatrixWorld();
      key.position.copy(camera.localToWorld(new THREE.Vector3(260, 260, 0)));
    };
    placeKeyLight();

    controls.autoRotate = true;
    controls.autoRotateSpeed = AUTO_ROTATE_SPEED;
    controls.minDistance = 140;
    controls.maxDistance = 650;
    let resumeTimer: ReturnType<typeof setTimeout> | undefined;
    const onStart = () => {
      controls.autoRotate = false;
      clearTimeout(resumeTimer);
    };
    const onEnd = () => {
      clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => (controls.autoRotate = true), RESUME_AFTER_MS);
    };
    controls.addEventListener("change", placeKeyLight);
    controls.addEventListener("start", onStart);
    controls.addEventListener("end", onEnd);
    return () => {
      clearTimeout(resumeTimer);
      controls.removeEventListener("change", placeKeyLight);
      controls.removeEventListener("start", onStart);
      controls.removeEventListener("end", onEnd);
    };
  }, []);

  return (
    <Globe
      ref={globeRef}
      width={width}
      height={height}
      backgroundColor="rgba(0,0,0,0)"
      animateIn={false}
      // sea
      showAtmosphere={false}
      showGraticules={false}
      globeCurvatureResolution={SEA_CURVATURE_DEG}
      globeMaterial={materials.sea}
      // land
      polygonsData={land}
      polygonAltitude={LAND_ALTITUDE}
      polygonCapCurvatureResolution={LAND_CAP_CURVATURE_DEG}
      polygonCapMaterial={(d: object) => materials.caps[(d as LandFeature).colorIndex]}
      polygonSideMaterial={(d: object) => materials.sides[(d as LandFeature).colorIndex]}
      polygonStrokeColor={() => false as unknown as string}
      polygonLabel={() => ""}
      polygonsTransitionDuration={0}
      // hotspots
      objectsData={hotspots}
      objectLat="lat"
      objectLng="lng"
      objectAltitude={PILLAR_BASE_ALTITUDE}
      // objectFacesSurface defaults to true (pillars stand perpendicular to the surface). Not passed explicitly:
      // react-globe.gl@2.38.0's .d.ts misspells it as objectFacesSurfaces while the runtime reads objectFacesSurface.
      objectThreeObject={makePillar}
      objectLabel={(d: object) => hotspotLabel(d as Hotspot)}
    />
  );
}

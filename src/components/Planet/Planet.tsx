"use client";

// The design planet (design/globe-planet.js, home mode) as a client-only React component.
// Spec: threeSpec / markerSpec in design/Globe Visual Direction.dc.html.
// Props: the /globe.json data (fetched once by the page) and the active category filter (null = All).

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { theme, type MarkerCategory } from "@/theme";
import { markerCategory, toMarkerCategory, type GlobeFile } from "@/lib/globe-data";
import { buildWorld } from "./world";
import { labelTop, makeMarker, makeMaterials, setMarkerView, stepMarker, type Marker, type MarkerData, type MarkerView } from "./markers";
import { layoutMarkers, markerScaleForZoom } from "./declutter";
import { ANCHOR_OVERRIDES } from "./anchors";
import HoverLabel from "./HoverLabel";

const D = Math.PI / 180;

// Home view. Desktop: on-screen radius 0.39 x height, centre at 48% height. Mobile: 0.45 x width, markers 1.15x.
// Start over Africa and Europe (the design's desktop Home centres on lat 24, lon -28; its mobile Home on 28, 5).
const HOME = { lat: 28, lon: 5 };
const HOME_RADIUS_H = 0.39;
export const MOBILE_BREAKPOINT = 640;
const MOBILE_RADIUS_W = 0.45;
const MOBILE_MARKER_SCALE = 1.15;
const CENTRE_Y = 0.48;
const CENTRE_Y_MOBILE = 0.47;

const ZOOM_MIN = 0.75; // zoomed out
export const ZOOM_MAX = 3.2; // zoomed in; at this zoom markers are nudged instead of hidden
const TILT_LIMIT = 1.2; // rad, about 69 degrees
const INERTIA = 0.92; // per frame
const AUTO_ROTATE = 0.05; // rad/s
const RESUME_AFTER_MS = 2500;
const FACING_MIN = 0.12; // labels and hover only when dot(normal, toCamera) > 0.12

function starSprite() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  const star = new THREE.Color(theme.background.star);
  const rgb = `${Math.round(star.r * 255)},${Math.round(star.g * 255)},${Math.round(star.b * 255)}`;
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(0.45, `rgba(${rgb},0.9)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/** Per-country marker data from /globe.json: anchor overrides, All view, and per-category views. */
function markerDataFrom(data: GlobeFile): MarkerData[] {
  return data.countries.map((c) => {
    const byCategory: MarkerData["byCategory"] = {};
    for (const [cat, v] of Object.entries(c.byCategory)) {
      const k = toMarkerCategory(cat);
      const b = byCategory[k] ?? (byCategory[k] = { events: 0, volume24hUsd: 0 });
      b.events += v.events;
      b.volume24hUsd += v.volume24hUsd;
    }
    const anchor = ANCHOR_OVERRIDES[c.code] ?? { lat: c.lat, lng: c.lng };
    return {
      code: c.code,
      name: c.name,
      lat: anchor.lat,
      lng: anchor.lng,
      all: { category: markerCategory(c), events: c.activeEvents, volume24hUsd: c.volume24hUsd },
      byCategory,
    };
  });
}

/** The view for one marker under a filter, or null when the country has no events in that category. */
function viewFor(m: MarkerData, filter: MarkerCategory | null): MarkerView | null {
  if (!filter) return m.all;
  const b = m.byCategory[filter];
  return b && b.events > 0 ? { category: filter, events: b.events, volume24hUsd: b.volume24hUsd } : null;
}

export default function Planet({ data, filter }: { data: GlobeFile | null; filter: MarkerCategory | null }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef({ data, filter });
  propsRef.current = { data, filter };
  const [hovered, setHovered] = useState<{ marker: Marker; view: MarkerView } | null>(null);

  useEffect(() => {
    const host = hostRef.current!;
    const label = labelRef.current!;
    const t0 = performance.now();
    let alive = true;

    // ---------- renderer, camera, lights ----------
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 0);
    const cv = renderer.domElement;
    Object.assign(cv.style, { position: "absolute", inset: "0", width: "100%", height: "100%", display: "block" });
    host.appendChild(cv);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
    scene.add(camera);
    scene.add(new THREE.AmbientLight(theme.planet.light.ambient, 1.1));
    const key = new THREE.DirectionalLight(theme.planet.light.key, 2.6);
    key.position.set(4, 3.5, 3); // upper right, in front; fixed in the scene, not the planet
    scene.add(key);

    // ---------- planet ----------
    const tilt = new THREE.Group();
    const spin = new THREE.Group();
    tilt.add(spin);
    scene.add(tilt);
    tilt.rotation.x = HOME.lat * D;
    spin.rotation.y = -Math.PI / 2 - HOME.lon * D;

    const std = (color: THREE.ColorRepresentation) =>
      new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0 });
    const globe = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(new THREE.IcosahedronGeometry(1, 10), std(theme.planet.sea.sea));
    spin.add(globe);

    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(1, 64, 48),
      new THREE.ShaderMaterial({
        uniforms: { c: { value: new THREE.Color(theme.planet.sea.atmosphere) } },
        vertexShader:
          "varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }",
        fragmentShader:
          "uniform vec3 c; varying vec3 vN; varying vec3 vV; void main(){ float d = -dot(vN, vV); float a = pow(clamp(d/0.42, 0.0, 1.0), 1.6) * 0.5; gl_FragColor = vec4(c*a, a); }",
        transparent: true,
        // Additive, as three r160 (the design's version) did it: blendFunc(SRC_ALPHA, ONE) on colour and alpha.
        // Later three versions use ONE for the alpha factors, which darkens the page behind the faint outer
        // rim on a transparent canvas (a dark ring instead of a glow).
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.SrcAlphaFactor,
        blendDstAlpha: THREE.OneFactor,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    );
    atmosphere.scale.setScalar(1.1);
    scene.add(atmosphere);

    // Faceted continents. Built after the first frame so the sea sphere shows immediately.
    let buildMs = 0;
    let faceCount = 0;
    const buildTimer = setTimeout(() => {
      if (!alive) return;
      const b0 = performance.now();
      const world = buildWorld();
      buildMs = performance.now() - b0;
      faceCount = world.faceCount;
      globe.geometry.dispose();
      globe.geometry = world.geometry;
      globe.material.dispose();
      globe.material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0 });
    }, 0);

    // ---------- stars: two Points layers parented to the camera (never turn with the planet) ----------
    let seed = 7;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const sprite = starSprite();
    for (const [count, size, opacity] of [[56, 1.8, 0.55], [14, 3.0, 0.9]] as const) {
      const p = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        p[i * 3] = (r() * 2 - 1) * 1.7;
        p[i * 3 + 1] = (r() * 2 - 1) * 1.1;
        p[i * 3 + 2] = -30;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(p, 3));
      const pts = new THREE.Points(
        g,
        new THREE.PointsMaterial({ color: theme.background.star, size: size * dpr, sizeAttenuation: false, map: sprite, transparent: true, opacity, depthWrite: false }),
      );
      pts.userData.stars = true;
      camera.add(pts);
    }

    // ---------- markers ----------
    const mats = makeMaterials();
    let markers: Marker[] = [];
    let builtFrom: GlobeFile | null = null;
    let appliedFilter: MarkerCategory | null | undefined = undefined;
    let layoutKey = "";
    let lastLayout = { hidden: new Set<string>(), nudged: new Map<string, THREE.Vector3>() };

    const buildMarkers = (d: GlobeFile) => {
      for (const m of markers) { spin.remove(m.root); spin.remove(m.leader); }
      const md = markerDataFrom(d);
      const maxAll = Math.max(...md.map((m) => m.all.volume24hUsd));
      markers = md.map((m) => makeMarker(m, maxAll, mats));
      for (const m of markers) { spin.add(m.root); spin.add(m.leader); }
      builtFrom = d;
      appliedFilter = undefined;
    };
    const applyFilter = (f: MarkerCategory | null) => {
      const views = markers.map((m) => viewFor(m, f));
      const maxVol = Math.max(0, ...views.map((v) => (v ? v.volume24hUsd : 0)));
      markers.forEach((m, i) => setMarkerView(m, views[i], maxVol));
      appliedFilter = f;
      layoutKey = ""; // re-run declutter on the visible markers
      if (hoveredM) setHovered(hoveredM.inFilter ? { marker: hoveredM, view: { ...hoveredM.view } } : null);
    };

    // ---------- size and zoom ----------
    let W = 1;
    let H = 1;
    let zoom = 1;
    let zoomTarget = 1;
    let mobile = false;
    const homeRadiusPx = () => (mobile ? MOBILE_RADIUS_W * W : HOME_RADIUS_H * H);
    const radiusPx = () => homeRadiusPx() * zoom;
    const placeCamera = () => {
      camera.aspect = W / H;
      const t = (radiusPx() * Math.tan(15 * D)) / (H / 2);
      const dist = 1 / Math.sin(Math.atan(t));
      camera.position.set(0, 0, dist);
      camera.lookAt(0, 0, 0);
      camera.setViewOffset(W, H, 0, H / 2 - (mobile ? CENTRE_Y_MOBILE : CENTRE_Y) * H, W, H);
      camera.updateProjectionMatrix();
      const hh = 30 * Math.tan(15 * D);
      camera.children.forEach((o) => o.userData.stars && o.scale.set((hh * W) / H, hh, 1));
    };
    const resize = () => {
      W = host.clientWidth;
      H = host.clientHeight;
      if (!W || !H) return;
      const wasMobile = mobile;
      mobile = W < MOBILE_BREAKPOINT;
      if (wasMobile !== mobile) layoutKey = "";
      renderer.setSize(W, H, false);
      placeCamera();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    let pageVisible = true;
    const io = new IntersectionObserver((es) => (pageVisible = es[0].isIntersecting));
    io.observe(host);

    // ---------- interaction ----------
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const tmp = new THREE.Vector3();
    const tmp2 = new THREE.Vector3();
    let hoveredM: Marker | null = null;
    let drag: { x: number; y: number } | null = null;
    let vx = 0;
    let vy = 0;
    let lastAct = -1e9;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch: { dist: number; zoom: number } | null = null;

    const facing = (m: Marker) => {
      m.root.getWorldPosition(tmp);
      tmp2.copy(camera.position).sub(tmp).normalize();
      return tmp.normalize().dot(tmp2);
    };
    const setHover = (m: Marker | null) => {
      if (m === hoveredM) return;
      hoveredM = m;
      setHovered(m ? { marker: m, view: { ...m.view } } : null);
      host.style.cursor = drag ? "grabbing" : m ? "pointer" : "grab";
    };
    const pick = (e: PointerEvent): Marker | null => {
      const rect = cv.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects(markers.filter((m) => m.show > 0.5).map((m) => m.hit), false);
      for (const h of hits) {
        const m = h.object.userData.marker as Marker;
        if (facing(m) > FACING_MIN) return m;
      }
      return null;
    };
    const pinchDist = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };

    const onDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      cv.setPointerCapture(e.pointerId);
      lastAct = performance.now();
      if (pointers.size === 2) {
        drag = null;
        pinch = { dist: pinchDist(), zoom: zoomTarget };
        return;
      }
      drag = { x: e.clientX, y: e.clientY };
      vx = vy = 0;
      host.style.cursor = "grabbing";
    };
    const onMove = (e: PointerEvent) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        zoomTarget = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, pinch.zoom * (pinchDist() / pinch.dist)));
        lastAct = performance.now();
        return;
      }
      if (drag) {
        const rect = cv.getBoundingClientRect();
        const sc = W / rect.width;
        const k = 0.0045 * sc * (400 / Math.max(120, radiusPx()));
        const dx = (e.clientX - drag.x) * k;
        const dy = (e.clientY - drag.y) * k;
        drag.x = e.clientX;
        drag.y = e.clientY;
        spin.rotation.y += dx;
        tilt.rotation.x = Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, tilt.rotation.x + dy));
        vx = dx;
        vy = dy;
        lastAct = performance.now();
        return;
      }
      setHover(pick(e));
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      try { cv.releasePointerCapture(e.pointerId); } catch { /* already released */ }
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) drag = null;
      host.style.cursor = hoveredM ? "pointer" : "grab";
    };
    const onLeave = () => { if (!drag) setHover(null); };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomTarget = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoomTarget * Math.exp(-e.deltaY * 0.0015)));
      lastAct = performance.now();
    };
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerup", onUp);
    cv.addEventListener("pointercancel", onUp);
    cv.addEventListener("pointerleave", onLeave);
    cv.addEventListener("wheel", onWheel, { passive: false });
    host.style.cursor = "grab";

    // ---------- frame loop ----------
    let raf = 0;
    let last = performance.now();
    let t = 0;
    let firstFullFrameMs = 0;
    const atMaxZoom = () => zoom >= ZOOM_MAX - 0.01;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!pageVisible || !W) return;
      t += dt;

      // Props: data and filter.
      const { data: d, filter: f } = propsRef.current;
      if (d && d !== builtFrom) buildMarkers(d);
      if (markers.length && f !== appliedFilter) applyFilter(f);
      if (hoveredM && !hoveredM.inFilter) setHover(null);

      if (!drag && !pinch) {
        vx *= INERTIA;
        vy *= INERTIA;
        spin.rotation.y += vx;
        tilt.rotation.x = Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, tilt.rotation.x + vy));
        if (!hoveredM && now - lastAct > RESUME_AFTER_MS) spin.rotation.y += AUTO_ROTATE * dt;
      }
      if (Math.abs(zoomTarget - zoom) > 1e-4) {
        zoom += (zoomTarget - zoom) * 0.18;
        if (Math.abs(zoomTarget - zoom) <= 1e-4) zoom = zoomTarget;
        placeCamera();
      }

      // Declutter on the markers in the current filter: hide below maximum zoom, nudge at maximum zoom.
      const baseScale = mobile ? MOBILE_MARKER_SCALE : 1;
      const ms = markerScaleForZoom(zoom);
      const key = `${ms.toFixed(3)}|${baseScale}|${atMaxZoom()}`;
      if (markers.length && key !== layoutKey) {
        const items = markers.filter((m) => m.inFilter).map((m) => ({ code: m.code, volume: m.view.volume24hUsd, normal: m.trueNormal }));
        lastLayout = layoutMarkers(items, ms * baseScale, atMaxZoom());
        for (const m of markers) {
          m.declutterVisible = !lastLayout.hidden.has(m.code);
          m.targetNormal.copy(lastLayout.nudged.get(m.code) ?? m.trueNormal);
        }
        layoutKey = key;
      }
      markers.forEach((m, i) => {
        let front = true;
        if (m.leader.visible || m.normal.distanceToSquared(m.trueNormal) > 1e-10) {
          // Leader lines draw over the terrain, so only show them while the true position faces the camera.
          tmp.copy(m.trueNormal);
          spin.localToWorld(tmp);
          tmp2.copy(camera.position).sub(tmp).normalize();
          front = tmp.normalize().dot(tmp2) > FACING_MIN;
        }
        stepMarker(m, dt, mats, t, i, front);
        m.root.visible = m.show > 0.01;
        const k = m === hoveredM ? 1.18 : 1;
        m.k += (k - m.k) * 0.2;
        m.inner.scale.setScalar(ms * baseScale * m.show);
        m.root.scale.setScalar(m.k);
      });

      if (hoveredM && hoveredM.show > 0.5 && facing(hoveredM) > FACING_MIN) {
        tmp.set(0, labelTop(hoveredM), 0);
        hoveredM.inner.localToWorld(tmp);
        tmp.project(camera);
        const x = ((tmp.x + 1) / 2) * W;
        const y = ((1 - tmp.y) / 2) * H;
        label.style.transform = `translate(${x}px, ${y}px) translate(-50%, calc(-100% - 14px))`;
        label.style.opacity = "1";
      } else label.style.opacity = "0";

      renderer.render(scene, camera);
      if (!firstFullFrameMs && faceCount && markers.length) firstFullFrameMs = performance.now() - t0;
    };
    raf = requestAnimationFrame(tick);

    // Development-only hooks for automated checks. Not set in production.
    if (process.env.NODE_ENV !== "production") {
      (window as any).__planet = {
        stats: () => ({
          buildMs, faceCount, firstFullFrameMs, zoom, atMaxZoom: atMaxZoom(), filter: appliedFilter,
          markers: markers.length,
          inFilter: markers.filter((m) => m.inFilter).length,
          visible: markers.filter((m) => m.inFilter && m.declutterVisible).length,
          hidden: [...lastLayout.hidden].sort(),
          nudged: [...lastLayout.nudged.keys()].sort(),
        }),
        markers: () =>
          markers.map((m) => ({
            code: m.code, lat: m.lat, lng: m.lng, category: m.view.category, events: m.view.events, volume: m.view.volume24hUsd,
            height: m.height, targetHeight: m.targetHeight, inFilter: m.inFilter, visible: m.inFilter && m.declutterVisible, show: m.show,
            nudgeKm: Math.round(m.targetNormal.distanceTo(m.trueNormal) * 6371),
          })),
        setView: (lat: number, lon: number, z = 1) => {
          tilt.rotation.x = lat * D;
          spin.rotation.y = -Math.PI / 2 - lon * D;
          zoom = zoomTarget = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
          vx = vy = 0;
          lastAct = performance.now() + 60_000; // hold still for a minute
          placeCamera();
        },
        locate: (code: string) => {
          const m = markers.find((x) => x.code === code);
          if (!m) return null;
          m.root.getWorldPosition(tmp);
          const world = tmp.clone();
          const local = spin.worldToLocal(world.clone()).normalize();
          const s = world.clone().project(camera);
          return {
            code, lat: Math.asin(local.y) / D, lng: Math.atan2(-local.z, local.x) / D,
            screen: [((s.x + 1) / 2) * W, ((1 - s.y) / 2) * H], facing: facing(m), visible: m.inFilter && m.declutterVisible,
          };
        },
        resume: () => { lastAct = -1e9; },
        zoomMax: ZOOM_MAX,
      };
    }

    return () => {
      alive = false;
      clearTimeout(buildTimer);
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      cv.removeEventListener("pointerdown", onDown);
      cv.removeEventListener("pointermove", onMove);
      cv.removeEventListener("pointerup", onUp);
      cv.removeEventListener("pointercancel", onUp);
      cv.removeEventListener("pointerleave", onLeave);
      cv.removeEventListener("wheel", onWheel);
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      for (const m of markers) for (const ic of Object.values(m.icons)) ic?.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      sprite.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      cv.remove();
      if (process.env.NODE_ENV !== "production") delete (window as any).__planet;
    };
  }, []);

  return (
    <div ref={hostRef} className="absolute inset-0 touch-none overflow-hidden">
      <div
        ref={labelRef}
        className="pointer-events-none absolute left-0 top-0 z-[2] opacity-0"
        style={{ transition: "opacity .15s", willChange: "transform" }}
      >
        {hovered && <HoverLabel name={hovered.marker.name} view={hovered.view} />}
      </div>
    </div>
  );
}

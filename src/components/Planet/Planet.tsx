"use client";

// The design planet (design/globe-planet.js) as a client-only React component.
// Spec: threeSpec / markerSpec in design/Globe Visual Direction.dc.html.
// Props: the globe data (polled by the page), the active category filter (null = All),
// the selected country code (null = home view), onSelect for marker clicks/taps, the country to start on, and the
// countries whose markers ripple once (each new list starts a new set).

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { theme, type MarkerCategory } from "@/theme";
import { markerCategory, toMarkerCategory, type GlobeFile } from "@/lib/globe-data";
import { buildWorld, rnd, type World } from "./world";
import {
  labelTop, makeMarker, makeMaterials, setMarkerView, stepMarker, stepRings, stepRipple,
  type Marker, type MarkerData, type MarkerView,
} from "./markers";
import { layoutMarkers, markerScaleForZoom } from "./declutter";
import { ANCHOR_OVERRIDES } from "./anchors";
import { MOBILE_BREAKPOINT, PANEL_SPACE_PX } from "./layout";
import HoverLabel from "./HoverLabel";

const D = Math.PI / 180;

// Home view. Desktop: on-screen radius 0.39 x height, centre at 48% height. Mobile: 0.45 x width, markers 1.15x.
// Start over Africa and Europe (the design's desktop Home centres on lat 24, lon -28; its mobile Home on 28, 5).
const HOME = { lat: 28, lon: 5 };
const HOME_RADIUS_H = 0.39;
const MOBILE_RADIUS_W = 0.45;
const MOBILE_MARKER_SCALE = 1.15;
const CENTRE_Y = 0.48;
const CENTRE_Y_MOBILE = 0.47;

// Country view (threeSpec: "Country r = 0.95 H", "country view centre at 33% x, 76% y"; screen 02 has the
// country 13.6 degrees north of the view centre and markers at 0.85x). The x centre is placed in the middle
// of the space left of the panel (PANEL_SPACE_PX), which is 33% at 1440 px wide.
const COUNTRY_RADIUS_H = 0.95;
const COUNTRY_CENTRE_Y = 0.76;
const COUNTRY_LAT_OFFSET = 13.6;
const COUNTRY_MARKER_SCALE = 0.85;
// Mobile country view: planet above the bottom sheet.
const MOBILE_COUNTRY_RADIUS_W = 0.75;
const MOBILE_COUNTRY_CENTRE_Y = 0.25;
const OTHERS_WHEN_SELECTED = 0.7; // markerSpec: other markers shrink to 0.7x
const FLY_MS = 900;
const TINT_TO_WHITE = 0.4; // selected land: category colour, 40% to white

const ZOOM_MIN = 0.75; // zoomed out
const ZOOM_MAX = 3.2; // zoomed in; at this zoom markers are nudged instead of hidden
const TILT_LIMIT = 1.2; // rad, about 69 degrees
const INERTIA = 0.92; // per frame
const AUTO_ROTATE = 0.05; // rad/s
const RESUME_AFTER_MS = 2500;
const START_HOLD_MS = 5000; // longer look at the visitor's own country before the planet turns on
const START_MAX_LAT = 50;
const RIPPLE_S = 1.8;
const FACING_MIN = 0.12; // labels and hover only when dot(normal, toCamera) > 0.12
const TAP_SLOP_PX = 6;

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
function markerDataFrom(data: GlobeFile): (MarkerData & { ccn3: string | null })[] {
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
      ccn3: c.ccn3,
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

const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

type PlanetProps = {
  data: GlobeFile | null;
  filter: MarkerCategory | null;
  selected: string | null;
  onSelect: (code: string | null) => void;
  start: string | null;
  ripples: string[];
  onUnsupported: () => void;
};

export default function Planet({ data, filter, selected, onSelect, start, ripples, onUnsupported }: PlanetProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef({ data, filter, selected, onSelect, start, ripples, onUnsupported });
  propsRef.current = { data, filter, selected, onSelect, start, ripples, onUnsupported };
  const [hovered, setHovered] = useState<{ marker: Marker; view: MarkerView } | null>(null);

  useEffect(() => {
    const host = hostRef.current!;
    const label = labelRef.current!;
    const t0 = performance.now();
    let alive = true;

    // ---------- renderer, camera, lights ----------
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      propsRef.current.onUnsupported(); // passed the quick check, but the browser still refuses
      return;
    }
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
    let world: World | null = null;
    const buildTimer = setTimeout(() => {
      if (!alive) return;
      const b0 = performance.now();
      world = buildWorld();
      buildMs = performance.now() - b0;
      globe.geometry.dispose();
      globe.geometry = world.geometry;
      globe.material.dispose();
      globe.material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0 });
      tintKey = ""; // apply any pending selection tint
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
    let markers: (Marker & { ccn3?: string | null })[] = [];
    let builtFrom: GlobeFile | null = null;
    let appliedFilter: MarkerCategory | null | undefined = undefined;
    let layoutKey = "";
    let lastLayout = { hidden: new Set<string>(), nudged: new Map<string, THREE.Vector3>() };
    let selectedCode: string | null = null; // the selection the planet has acted on
    let selEase = 0; // 0 home .. 1 country (marker scale blend)

    /** Create markers for new countries and update the rest in place, so new data animates instead of rebuilding. */
    const syncMarkers = (d: GlobeFile) => {
      const md = markerDataFrom(d);
      const maxAll = Math.max(...md.map((m) => m.all.volume24hUsd));
      const gone = new Map(markers.map((m) => [m.code, m]));
      for (const x of md) {
        const m = gone.get(x.code);
        if (m) {
          gone.delete(x.code);
          m.all = x.all;
          m.byCategory = x.byCategory;
          continue;
        }
        const added = Object.assign(makeMarker(x, maxAll, mats), { ccn3: x.ccn3 });
        if (builtFrom) added.show = 0; // fade in
        markers.push(added);
        spin.add(added.root);
        spin.add(added.leader);
      }
      for (const m of gone.values()) { // no events any more: fades out
        m.all = { ...m.all, events: 0, volume24hUsd: 0 };
        m.byCategory = {};
      }
      builtFrom = d;
      appliedFilter = undefined; // re-apply: heights, colours and declutter follow the new numbers
    };
    const applyFilter = (f: MarkerCategory | null) => {
      const views = markers.map((m) => viewFor(m, f));
      const maxVol = Math.max(0, ...views.map((v) => (v ? v.volume24hUsd : 0)));
      markers.forEach((m, i) => setMarkerView(m, views[i], maxVol, m.code === selectedCode));
      appliedFilter = f;
      layoutKey = ""; // re-run declutter on the visible markers
      tintKey = "";
      if (hoveredM) setHovered(hoveredM.inFilter ? { marker: hoveredM, view: { ...hoveredM.view } } : null);
    };

    // ---------- selected-country land tint (markerSpec: faces tinted, category colour 40% to white) ----------
    type Tint = { code: string; faces: number[]; base: Float32Array; target: Float32Array; amount: number; goal: number };
    let tintKey = "";
    let tint: Tint | null = null; // the selected country's tint (fading in, or held)
    let fadingTint: Tint | null = null; // the previous country's tint, fading out
    const writeTint = (t: Tint) => {
      const col = globe.geometry.getAttribute("color") as THREE.BufferAttribute;
      const a = t.amount;
      t.faces.forEach((f, i) => {
        for (let k = 0; k < 3; k++) {
          const o = (f * 3 + k) * 3;
          const s = i * 3;
          col.array[o] = t.base[s] + (t.target[s] - t.base[s]) * a;
          col.array[o + 1] = t.base[s + 1] + (t.target[s + 1] - t.base[s + 1]) * a;
          col.array[o + 2] = t.base[s + 2] + (t.target[s + 2] - t.base[s + 2]) * a;
        }
      });
      col.needsUpdate = true;
    };
    const updateTint = () => {
      const m = markers.find((x) => x.code === selectedCode);
      const key = m && world ? `${m.code}|${m.view.category}` : "";
      if (key === tintKey) return;
      tintKey = key;
      // A different country (or none): fade the current tint out. Same country, new category: retarget below.
      if (tint && (!m || tint.code !== m.code)) {
        if (fadingTint) { fadingTint.amount = 0; writeTint(fadingTint); } // finish any older fade at once
        fadingTint = tint;
        fadingTint.goal = 0;
        tint = null;
      }
      if (!m || !world || !m.ccn3) return;
      // Re-selecting the country that is still fading out: take that tint back instead of re-reading colours.
      if (!tint && fadingTint && fadingTint.code === m.code) { tint = fadingTint; fadingTint = null; }
      const idx = world.countryIds.indexOf(m.ccn3);
      if (idx < 0) return;
      const tintColor = new THREE.Color(theme.category[m.view.category]).lerp(new THREE.Color(theme.planet.land.selectedMix), TINT_TO_WHITE);
      const pos = globe.geometry.getAttribute("position") as THREE.BufferAttribute;
      const col = globe.geometry.getAttribute("color") as THREE.BufferAttribute;
      const faces: number[] = [];
      for (let f = 0; f < world.faceCountry.length; f++) if (world.faceCountry[f] === idx) faces.push(f);
      const base = tint ? tint.base : new Float32Array(faces.length * 3);
      const target = new Float32Array(faces.length * 3);
      const c = new THREE.Color();
      faces.forEach((f, i) => {
        if (!tint) { base[i * 3] = col.array[f * 9]; base[i * 3 + 1] = col.array[f * 9 + 1]; base[i * 3 + 2] = col.array[f * 9 + 2]; }
        c.copy(tintColor).offsetHSL(0, 0, (rnd(pos.getX(f * 3), pos.getY(f * 3), pos.getZ(f * 3)) - 0.5) * 0.04);
        target[i * 3] = c.r; target[i * 3 + 1] = c.g; target[i * 3 + 2] = c.b;
      });
      const amount = tint ? tint.amount : 0;
      tint = { code: m.code, faces, base, target, amount, goal: 1 };
    };

    // ---------- size, zoom and view ----------
    let W = 1;
    let H = 1;
    let zoom = 1;
    let zoomTarget = 1;
    let cx = 0.5;
    let cy = CENTRE_Y;
    let mobile = false;
    const homeRadiusPx = () => (mobile ? MOBILE_RADIUS_W * W : HOME_RADIUS_H * H);
    const radiusPx = () => homeRadiusPx() * zoom;
    const homeView = () => ({ zoom: 1, cx: 0.5, cy: mobile ? CENTRE_Y_MOBILE : CENTRE_Y });
    const countryView = () =>
      mobile
        ? { zoom: (MOBILE_COUNTRY_RADIUS_W * W) / homeRadiusPx(), cx: 0.5, cy: MOBILE_COUNTRY_CENTRE_Y, latOffset: 0 }
        : { zoom: (COUNTRY_RADIUS_H * H) / homeRadiusPx(), cx: Math.max(0.2, (W - PANEL_SPACE_PX) / 2 / W), cy: COUNTRY_CENTRE_Y, latOffset: COUNTRY_LAT_OFFSET };
    const placeCamera = () => {
      camera.aspect = W / H;
      const t = (radiusPx() * Math.tan(15 * D)) / (H / 2);
      const dist = 1 / Math.sin(Math.atan(t));
      camera.position.set(0, 0, dist);
      camera.lookAt(0, 0, 0);
      camera.setViewOffset(W, H, W / 2 - cx * W, H / 2 - cy * H, W, H);
      camera.updateProjectionMatrix();
      const hh = 30 * Math.tan(15 * D);
      camera.children.forEach((o) => o.userData.stars && o.scale.set((hh * W) / H, hh, 1));
    };

    // Fly-to: tween tilt, spin, zoom and screen centre together (ease in-out over FLY_MS).
    type ViewState = { tilt: number; spin: number; zoom: number; cx: number; cy: number };
    let fly: { from: ViewState; to: ViewState; start: number; frames: number[]; resumeAfter: boolean } | null = null;
    let lastFly = { ms: 0, frames: 0, maxFrameMs: 0, slowFrames: 0 };
    const flyTo = (to: { lat: number; lon: number; zoom: number; cx: number; cy: number }, resumeAfter: boolean) => {
      // Spin: shortest way round from the current angle.
      let s = -Math.PI / 2 - to.lon * D;
      const cur = spin.rotation.y;
      s += Math.round((cur - s) / (2 * Math.PI)) * 2 * Math.PI;
      fly = {
        from: { tilt: tilt.rotation.x, spin: cur, zoom, cx, cy },
        to: { tilt: Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, to.lat * D)), spin: s, zoom: to.zoom, cx: to.cx, cy: to.cy },
        start: performance.now(),
        frames: [],
        resumeAfter,
      };
      vx = vy = 0;
      zoomTarget = to.zoom;
    };
    const stepFly = (now: number) => {
      if (!fly) return;
      const p = Math.min(1, (now - fly.start) / FLY_MS);
      const e = easeInOutCubic(p);
      const { from: a, to: b } = fly;
      tilt.rotation.x = a.tilt + (b.tilt - a.tilt) * e;
      spin.rotation.y = a.spin + (b.spin - a.spin) * e;
      zoom = a.zoom + (b.zoom - a.zoom) * e;
      zoomTarget = zoom;
      cx = a.cx + (b.cx - a.cx) * e;
      cy = a.cy + (b.cy - a.cy) * e;
      placeCamera();
      fly.frames.push(now);
      if (p >= 1) {
        const dts = fly.frames.slice(1).map((t, i) => t - fly!.frames[i]);
        lastFly = { ms: Math.round(now - fly.start), frames: fly.frames.length, maxFrameMs: Math.round(Math.max(0, ...dts) * 10) / 10, slowFrames: dts.filter((d) => d > 25).length };
        if (fly.resumeAfter) lastAct = -1e9; // resume auto-rotate right away
        fly = null;
      }
    };
    const flyToCountry = (m: Marker) => {
      const v = countryView();
      flyTo({ lat: m.lat - v.latOffset, lon: m.lng, zoom: v.zoom, cx: v.cx, cy: v.cy }, false);
    };
    const flyHome = () => {
      const v = homeView();
      const lon = -(spin.rotation.y + Math.PI / 2) / D; // keep the current longitude in front
      flyTo({ lat: HOME.lat, lon, ...v }, true);
    };

    const resize = () => {
      W = host.clientWidth;
      H = host.clientHeight;
      if (!W || !H) return;
      const wasMobile = mobile;
      mobile = W < MOBILE_BREAKPOINT;
      if (wasMobile !== mobile) layoutKey = "";
      renderer.setSize(W, H, false);
      // Keep the framing consistent with the current mode after a resize.
      if (!fly) {
        if (selectedCode) {
          const v = countryView();
          zoom = zoomTarget = v.zoom; cx = v.cx; cy = v.cy;
        } else { cx = 0.5; cy = homeView().cy; }
      }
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
    let down: { x: number; y: number; type: string; moved: boolean } | null = null;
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
      host.style.cursor = drag && down?.moved ? "grabbing" : m ? "pointer" : "grab";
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
        down = null;
        pinch = { dist: pinchDist(), zoom: zoomTarget };
        return;
      }
      drag = { x: e.clientX, y: e.clientY };
      down = { x: e.clientX, y: e.clientY, type: e.pointerType, moved: false };
      vx = vy = 0;
    };
    const onMove = (e: PointerEvent) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        fly = null;
        zoomTarget = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, pinch.zoom * (pinchDist() / pinch.dist)));
        lastAct = performance.now();
        return;
      }
      if (drag && down) {
        if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < TAP_SLOP_PX) return; // still a tap
        if (!down.moved) { down.moved = true; host.style.cursor = "grabbing"; fly = null; }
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
      if (e.pointerType === "mouse" || e.pointerType === "pen") setHover(pick(e));
    };
    const onUp = (e: PointerEvent) => {
      const wasTap = down && !down.moved && pointers.size === 1;
      const type = down?.type;
      pointers.delete(e.pointerId);
      try { cv.releasePointerCapture(e.pointerId); } catch { /* already released */ }
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) { drag = null; down = null; }
      if (wasTap) {
        const m = pick(e);
        if (type === "touch") {
          // Mobile (screen 04a): first tap shows the label, second tap on the same marker selects.
          if (m && m === hoveredM) propsRef.current.onSelect(m.code);
          else setHover(m);
        } else if (m) propsRef.current.onSelect(m.code); // desktop: click selects
      }
      host.style.cursor = hoveredM ? "pointer" : "grab";
    };
    const onLeave = (e: PointerEvent) => { if (!drag && e.pointerType !== "touch") setHover(null); };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      fly = null;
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
    let started: string | null = null; // the start country already turned to
    let rippleList = propsRef.current.ripples;
    let rippleAt = -1e9;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!pageVisible || !W) return;
      t += dt;
      const ease = 1 - Math.exp(-dt / 0.075);

      // Props: data, filter, selection.
      const { data: d, filter: f, selected: sel } = propsRef.current;
      if (d && d !== builtFrom) syncMarkers(d);
      if (markers.length && sel !== selectedCode) {
        const m = sel ? markers.find((x) => x.code === sel) : null;
        if (!sel || m) {
          selectedCode = sel;
          if (m) flyToCountry(m);
          else flyHome();
          appliedFilter = undefined; // re-apply so the selected marker stays pinned
          layoutKey = "";
          setHover(null); // the panel shows the country; drop the hover label from the click/tap
        }
      }
      if (markers.length && f !== appliedFilter) applyFilter(f);
      // Start on the visitor's country, unless they have already moved the planet or opened something.
      const { start: startCode, ripples: nextRipples } = propsRef.current;
      if (markers.length && startCode && startCode !== started) {
        started = startCode;
        const m = markers.find((x) => x.code === startCode);
        if (m && !selectedCode && lastAct < 0) {
          const lat = Math.max(-START_MAX_LAT, Math.min(START_MAX_LAT, m.lat));
          flyTo({ lat, lon: m.lng, ...homeView() }, false);
          if (!firstFullFrameMs) fly!.start = now - FLY_MS; // nothing on screen yet: begin there
          lastAct = now + START_HOLD_MS;
        }
      }
      if (nextRipples !== rippleList) {
        rippleList = nextRipples;
        rippleAt = calm.matches ? -1e9 : t;
      }
      if (hoveredM && !hoveredM.inFilter) setHover(null);
      updateTint();

      if (fly) stepFly(now);
      else if (!drag && !pinch) {
        vx *= INERTIA;
        vy *= INERTIA;
        spin.rotation.y += vx;
        tilt.rotation.x = Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, tilt.rotation.x + vy));
        // Auto-rotate on Home only: not while a country is selected, not while hovering.
        if (!selectedCode && !hoveredM && now - lastAct > RESUME_AFTER_MS) spin.rotation.y += AUTO_ROTATE * dt;
      }
      if (!fly && Math.abs(zoomTarget - zoom) > 1e-4) {
        zoom += (zoomTarget - zoom) * 0.18;
        if (Math.abs(zoomTarget - zoom) <= 1e-4) zoom = zoomTarget;
        placeCamera();
      }

      // Tint fade in/out.
      for (const tt of [tint, fadingTint]) {
        if (!tt) continue;
        const next = tt.amount + (tt.goal - tt.amount) * ease;
        if (Math.abs(next - tt.amount) > 1e-4 || (tt.goal === 0 && tt.amount !== 0)) {
          tt.amount = Math.abs(next - tt.goal) < 1e-3 ? tt.goal : next;
          writeTint(tt);
        }
      }
      if (fadingTint && fadingTint.amount === 0) fadingTint = null;

      // Marker scale: zoom-based at Home; the design's 0.85 at the country view when a country is selected.
      selEase += ((selectedCode ? 1 : 0) - selEase) * ease;
      const baseScale = mobile ? MOBILE_MARKER_SCALE : 1;
      const cvZoom = countryView().zoom;
      const msHome = markerScaleForZoom(zoom);
      const msCountry = Math.min(1.25, Math.max(0.3, COUNTRY_MARKER_SCALE * Math.pow(cvZoom / zoom, 0.75)));
      const ms = msHome + (msCountry - msHome) * selEase;

      // Declutter on the markers in the current filter: hide below maximum zoom, nudge at maximum zoom.
      // While a country is selected, the others are 0.7x, and the selected one is placed first.
      const declutterScale = ms * baseScale * (selectedCode ? OTHERS_WHEN_SELECTED : 1);
      const key = `${declutterScale.toFixed(3)}|${atMaxZoom()}|${selectedCode}`;
      if (markers.length && key !== layoutKey) {
        const items = markers.filter((m) => m.inFilter).map((m) => ({ code: m.code, volume: m.view.volume24hUsd, normal: m.trueNormal }));
        lastLayout = layoutMarkers(items, declutterScale, atMaxZoom(), selectedCode);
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
        const isSel = m.code === selectedCode;
        stepRings(m, t, isSel);
        if (!isSel && t - rippleAt < RIPPLE_S && rippleList.includes(m.code)) stepRipple(m, (t - rippleAt) / RIPPLE_S);
        m.focus += ((selectedCode && !isSel ? OTHERS_WHEN_SELECTED : 1) - m.focus) * ease;
        m.root.visible = m.show > 0.01;
        const k = m === hoveredM ? 1.18 : 1;
        m.k += (k - m.k) * 0.2;
        m.inner.scale.setScalar(ms * baseScale * m.show * m.focus);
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
      if (!firstFullFrameMs && world && markers.length) firstFullFrameMs = performance.now() - t0;
    };
    raf = requestAnimationFrame(tick);

    // Development-only hooks for automated checks. Not set in production.
    if (process.env.NODE_ENV !== "production") {
      (window as any).__planet = {
        stats: () => ({
          buildMs, faceCount: world?.faceCount ?? 0, firstFullFrameMs, zoom, atMaxZoom: atMaxZoom(), filter: appliedFilter,
          markers: markers.length,
          inFilter: markers.filter((m) => m.inFilter).length,
          visible: markers.filter((m) => m.inFilter && m.declutterVisible).length,
          hidden: [...lastLayout.hidden].sort(),
          nudged: [...lastLayout.nudged.keys()].sort(),
          selected: selectedCode,
          flying: !!fly,
          lastFly,
          tintFaces: tint?.faces.length ?? 0,
          tintAmount: tint?.amount ?? 0,
          view: { lat: tilt.rotation.x / D, lon: -(spin.rotation.y + Math.PI / 2) / D, zoom, cx, cy },
          autoRotating: !selectedCode && !hoveredM && !fly,
        }),
        markers: () =>
          markers.map((m) => ({
            code: m.code, lat: m.lat, lng: m.lng, category: m.view.category, events: m.view.events, volume: m.view.volume24hUsd,
            height: m.height, targetHeight: m.targetHeight, inFilter: m.inFilter, visible: m.inFilter && m.declutterVisible, show: m.show,
            focus: m.focus, rings: m.rings[0].visible, nudgeKm: Math.round(m.targetNormal.distanceTo(m.trueNormal) * 6371),
          })),
        setView: (lat: number, lon: number, z = 1) => {
          fly = null;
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
          const worldPos = tmp.clone();
          const local = spin.worldToLocal(worldPos.clone()).normalize();
          const s = worldPos.clone().project(camera);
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

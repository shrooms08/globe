"use client";

// The planet, as a client-only React component. Spec: design/premium/spec.json (threeSpec, markerSpec, perfRows).
// Props: the globe data (polled by the page), the active category filter (null = All), the selected country (null = home
// view), onSelect for marker taps, the country to start on, and the countries whose markers ripple once (a new list
// starts a new set). It draws only while something moves.

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { theme, type MarkerCategory } from "@/theme";
import { markerCategory, toMarkerCategory, type GlobeFile } from "@/lib/globe-data";
import { ANCHOR_OVERRIDES } from "./anchors";
import { cluster, splitsAt } from "./crowding";
import HoverLabel from "./HoverLabel";
import { MOBILE_BREAKPOINT, PANEL_SPACE_PX } from "./layout";
import { addLights, makeHalo, makeStars, planetMaterial, planetUniforms } from "./materials";
import { makeMarker, MarkerField, markerTop, zoomScale, type Marker, type MarkerData, type MarkerView } from "./markers";
import { loadWorld, type World } from "./world";

const D = Math.PI / 180;

// Framing: the planet's radius as a share of the screen's short side, its centre, and how far south of a country to look
// so it sits clear of the panel.
type View = { r: number; cx: number; cy: number };
const HOME = { lat: 28, lon: 5 }; // Africa and Europe
const homeView = (phone: boolean): View => (phone ? { r: 0.45, cx: 0.5, cy: 0.42 } : { r: 0.39, cx: 0.5, cy: 0.48 });
const countryView = (phone: boolean, width: number): View & { south: number } =>
  phone
    ? { r: 0.62, cx: 0.5, cy: 0.24, south: 4 }
    : { r: 0.95, cx: Math.max(0.2, (width - PANEL_SPACE_PX) / 2 / width), cy: 0.76, south: 13 }; // 0.33 at 1440 px wide
const CLUSTER_ZOOM = 2.1;
const ZOOM_MIN = 0.75;
const ZOOM_MAX = 3.2; // against the home view
const HOP = 0.08; // the planet dips this much mid-flight
const FLY_MS = 900;
const TINT_TO_WHITE = 0.4;

const TILT_LIMIT = 69 * D;
const DRAG = 0.0045; // rad per px, at a 400 px radius
const INERTIA = 0.92; // per 16.7 ms
const TAP_SLOP_PX = 6;
const TOUCH_REACH_PX = 26; // a finger this close to a marker still means it
const AUTO_ROTATE = 0.035; // rad/s
const ROTATE_AFTER_MS = 3000;
const PHONE_ROTATE_FOR_MS = 60_000;
const START_HOLD_MS = 5000; // longer look at the visitor's own country before the planet turns on
const START_MAX_LAT = 50;
const AMBIENT_MS = 20_000; // with nothing else moving, the small loops (bobbing, rings, halo) rest after this
const RIPPLE_S = 1.8;
const RECLUSTER = 0.05; // when the planet's size on screen changed this much
const PHONE_MARKERS = 25;
const SLOW_FRAME_MS = 14;
const SLOW_FRAMES = 60;
const MAX_COUNTRIES = 260;
const BADGE_MARGIN_PX = 14; // badges this close to the side of the screen would be cut off

/** Per-country marker data from /globe.json: anchor overrides, All view, and per-category views. */
function markerDataFrom(data: GlobeFile): MarkerData[] {
  return data.countries.map((c) => {
    const byCategory: MarkerData["byCategory"] = {};
    for (const [cat, v] of Object.entries(c.byCategory)) {
      const b = (byCategory[toMarkerCategory(cat)] ??= { events: 0, volume24hUsd: 0 });
      b.events += v.events;
      b.volume24hUsd += v.volume24hUsd;
    }
    const { lat, lng } = ANCHOR_OVERRIDES[c.code] ?? c;
    return {
      code: c.code, name: c.name, lat, lng, ccn3: c.ccn3, byCategory,
      all: { category: markerCategory(c), events: c.activeEvents, volume24hUsd: c.volume24hUsd },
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

export type PlanetProps = {
  data: GlobeFile | null;
  filter: MarkerCategory | null;
  selected: string | null;
  onSelect: (code: string | null) => void;
  start: string | null;
  ripples: string[];
  onUnsupported: () => void;
};
type Inner = PlanetProps & {
  antialias: boolean;
  /** Phones: frames take too long with antialiasing on. */
  onSlow: () => void;
  /** Where the planet was turned to, kept when it is rebuilt without antialiasing. */
  memory: { tilt: number; spin: number } | null;
  onLeave: (m: { tilt: number; spin: number }) => void;
};

export default function Planet(props: Inner) {
  const hostRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const badgesRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const wake = useRef<() => void>(() => {});
  const [hovered, setHovered] = useState<{ name: string; view: MarkerView; also: string[] } | null>(null);

  useEffect(() => wake.current()); // any new props may move something

  useEffect(() => {
    const host = hostRef.current!;
    const label = labelRef.current!;
    const badgeBox = badgesRef.current!;
    const phone = host.clientWidth < MOBILE_BREAKPOINT; // decides the level of detail once
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let alive = true;

    // ---------- renderer and scene ----------
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: propsRef.current.antialias, alpha: true });
    } catch {
      propsRef.current.onUnsupported(); // passed the quick check, but the browser still refuses
      return;
    }
    const pixelRatio = Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setClearColor(0x000000, 0);
    const cv = renderer.domElement;
    Object.assign(cv.style, { position: "absolute", inset: "0", width: "100%", height: "100%", display: "block" });
    host.appendChild(cv);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
    scene.add(camera);
    addLights(scene, phone);
    const halo = makeHalo();
    scene.add(halo.mesh);
    const stars = makeStars(phone, pixelRatio);
    camera.add(stars.points);

    // Latitude tilts the outer group, longitude turns the inner one.
    const tilt = new THREE.Group();
    const spin = new THREE.Group();
    tilt.add(spin);
    scene.add(tilt);
    tilt.rotation.x = propsRef.current.memory?.tilt ?? HOME.lat * D;
    spin.rotation.y = propsRef.current.memory?.spin ?? -Math.PI / 2 - HOME.lon * D;

    const uniforms = planetUniforms();
    const globe = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(
      new THREE.IcosahedronGeometry(1, 12), // open sea until the land arrives
      new THREE.MeshStandardMaterial({ color: theme.planet.sea.sea, flatShading: true, roughness: 0.9, metalness: 0 }),
    );
    spin.add(globe);
    let world: World | null = null;
    loadWorld(phone ? "phone" : "desktop").then(
      (w) => {
        if (!alive) return w.geometry.dispose();
        world = w;
        globe.geometry.dispose();
        globe.material.dispose();
        globe.geometry = w.geometry;
        globe.material = planetMaterial(uniforms);
        tinted = undefined; // a country may be open already
        for (const m of markers) m.ground = w.groundAt(m.dir);
        invalidate();
      },
      (err) => console.error("[planet]", err),
    );
    const field = new MarkerField(MAX_COUNTRIES, phone);
    spin.add(field.group);

    // ---------- camera ----------
    let W = 1;
    let H = 1;
    let mobile = phone; // decides the framing, and can change with the window
    let view: View = homeView(mobile);
    let zoom = 1;
    let zoomTarget = 1;
    let hop = 0;
    const short = () => Math.min(W, H);
    const radiusPx = () => view.r * zoom * short() * (1 - HOP * Math.sin(Math.PI * hop));
    const clampZoom = (z: number) => {
      const atHome = view.r / homeView(mobile).r;
      return Math.min(ZOOM_MAX / atHome, Math.max(ZOOM_MIN / atHome, z));
    };
    const placeCamera = () => {
      const t = (radiusPx() * Math.tan(15 * D)) / (H / 2);
      camera.aspect = W / H;
      camera.position.set(0, 0, 1 / Math.sin(Math.atan(t)));
      camera.lookAt(0, 0, 0);
      camera.setViewOffset(W, H, W / 2 - view.cx * W, H / 2 - view.cy * H, W, H);
      const half = 30 * Math.tan(15 * D);
      stars.points.scale.set((half * W) / H, half, 1);
    };

    type Pose = View & { tilt: number; spin: number; zoom: number };
    let fly: { from: Pose; to: Pose; start: number } | null = null;
    const flyTo = (lat: number, lon: number, to: View, toZoom = 1) => {
      let s = -Math.PI / 2 - lon * D;
      s += Math.round((spin.rotation.y - s) / (2 * Math.PI)) * 2 * Math.PI; // the short way round
      const limited = Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, lat * D));
      fly = { from: { ...view, tilt: tilt.rotation.x, spin: spin.rotation.y, zoom }, to: { ...to, tilt: limited, spin: s, zoom: toZoom }, start: performance.now() };
      vx = vy = 0;
      zoomTarget = toZoom;
    };
    const stepFly = (now: number) => {
      const { from: a, to: b, start } = fly!;
      const p = Math.min(1, (now - start) / FLY_MS);
      const mix = (k: keyof Pose) => a[k] + (b[k] - a[k]) * easeInOutCubic(p);
      tilt.rotation.x = mix("tilt");
      spin.rotation.y = mix("spin");
      view = { r: mix("r"), cx: mix("cx"), cy: mix("cy") };
      zoom = mix("zoom");
      hop = p;
      if (p < 1) return;
      hop = 0;
      fly = null;
    };
    const flyToCountry = (m: Marker) => {
      const v = countryView(mobile, W);
      flyTo(m.lat - v.south, m.lng, v);
    };
    const flyHome = () => flyTo(HOME.lat, -(spin.rotation.y + Math.PI / 2) / D, homeView(mobile)); // same longitude

    // ---------- markers ----------
    let markers: Marker[] = [];
    let byCode = new Map<string, Marker>();
    let builtFrom: GlobeFile | null = null;
    let appliedFilter: MarkerCategory | null | undefined;
    let maxVolume = 0;
    let selectedCode: string | null = null; // the selection the planet has acted on
    let clusteredAt = 0; // the planet's radius on screen when markers were last folded; 0: fold again
    let tinted: string | null | undefined;
    let tintGoal = 0;
    const tintColour = new THREE.Color();

    /** Add markers for new countries and update the rest in place, so new data moves them instead of replacing them. */
    const syncMarkers = (d: GlobeFile) => {
      const gone = new Set(byCode.keys());
      for (const x of markerDataFrom(d)) {
        const m = byCode.get(x.code);
        gone.delete(x.code);
        if (m) Object.assign(m, { all: x.all, byCategory: x.byCategory });
        else if (markers.length < field.capacity) {
          const added = makeMarker(x);
          if (world) added.ground = world.groundAt(added.dir);
          if (!builtFrom) Object.assign(added, { column: 1, pad: 1, icon: 1 }); // the first set is simply there
          markers.push(added);
          byCode.set(x.code, added);
        }
      }
      for (const code of gone) Object.assign(byCode.get(code)!, { all: { ...byCode.get(code)!.all, events: 0, volume24hUsd: 0 }, byCategory: {} }); // sinks away
      builtFrom = d;
      appliedFilter = undefined;
    };
    const applyFilter = (f: MarkerCategory | null) => {
      const first = maxVolume === 0;
      const views = markers.map((m) => viewFor(m, f));
      maxVolume = Math.max(0, ...views.map((v) => v?.volume24hUsd ?? 0));
      markers.forEach((m, i) => {
        // The open country stays on the planet even when it has nothing in this category.
        m.inFilter = views[i] !== null || (m.code === selectedCode && m.all.events > 0);
        if (views[i]) m.view = views[i];
        if (first) Object.assign(m, { height: 0.035 + 0.17 * Math.sqrt(m.view.volume24hUsd / maxVolume) });
      });
      appliedFilter = f;
      clusteredAt = 0;
    };
    const foldMarkers = () => {
      const R = radiusPx();
      const live = markers.filter((m) => m.inFilter && m.view.events > 0);
      const groups = cluster(live.map((m) => ({ code: m.code, volume: m.view.volume24hUsd, dir: m.dir })), R, selectedCode);
      for (const m of markers) {
        m.members = groups.get(m.code) ?? [];
        m.folded = !groups.has(m.code);
      }
      if (phone) {
        // Only the busiest on the near side keep their column.
        const up = live.filter((m) => !m.folded && m.facing > 0).sort((a, b) => Number(b.code === selectedCode) - Number(a.code === selectedCode) || b.view.volume24hUsd - a.view.volume24hUsd);
        for (const m of up.slice(PHONE_MARKERS)) m.folded = true;
      }
      clusteredAt = R;
      if (hoveredM?.folded || (hoveredM && !hoveredM.inFilter)) setHover(null);
    };

    // ---------- badges: "+3" beside a marker that others folded into ----------
    const badges: HTMLElement[] = [];
    const badge = (i: number) => {
      if (badges[i]) return badges[i];
      const b = document.createElement("div");
      b.dataset.testid = "cluster-badge";
      Object.assign(b.style, {
        position: "absolute", left: "0", top: "0", height: "22px", minWidth: "22px", padding: "0 7px", boxSizing: "border-box", borderRadius: "999px",
        background: theme.surface.navyButton, border: `2px solid ${theme.surface.panel}`, color: theme.text.onDark, boxShadow: `0 2px 0 ${theme.surface.navyButtonEdge}`,
        font: "800 12px/18px var(--font-gabarito), sans-serif", textAlign: "center", willChange: "transform",
      });
      badgeBox.appendChild(b);
      return (badges[i] = b);
    };
    const tmp = new THREE.Vector3();
    /** Where a marker's top is on screen. */
    const onScreen = (m: Marker, above: number) => {
      markerTop(m, radiusPx(), above, tmp);
      spin.localToWorld(tmp).project(camera);
      return { x: ((tmp.x + 1) / 2) * W, y: ((1 - tmp.y) / 2) * H };
    };
    const placeOverlays = () => {
      let n = 0;
      for (const m of markers) {
        if (!m.members.length || m.folded || m.column < 0.5 || m.facing < 0.2) continue;
        const p = onScreen(m, 0.07);
        if (p.x < BADGE_MARGIN_PX || p.x > W - 2 * BADGE_MARGIN_PX) continue;
        const b = badge(n++);
        const text = `+${m.members.length}`;
        if (b.textContent !== text) b.textContent = text;
        b.style.transform = `translate(${(p.x + 0.03 * radiusPx() * zoomScale(radiusPx()) * m.size).toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-20%, -60%)`;
        b.style.display = "";
      }
      for (const b of badges.slice(n)) b.style.display = "none";
      const show = hoveredM && hoveredM.column > 0.5 && hoveredM.facing > 0.15 ? hoveredM : null;
      if (show) {
        const p = onScreen(show, 0.075);
        label.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, calc(-100% - 14px))`;
      }
      label.style.opacity = show ? "1" : "0";
    };

    // ---------- gestures ----------
    const ray = new THREE.Raycaster();
    let hoveredM: Marker | null = null;
    let drag: { x: number; y: number } | null = null;
    let down: { x: number; y: number; type: string; moved: boolean } | null = null;
    let vx = 0;
    let vy = 0;
    let lastAct = -1e9; // the last time the planet was touched; far in the past: never
    let lastSeen = performance.now(); // the last sign of a person
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch: { dist: number; zoom: number } | null = null;

    const setHover = (m: Marker | null) => {
      host.style.cursor = down?.moved ? "grabbing" : m ? "pointer" : "grab";
      if (m === hoveredM) return;
      hoveredM = m;
      setHovered(m && { name: m.name, view: m.view, also: selectedCode ? [] : m.members.map((c) => byCode.get(c)!.name) });
      invalidate();
    };
    const pick = (e: PointerEvent): Marker | null => {
      const rect = cv.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      ray.setFromCamera(new THREE.Vector2((x / rect.width) * 2 - 1, 1 - (y / rect.height) * 2), camera);
      const hit = field.pick(ray);
      if (hit || e.pointerType !== "touch") return hit;
      const near = field.pickable.map((m) => ({ m, p: onScreen(m, 0) })).map(({ m, p }) => ({ m, d: Math.hypot(p.x - x, p.y - y) })).sort((a, b) => a.d - b.d)[0];
      return near && near.d < TOUCH_REACH_PX ? near.m : null;
    };
    const open = (m: Marker) => {
      if (!selectedCode && m.members.length) {
        const members = m.members.map((c) => byCode.get(c)!);
        const home = homeView(mobile);
        const sizes = [CLUSTER_ZOOM, ZOOM_MAX].map((z) => z * home.r * short()).filter((r) => r > radiusPx() * 1.05);
        const size = splitsAt(m.dir, members.map((x) => x.dir), sizes);
        if (size) {
          const c = members.reduce((sum, x) => sum.add(x.dir), m.dir.clone()).normalize();
          setHover(null);
          flyTo(Math.asin(c.y) / D, Math.atan2(-c.z, c.x) / D, home, size / (home.r * short()));
          return invalidate();
        }
      } // too close together to ever split: open the busiest, whose panel lists its neighbours
      propsRef.current.onSelect(m.code);
    };

    const pinchDist = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const acted = () => {
      lastAct = lastSeen = performance.now();
      invalidate();
    };
    const onDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      cv.setPointerCapture(e.pointerId);
      acted();
      if (pointers.size === 2) {
        drag = down = null;
        pinch = { dist: pinchDist(), zoom: zoomTarget };
        return;
      }
      drag = { x: e.clientX, y: e.clientY };
      down = { x: e.clientX, y: e.clientY, type: e.pointerType, moved: false };
      vx = vy = 0;
    };
    const onMove = (e: PointerEvent) => {
      lastSeen = performance.now();
      invalidate();
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        stopFlying();
        zoomTarget = clampZoom(pinch.zoom * (pinchDist() / pinch.dist));
        return acted();
      }
      if (drag && down) {
        if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < TAP_SLOP_PX) return; // still a tap
        if (!down.moved) { down.moved = true; host.style.cursor = "grabbing"; stopFlying(); }
        const k = DRAG * (400 / Math.max(120, radiusPx()));
        vx = (e.clientX - drag.x) * k;
        vy = (e.clientY - drag.y) * k;
        drag = { x: e.clientX, y: e.clientY };
        spin.rotation.y += vx;
        tilt.rotation.x = Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, tilt.rotation.x + vy));
        return acted();
      }
      if (e.pointerType !== "touch") setHover(pick(e));
    };
    const onUp = (e: PointerEvent) => {
      const tap = down && !down.moved && pointers.size === 1 ? down.type : null;
      pointers.delete(e.pointerId);
      try { cv.releasePointerCapture(e.pointerId); } catch { /* already released */ }
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) drag = down = null;
      const m = tap && e.type === "pointerup" ? pick(e) : null;
      // On touch the first tap shows the label and the second one opens it. A mouse has hovered already.
      if (m && (tap !== "touch" || m === hoveredM)) open(m);
      else if (tap === "touch") setHover(m);
      host.style.cursor = hoveredM ? "pointer" : "grab";
      invalidate();
    };
    const onLeave = (e: PointerEvent) => { if (!drag && e.pointerType !== "touch") setHover(null); };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stopFlying();
      zoomTarget = clampZoom(zoomTarget * Math.exp(-e.deltaY * 0.0015));
      acted();
    };
    const stopFlying = () => {
      if (!fly) return;
      // Keep the size it has on screen: the dip is part of the flight.
      zoom *= 1 - HOP * Math.sin(Math.PI * hop);
      zoomTarget = zoom;
      hop = 0;
      fly = null;
    };
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerup", onUp);
    cv.addEventListener("pointercancel", onUp);
    cv.addEventListener("pointerleave", onLeave);
    cv.addEventListener("wheel", onWheel, { passive: false });
    host.style.cursor = "grab";

    // ---------- frames: only while something moves ----------
    let raf = 0;
    let last = 0;
    let t = 0;
    let turning = 0; // auto-rotation speed, 0..1
    let ambient = calm.matches ? 0 : 1;
    let started: string | null = null; // the start country already turned to
    let rippleList = propsRef.current.ripples;
    let rippleAt = -1e9;
    let onPage = true; // scrolled into view
    const frames = { drawn: 0, log: null as { work: number; full: number; gap: number }[] | null };
    let slow = { n: 0, work: 0, gap: 0 };

    const invalidate = () => {
      if (raf || !alive || !onPage || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const approach = (now: number, goal: number, dt: number, tau: number) => (Math.abs(goal - now) < 2e-3 ? goal : now + (goal - now) * (1 - Math.exp(-dt / tau)));

    const frame = (now: number) => {
      raf = 0;
      const began = performance.now();
      const gap = now - last;
      const dt = Math.min(0.05, Math.max(0.001, gap / 1000));
      last = now;
      t += dt;

      // Props: data, selection, filter, start country, ripples.
      const p = propsRef.current;
      if (p.data && p.data !== builtFrom) syncMarkers(p.data);
      if (markers.length && p.selected !== selectedCode) {
        const m = p.selected ? byCode.get(p.selected) : null;
        if (m || !p.selected) {
          selectedCode = p.selected;
          if (m) flyToCountry(m);
          else flyHome();
          appliedFilter = undefined; // the open country is never folded or filtered out
          lastSeen = performance.now();
          setHover(null); // the panel shows the country; drop the label from the tap
        }
      }
      if (markers.length && p.filter !== appliedFilter) applyFilter(p.filter);
      if (markers.length && p.start && p.start !== started) {
        // Start on the visitor's country, unless they have already moved the planet or opened something.
        started = p.start;
        const m = byCode.get(p.start);
        if (m && !selectedCode && lastAct < 0) {
          flyTo(Math.max(-START_MAX_LAT, Math.min(START_MAX_LAT, m.lat)), m.lng, homeView(mobile));
          if (!frames.drawn) fly!.start = now - FLY_MS; // nothing on screen yet: begin there
          lastAct = performance.now() + START_HOLD_MS - ROTATE_AFTER_MS;
        }
      }
      if (p.ripples !== rippleList) {
        rippleList = p.ripples;
        rippleAt = calm.matches ? -1e9 : t;
      }

      // The planet's own motion.
      if (fly) stepFly(now);
      else if (!drag && !pinch) {
        const keep = Math.pow(INERTIA, (dt * 1000) / 16.7);
        vx *= keep;
        vy *= keep;
        if (Math.abs(vx) + Math.abs(vy) < 2e-5) vx = vy = 0;
        spin.rotation.y += vx;
        tilt.rotation.x = Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, tilt.rotation.x + vy));
      }
      const idle = performance.now();
      const rotates = !calm.matches && !selectedCode && !hoveredM && !drag && !pinch && !fly && zoom < 1.02 && idle - lastAct > ROTATE_AFTER_MS && !(phone && idle - lastSeen > PHONE_ROTATE_FOR_MS);
      turning = approach(turning, rotates ? 1 : 0, dt, rotates ? 0.5 : 0.1);
      spin.rotation.y += AUTO_ROTATE * turning * dt;
      if (!fly && zoom !== zoomTarget) zoom = Math.abs(zoomTarget - zoom) < 1e-3 ? zoomTarget : zoom + (zoomTarget - zoom) * (1 - Math.exp(-dt / 0.085));
      ambient = approach(ambient, !calm.matches && (rotates || idle - lastSeen < AMBIENT_MS) ? 1 : 0, dt, 0.4);
      placeCamera();

      // Selected land.
      const open = selectedCode ? byCode.get(selectedCode) : undefined;
      if (world && tinted !== (open?.ccn3 ?? null)) {
        if (open) {
          uniforms.uTint.value = 0;
          world.setTinted(open.ccn3);
          uniforms.uTintColor.value.copy(tintColour.set(theme.category[open.view.category]).lerp(new THREE.Color(theme.planet.land.selectedMix), TINT_TO_WHITE));
        }
        tinted = open?.ccn3 ?? null;
        tintGoal = open ? 1 : 0;
      }
      if (open) uniforms.uTintColor.value.lerp(tintColour.set(theme.category[open.view.category]).lerp(new THREE.Color(theme.planet.land.selectedMix), TINT_TO_WHITE), 1 - Math.exp(-dt / 0.1));
      uniforms.uTint.value = approach(uniforms.uTint.value, tintGoal, dt, 0.15);

      // Markers.
      const R = radiusPx();
      if (markers.length && Math.abs(R - clusteredAt) > clusteredAt * RECLUSTER) foldMarkers();
      spin.updateWorldMatrix(true, false);
      const changing = field.update(markers, {
        dt, t, radiusPx: R, maxVolume, selected: selectedCode, hovered: hoveredM, pressed: !!down && !down.moved, ambient,
        camera: spin.worldToLocal(tmp.copy(camera.position)).clone(),
        ripple: { codes: rippleList, age: t - rippleAt, length: RIPPLE_S },
      });

      halo.strength.value = 1 + 0.06 * ambient * Math.sin((t * Math.PI * 2) / 7);
      stars.uniforms.uTime.value = t;
      stars.uniforms.uTw.value = phone ? 0 : ambient;
      renderer.render(scene, camera);
      placeOverlays();
      frames.drawn++;

      // Antialiasing can only be switched off by rebuilding the picture, so do it once, for phones that can't keep up.
      const work = performance.now() - began;
      if (frames.log) {
        // Measuring (development only): reading a pixel waits for the graphics chip.
        const gl = renderer.getContext();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        frames.log.push({ work, full: performance.now() - began, gap });
      }
      if (phone && p.antialias && world && gap < 200) {
        slow = { n: slow.n + 1, work: slow.work + work, gap: slow.gap + gap };
        if (slow.n === SLOW_FRAMES) {
          if (slow.work / slow.n > SLOW_FRAME_MS || slow.gap / slow.n > 2 * SLOW_FRAME_MS) return p.onSlow();
          slow = { n: 0, work: 0, gap: 0 };
        }
      }

      const moving =
        changing || fly || vx || vy || zoom !== zoomTarget || turning > 0 || ambient > 0 || t - rippleAt < RIPPLE_S || uniforms.uTint.value !== tintGoal || (builtFrom && clusteredAt === 0);
      // Something in this frame may have asked for the next one already.
      if (moving && !raf && alive && onPage && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const pause = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const resize = () => {
      if (!host.clientWidth || !host.clientHeight) return;
      W = host.clientWidth;
      H = host.clientHeight;
      mobile = W < MOBILE_BREAKPOINT;
      renderer.setSize(W, H, false);
      if (!fly) view = selectedCode ? countryView(mobile, W) : homeView(mobile);
      clusteredAt = 0;
      invalidate();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();
    const io = new IntersectionObserver(([e]) => {
      onPage = e.isIntersecting;
      if (onPage) invalidate();
      else pause();
    });
    io.observe(host);
    const onVisibility = () => (document.hidden ? pause() : invalidate());
    document.addEventListener("visibilitychange", onVisibility);
    wake.current = invalidate;
    invalidate();

    // Development-only hooks for automated checks. Not set in production.
    if (process.env.NODE_ENV !== "production") {
      (window as any).__planet = {
        stats: () => ({
          frames: frames.drawn, running: raf !== 0, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, radiusPx: radiusPx(), zoom, antialias: propsRef.current.antialias, phone,
          pixelRatio, filter: appliedFilter, selected: selectedCode, flying: !!fly, turning, ambient, tint: uniforms.uTint.value,
          view: { lat: tilt.rotation.x / D, lon: -(spin.rotation.y + Math.PI / 2) / D, ...view },
          markers: markers.filter((m) => m.all.events > 0).length,
          inFilter: markers.filter((m) => m.inFilter && m.view.events > 0).length,
          folded: markers.filter((m) => m.inFilter && m.view.events > 0 && m.folded).length,
          up: markers.filter((m) => m.column > 0.5 && m.facing > 0).length,
        }),
        markers: () => markers.map((m) => ({ code: m.code, name: m.name, lat: m.lat, lng: m.lng, category: m.view.category, volume: m.view.volume24hUsd, members: m.members, folded: m.folded, inFilter: m.inFilter, column: m.column, size: m.size, facing: m.facing, rings: t - rippleAt < RIPPLE_S && rippleList.includes(m.code) })),
        setView: (lat: number, lon: number, z = 1) => {
          fly = null;
          hop = 0;
          tilt.rotation.x = lat * D;
          spin.rotation.y = -Math.PI / 2 - lon * D;
          zoom = zoomTarget = clampZoom(z);
          vx = vy = 0;
          lastAct = performance.now() + 60_000; // hold still for a minute
          invalidate();
        },
        locate: (code: string) => {
          const m = byCode.get(code);
          if (!m) return null;
          const p = onScreen(m, 0);
          return { code, lat: m.lat, lng: m.lng, screen: [p.x, p.y], facing: m.facing, folded: m.folded };
        },
        resume: () => { lastAct = -1e9; lastSeen = performance.now(); invalidate(); },
        /** Frame times while something moves, over this many ms. */
        measure: async (ms: number) => {
          frames.log = [];
          await new Promise((r) => setTimeout(r, ms));
          const log = frames.log.slice(1);
          frames.log = null;
          const of = (k: "work" | "full" | "gap") => log.map((f) => f[k]).sort((a, b) => a - b);
          const mean = (a: number[]) => a.reduce((n, x) => n + x, 0) / (a.length || 1);
          const at = (a: number[], q: number) => a[Math.floor(a.length * q)] ?? 0;
          return { frames: log.length, fps: log.length ? 1000 / mean(of("gap")) : 0, script: mean(of("work")), full: mean(of("full")), full95: at(of("full"), 0.95) };
        },
      };
    }

    return () => {
      alive = false;
      pause();
      wake.current = () => {};
      propsRef.current.onLeave({ tilt: tilt.rotation.x, spin: spin.rotation.y });
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      cv.removeEventListener("pointerdown", onDown);
      cv.removeEventListener("pointermove", onMove);
      cv.removeEventListener("pointerup", onUp);
      cv.removeEventListener("pointercancel", onUp);
      cv.removeEventListener("pointerleave", onLeave);
      cv.removeEventListener("wheel", onWheel);
      scene.traverse((o) => {
        const { geometry, material } = o as THREE.Mesh;
        geometry?.dispose();
        for (const m of [material ?? []].flat()) m.dispose();
        (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
      cv.remove();
      badgeBox.replaceChildren();
      if (process.env.NODE_ENV !== "production") delete (window as any).__planet;
    };
  }, []);

  return (
    <div ref={hostRef} className="absolute inset-0 touch-none overflow-hidden">
      <div ref={badgesRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1]" />
      <div ref={labelRef} className="pointer-events-none absolute left-0 top-0 z-[2] opacity-0" style={{ transition: "opacity .15s", willChange: "transform" }}>
        {hovered && <HoverLabel {...hovered} />}
      </div>
    </div>
  );
}

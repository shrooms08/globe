"use client";

// The planet, as a client-only React component. Spec: design/premium/spec.json (threeSpec, markerSpec, motionGroups,
// perfRows). It draws only while something moves, then rests.

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { theme, type MarkerCategory } from "@/theme";
import { markerCategory, toMarkerCategory, type GlobeFile } from "@/lib/globe-data";
import { ANCHOR_OVERRIDES } from "./anchors";
import { cluster, splitsAt } from "./crowding";
import HoverLabel from "./HoverLabel";
import { MOBILE_BREAKPOINT, PANEL_SPACE_PX, type Pin, type SheetStop } from "./layout";
import { addLights, makeHalo, makeStars, planetMaterial, planetUniforms } from "./materials";
import { ll2v, makeMarker, MarkerField, markerTop, zoomScale, type Marker, type MarkerData, type MarkerView } from "./markers";
import { EASE, Tweens } from "./motion";
import { loadWorld, type World } from "./world";
import type { FillMoment } from "@/components/Trade/useFillMoment";

const D = Math.PI / 180;

// Framing: the planet's radius as a share of the screen's short side, its centre, and how far south of a country to look
// so it sits clear of the panel.
type View = { r: number; cx: number; cy: number };
const HOME = { lat: 28, lon: 5 }; // Africa and Europe
const homeView = (phone: boolean): View => (phone ? { r: 0.45, cx: 0.5, cy: 0.42 } : { r: 0.39, cx: 0.5, cy: 0.48 });
const countryView = (phone: boolean, width: number, sheet: SheetStop): View & { south: number } => {
  if (!phone) return { r: 0.95, cx: Math.max(0.2, (width - PANEL_SPACE_PX) / 2 / width), cy: 0.76, south: 13 }; // 0.33 at 1440 px wide
  return sheet === "peek" ? { r: 0.78, cx: 0.5, cy: 0.4, south: 4 } : { r: 0.62, cx: 0.5, cy: 0.24, south: 4 };
};
const CLUSTER_ZOOM = 2.1;
const ZOOM_MIN = 0.75;
const ZOOM_MAX = 3.2; // against the home view
const HOP = 0.08; // the planet dips this much mid-flight
const FLY_MS = 1100;
const RETURN_MS = 900; // and cluster zooms
const SHEET_MS = 360;
const ZOOMED = 1.1; // closer than this, the page offers a way back

// First load
const ENTER_SCALE = 0.86;
const ENTER_TURN = 40 * D;
const LOADING_TURN = 0.12; // rad/s
const RISE_MS = 1500;
const RISEN = 1.25;
const MARKERS_AFTER_MS = 650;
const IN_TURN = 34; // markers beyond these come up with the last one
const TINT_TO_WHITE = 0.4;

const TILT_LIMIT = 69 * D;
const DRAG = 0.0045; // rad per px, at a 400 px radius
const INERTIA = 0.92; // per 16.7 ms
const TAP_SLOP_PX = 6;
const TOUCH_REACH_PX = 26; // a finger this close to a marker still means it
const PAD_REACH_PX = 10; // a click this close to a folded marker's pad means its cluster
const AUTO_ROTATE = 0.035; // rad/s
const ROTATE_AFTER_MS = 3000;
const PHONE_ROTATE_FOR_MS = 60_000;
const START_HOLD_MS = 5000; // longer look at the visitor's own country before the planet turns on
const START_MAX_LAT = 50;
const AMBIENT_MS = 1200; // with nothing else moving, the small loops (bobbing, rings, halo) fade out after this
const AMBIENT_FADE_S = 0.4;
const RIPPLE_S = 1.4;
const RIPPLE_CALM_S = 0.3;
const FILL_MS = 1600; // an order filled: bounce, rings, sparks and a flash of the land
const FILL_CALM_MS = 400;
const RECLUSTER = 0.05; // when the planet's size on screen changed this much
const PHONE_MARKERS = 25;
const SLOW_FRAME_MS = 14;
const SLOW_FRAMES = 60;
const SETTLED_S = 3.5; // after the first-load sequence
const MAX_COUNTRIES = 260;
const BADGE_MARGIN_PX = 14; // badges this close to the side of the screen would be cut off
const QUIET_RECEDE = 0.62; // Your world open: every tower steps back, as the others do for an open country
const QUIET_BADGES = "0.3";
const PIN_PX = 44; // the tap target; the pin drawn in it is smaller
const PIN_ABOVE = 0.1; // above a marker's top, in planet radii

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

export type PlanetProps = {
  data: GlobeFile | null;
  /** null: all categories. */
  filter: MarkerCategory | null;
  /** The open country; null: the whole world. */
  selected: string | null;
  onSelect: (code: string | null) => void;
  /** Phones: how far the country's sheet is up. The planet makes room for it. */
  sheet: SheetStop;
  /** The country to start on. */
  start: string | null;
  /** Countries whose markers ripple once. A new list starts a new set. */
  ripples: string[];
  /** A new number brings the whole world back into view. */
  reset: number;
  /** An order just filled in the open country. */
  moment: FillMoment | null;
  /** Only these countries' markers ("Mine"); null: all of them. */
  only: string[] | null;
  /** Your world is open: markers step back so the pins stand out. */
  quiet: boolean;
  /** Where the wallet holds positions. A new list redraws them. */
  pins: Pin[];
  onPin: (code: string) => void;
  onZoomed: (zoomed: boolean) => void;
  /** The first time the planet is dragged. */
  onDragged: () => void;
  onUnsupported: () => void;
  /** The land has arrived and starts to rise. */
  onLanded: () => void;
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
    const fade = (from: number, ms: number, easing: string) => host.animate([{ opacity: from }, { opacity: 1 }], { duration: ms, easing });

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
    const memory = propsRef.current.memory;
    const tw = new Tweens();

    const uniforms = planetUniforms();
    const globe = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(
      new THREE.IcosahedronGeometry(1, 12), // open sea until the land arrives
      new THREE.MeshStandardMaterial({ color: theme.planet.sea.sea, flatShading: true, roughness: 0.9, metalness: 0 }),
    );
    spin.add(globe);
    let world: World | null = null;
    let ready = false; // the land is here, or won't come
    loadWorld(phone ? "phone" : "desktop").then(async (w) => {
      // Prepared while the sea still turns, so the land's first frame isn't a long one.
      const material = planetMaterial(uniforms);
      if (alive) await renderer.compileAsync(new THREE.Mesh(w.geometry, material), camera, scene);
      return { w, material };
    }).then(
      ({ w, material }) => {
        if (!alive) return w.geometry.dispose();
        world = w;
        globe.geometry.dispose();
        globe.material.dispose();
        globe.geometry = w.geometry;
        globe.material = material;
        tinted = undefined; // a country may be open already
        for (const m of markers) m.ground = w.groundAt(m.dir);
        ready = true;
        invalidate();
      },
      (err) => {
        console.error("[planet]", err);
        ready = true; // markers on an open sea
        invalidate();
      },
    );
    const field = new MarkerField(MAX_COUNTRIES, phone);
    spin.add(field.group);

    // ---------- camera ----------
    let W = 1;
    let H = 1;
    let mobile = phone; // decides the framing, and can change with the window
    /** Everything about the view that tweens move. tilt and spin are the planet's, in radians. */
    const cam = {
      ...homeView(mobile), tilt: memory?.tilt ?? HOME.lat * D, spin: memory?.spin ?? -Math.PI / 2 - HOME.lon * D, zoom: 1, hop: 0,
      enter: 1, enterTurn: 0, turning: 0,
    };
    let zoomTarget = 1;
    const short = () => Math.min(W, H);
    const radiusPx = () => cam.r * cam.zoom * short() * (1 - HOP * Math.sin(Math.PI * cam.hop));
    const clampZoom = (z: number) => {
      const atHome = cam.r / homeView(mobile).r;
      return Math.min(ZOOM_MAX / atHome, Math.max(ZOOM_MIN / atHome, z));
    };
    const placeCamera = () => {
      tilt.rotation.x = cam.tilt;
      spin.rotation.y = cam.spin - cam.enterTurn;
      tilt.scale.setScalar(cam.enter);
      halo.mesh.scale.setScalar(1.12 * cam.enter);
      const t = (radiusPx() * Math.tan(15 * D)) / (H / 2);
      camera.aspect = W / H;
      camera.position.set(0, 0, 1 / Math.sin(Math.atan(t)));
      camera.lookAt(0, 0, 0);
      camera.setViewOffset(W, H, W / 2 - cam.cx * W, H / 2 - cam.cy * H, W, H);
      camera.updateMatrixWorld();
      const half = 30 * Math.tan(15 * D);
      stars.points.scale.set((half * W) / H, half, 1);
    };
    const frameTo = (v: View, ms: number, ease = EASE.swing) => {
      for (const k of ["r", "cx", "cy"] as const) tw.to(cam, k, v[k], ms, ease);
    };
    const flying = () => tw.has(cam, "hop");
    const flyTo = (lat: number, lon: number, to: View, ms: number, zoom = 1) => {
      let s = -Math.PI / 2 - lon * D;
      s += Math.round((cam.spin - s) / (2 * Math.PI)) * 2 * Math.PI; // the short way round
      const cut = ms === 0 || calm.matches;
      if (cut && ms) fade(0.25, 200, "linear");
      const take = cut ? 0 : ms;
      tw.to(cam, "tilt", Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, lat * D)), take, EASE.swing);
      tw.to(cam, "spin", s, take, EASE.swing);
      tw.to(cam, "zoom", zoom, take, EASE.swing);
      frameTo(to, take);
      cam.hop = 0;
      tw.to(cam, "hop", cut ? 0 : 1, take, EASE.linear);
      vx = vy = 0;
      zoomTarget = zoom;
    };
    const flyToCountry = (m: Marker) => {
      const v = countryView(mobile, W, propsRef.current.sheet);
      flyTo(m.lat - v.south, m.lng, v, FLY_MS);
    };
    const flyHome = () => flyTo(HOME.lat, -(cam.spin + Math.PI / 2) / D, homeView(mobile), RETURN_MS); // same longitude

    // ---------- markers ----------
    let markers: Marker[] = [];
    let byCode = new Map<string, Marker>();
    let builtFrom: GlobeFile | null = null;
    let appliedFilter: MarkerCategory | null | undefined;
    let maxVolume = 0;
    let selectedCode: string | null = null; // the selection the planet has acted on
    let clusteredAt = 0; // the planet's radius on screen when markers were last folded; 0: fold again
    let tinted: string | null | undefined;
    let untinting = false;
    let tintAfter = 0; // when the open country's land may change colour
    const tintColour = new THREE.Color();
    const tintOf = (m: Marker, out: THREE.Color) => out.set(theme.category[m.view.category]).lerp(new THREE.Color(theme.planet.land.selectedMix), TINT_TO_WHITE);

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
          markers.push(added);
          byCode.set(x.code, added);
        }
      }
      for (const code of gone) Object.assign(byCode.get(code)!, { all: { ...byCode.get(code)!.all, events: 0, volume24hUsd: 0 }, byCategory: {} }); // sinks away
      builtFrom = d;
      appliedFilter = undefined;
    };
    let appliedOnly: string[] | null | undefined;
    const applyFilter = (f: MarkerCategory | null, only: string[] | null) => {
      const first = maxVolume === 0;
      const views = markers.map((m) => (only && !only.includes(m.code) ? null : viewFor(m, f)));
      maxVolume = Math.max(0, ...views.map((v) => v?.volume24hUsd ?? 0));
      markers.forEach((m, i) => {
        // The open country stays on the planet even when it has nothing in this category.
        m.inFilter = views[i] !== null || (m.code === selectedCode && m.all.events > 0);
        if (views[i]) m.view = views[i];
        if (first) Object.assign(m, { height: 0.035 + 0.17 * Math.sqrt(m.view.volume24hUsd / maxVolume) });
      });
      appliedFilter = f;
      appliedOnly = only;
      clusteredAt = 0;
    };
    const foldMarkers = () => {
      const R = radiusPx();
      const live = markers.filter((m) => m.inFilter && m.view.events > 0);
      const groups = cluster(live.map((m) => ({ code: m.code, volume: m.view.volume24hUsd, dir: m.dir })), R, selectedCode);
      for (const m of markers) {
        m.members = groups.get(m.code) ?? [];
        m.folded = !groups.has(m.code);
        m.leader = null;
      }
      for (const [leader, codes] of groups) for (const c of codes) byCode.get(c)!.leader = leader;
      if (phone) {
        // Only the busiest on the near side keep their column.
        const up = live.filter((m) => !m.folded && m.facing > 0).sort((a, b) => Number(b.code === selectedCode) - Number(a.code === selectedCode) || b.view.volume24hUsd - a.view.volume24hUsd);
        for (const m of up.slice(PHONE_MARKERS)) m.folded = true;
      }
      clusteredAt = R;
      sendMarkers();
      if (hoveredM?.folded || (hoveredM && !hoveredM.inFilter)) setHover(null);
    };

    let here = !!memory; // markers have come up for the first time
    /** Start every marker toward where it belongs now, the busiest first. */
    const sendMarkers = () => {
      const first = !here;
      here = true;
      const still = calm.matches || !!(first && memory);
      let n = 0;
      for (const m of [...markers].sort((a, b) => b.view.volume24hUsd - a.view.volume24hUsd)) {
        const up = m.inFilter && m.view.events > 0 && !m.folded ? 1 : 0;
        const pad = m.all.events === 0 ? 0 : up ? 1 : 0.5;
        const recede = (selectedCode && m.code !== selectedCode) || quiet ? QUIET_RECEDE : 1;
        const turn = Math.min(IN_TURN, up && up !== m.aim.up ? n++ : n);
        if (still) {
          for (const [k, v] of [["column", up], ["icon", up], ["pad", pad], ["recede", recede]] as const) tw.to(m, k, v, 0);
        } else if (first) {
          const wait = MARKERS_AFTER_MS + turn * 24;
          tw.to(m, "pad", pad, 260, EASE.glide, wait);
          if (up) {
            tw.to(m, "column", 1, 520, EASE.pop, wait + 120);
            tw.to(m, "icon", 1, 320, EASE.pop, wait + 440);
          }
        } else {
          if (up > m.aim.up) {
            tw.to(m, "column", 1, 460, EASE.pop, turn * 14);
            tw.to(m, "icon", 1, 320, EASE.pop, turn * 14 + 260);
          } else if (up < m.aim.up) {
            tw.to(m, "column", 0, 280, EASE.exit);
            tw.to(m, "icon", 0, 200, EASE.exit);
          }
          if (pad !== m.aim.pad) tw.to(m, "pad", pad, 260);
          if (recede !== m.aim.recede) tw.to(m, "recede", recede, 400, EASE.glide, selectedCode ? 300 : 200);
        }
        m.aim = { up, pad, recede };
      }
    };
    /** A marker whose category changed puts its old icon away before it grows the new one. */
    const swapIcons = () => {
      for (const m of markers) {
        if (m.iconCategory === m.view.category) continue;
        if (m.icon > 0.01 && !calm.matches) {
          if (!tw.has(m, "icon")) tw.to(m, "icon", 0, 200, EASE.exit);
          continue;
        }
        m.iconCategory = m.view.category;
        if (m.aim.up && !tw.has(m, "icon")) tw.to(m, "icon", 1, calm.matches ? 0 : 320, EASE.pop);
      }
    };

    // ---------- badges: "+3" beside a marker that others folded into ----------
    const badges: HTMLElement[] = [];
    const badge = (i: number) => {
      if (badges[i]) return badges[i];
      const b = document.createElement("div");
      b.dataset.testid = "cluster-badge";
      b.setAttribute("aria-hidden", "true");
      if (quiet) b.style.opacity = QUIET_BADGES;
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
        if (!m.members.length || !m.aim.up || m.column < 0.5 || m.facing < 0.2) continue;
        const p = onScreen(m, 0.07);
        if (p.x < BADGE_MARGIN_PX || p.x > (selectedCode && !mobile ? W - PANEL_SPACE_PX : W) - 2 * BADGE_MARGIN_PX) continue;
        const b = badge(n++);
        const text = `+${m.members.length}`;
        if (b.textContent !== text) b.textContent = text;
        b.style.transform = `translate(${(p.x + 0.03 * radiusPx() * zoomScale(radiusPx()) * m.recede).toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-20%, -60%)`;
        b.style.display = "";
      }
      for (const b of badges.slice(n)) b.style.display = "none";
      const show = hoveredM && hoveredM.column > 0.5 && hoveredM.facing > 0.15 ? hoveredM : null;
      if (show) {
        const p = onScreen(show, 0.075);
        label.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, calc(-100% - 14px))`;
      }
      if (label.dataset.show !== String(!!show)) label.dataset.show = String(!!show);
      placePins();
    };

    // ---------- pins: where the wallet holds positions, drawn over the planet like the badges ----------
    let quiet = false;
    let pinsFrom: Pin[] | null = null;
    const pinEls: { pin: Pin; el: HTMLButtonElement }[] = [];
    const pinAt = new THREE.Vector3();
    const camLocal = new THREE.Vector3();
    const drawPins = (pins: Pin[]) => {
      pinsFrom = pins;
      for (const { el } of pinEls) el.remove();
      pinEls.length = 0;
      const ink = theme.surface.navyButtonEdge;
      for (const pin of pins) {
        const el = document.createElement("button");
        el.type = "button";
        el.dataset.testid = "world-pin";
        el.dataset.code = pin.code;
        el.setAttribute("aria-label", `Your positions in ${pin.code}`);
        Object.assign(el.style, { position: "absolute", left: "0", top: "0", width: `${PIN_PX}px`, height: `${PIN_PX}px`, padding: "0", border: "0", background: "none", cursor: "pointer", pointerEvents: "auto", display: "none", willChange: "transform" });
        const dot = pin.mark === "won"
          ? `<path d="M14 5.6l1.9 3.9 4.3.6-3.1 3 .7 4.2-3.8-2-3.8 2 .7-4.2-3.1-3 4.3-.6z" fill="${theme.category.economics}" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/>`
          : `<circle cx="14" cy="12" r="4.4" fill="${pin.mark === "up" ? theme.surface.buyYes : theme.surface.buyNo}"/>`;
        const count = pin.count > 1 ? `<circle cx="24" cy="4" r="6" fill="${ink}" stroke="${theme.planet.markerIcon}" stroke-width="1.5"/><text x="24" y="7.2" text-anchor="middle" font-size="9" font-weight="800" font-family="var(--font-gabarito), sans-serif" fill="${theme.text.onDark}">${Math.min(pin.count, 9)}</text>` : "";
        el.innerHTML = `<svg width="30" height="36" viewBox="-1 -1 30 36" style="position:absolute;left:7px;bottom:0;overflow:visible" aria-hidden="true"><path d="M14 33C14 33 3 21 3 12a11 11 0 0 1 22 0c0 9-11 21-11 21z" fill="${theme.planet.markerIcon}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>${dot}${count}</svg>`;
        el.addEventListener("pointerdown", (e) => e.stopPropagation()); // tapping a pin doesn't drag the planet
        el.addEventListener("click", () => propsRef.current.onPin(pin.code));
        badgeBox.appendChild(el);
        pinEls.push({ pin, el });
      }
    };
    /** Above the country's marker when it stands on its own, otherwise on the country itself. Hidden on the far side. */
    const placePins = () => {
      if (!pinEls.length) return;
      camLocal.copy(spin.worldToLocal(pinAt.copy(camera.position))).normalize();
      const right = selectedCode && !mobile ? W - PANEL_SPACE_PX : W;
      for (const { pin, el } of pinEls) {
        const m = byCode.get(pin.code);
        let x: number, y: number, facing: number;
        if (m && m.inFilter && m.aim.up && !m.folded && m.column > 0.5) {
          ({ x, y } = onScreen(m, PIN_ABOVE));
          facing = m.facing;
        } else {
          pinAt.copy(ll2v(pin.lat, pin.lng)).normalize();
          facing = pinAt.dot(camLocal);
          pinAt.multiplyScalar(1.01);
          spin.localToWorld(pinAt).project(camera);
          x = ((pinAt.x + 1) / 2) * W;
          y = ((1 - pinAt.y) / 2) * H;
        }
        const show = facing >= 0.2 && x > BADGE_MARGIN_PX && x < right - BADGE_MARGIN_PX;
        const display = show ? "" : "none";
        if (el.style.display !== display) el.style.display = display;
        if (show) el.style.transform = `translate(${(x - PIN_PX / 2).toFixed(1)}px, ${(y - PIN_PX).toFixed(1)}px)`;
      }
    };

    // ---------- gestures ----------
    const ray = new THREE.Raycaster();
    let hoveredM: Marker | null = null;
    let drag: { x: number; y: number } | null = null;
    let down: { x: number; y: number; type: string; moved: boolean } | null = null;
    let vx = 0;
    let vy = 0;
    let touched = false; // a person has moved the planet or opened something
    let lastAct = performance.now();
    let lastSeen = lastAct; // the last sign of a person
    let lastMoved = lastAct; // the last frame in which more than the small loops moved
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch: { dist: number; zoom: number } | null = null;

    const press = (m: Marker | null, on: boolean) => { if (m && !calm.matches) tw.to(m, "press", on ? 0.94 : 1, 90); };
    const setHover = (m: Marker | null) => {
      host.style.cursor = down?.moved ? "grabbing" : m ? "pointer" : "grab";
      if (m === hoveredM) return;
      if (hoveredM) tw.to(hoveredM, "hover", 1, calm.matches ? 0 : 180, EASE.pop);
      press(hoveredM, false);
      if (m && !calm.matches) tw.to(m, "hover", 1.15, 180, EASE.pop);
      hoveredM = m;
      if (m) setHovered({ name: m.name, view: m.view, also: selectedCode ? [] : m.members.map((c) => byCode.get(c)!.name) }); // the old text stays while the label fades
      invalidate();
    };
    const pick = (e: PointerEvent): Marker | null => {
      const rect = cv.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      ray.setFromCamera(new THREE.Vector2((x / rect.width) * 2 - 1, 1 - (y / rect.height) * 2), camera);
      const hit = field.pick(ray);
      if (hit || e.pointerType !== "touch") return hit;
      return nearest(field.pickable, x, y, TOUCH_REACH_PX);
    };
    const nearest = (list: readonly Marker[], x: number, y: number, reach: number): Marker | null => {
      let best: Marker | null = null;
      for (const m of list) {
        const p = onScreen(m, 0);
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < reach) { best = m; reach = d; }
      }
      return best;
    };
    /** A folded marker has no hit target: its pad stands for the cluster it belongs to. */
    const pickPad = (e: PointerEvent): Marker | null => {
      const rect = cv.getBoundingClientRect();
      const m = nearest(markers.filter((x) => x.inFilter && x.folded && x.facing > 0.15), e.clientX - rect.left, e.clientY - rect.top, PAD_REACH_PX);
      return m && (byCode.get(m.leader ?? "") ?? m);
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
          touched = true;
          flyTo(Math.asin(c.y) / D, Math.atan2(-c.z, c.x) / D, home, RETURN_MS, size / (home.r * short()));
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
      touched = true;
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
      press(hoveredM, true);
      vx = vy = 0;
    };
    const onMove = (e: PointerEvent) => {
      lastSeen = performance.now();
      invalidate();
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        tw.drop(cam, "zoom");
        zoomTarget = clampZoom(pinch.zoom * (pinchDist() / pinch.dist));
        return acted();
      }
      if (drag && down) {
        if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < TAP_SLOP_PX) return; // still a tap
        if (!down.moved) {
          down.moved = true;
          host.style.cursor = "grabbing";
          press(hoveredM, false);
          tw.drop(cam, "tilt", "spin");
          propsRef.current.onDragged();
        }
        const k = DRAG * (400 / Math.max(120, radiusPx()));
        vx = (e.clientX - drag.x) * k;
        vy = (e.clientY - drag.y) * k;
        drag = { x: e.clientX, y: e.clientY };
        cam.spin += vx;
        cam.tilt = Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, cam.tilt + vy));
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
      press(hoveredM, false);
      const m = tap && e.type === "pointerup" ? pick(e) ?? pickPad(e) : null;
      if (m) open(m);
      host.style.cursor = hoveredM ? "pointer" : "grab";
      invalidate();
    };
    const onLeave = (e: PointerEvent) => { if (!drag && e.pointerType !== "touch") setHover(null); };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (tw.has(cam, "zoom")) { tw.drop(cam, "zoom"); zoomTarget = cam.zoom; }
      zoomTarget = clampZoom(zoomTarget * Math.exp(-e.deltaY * 0.0015));
      acted();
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
    let rotates = false; // turning by itself, or speeding up to it
    let rotateTimer: ReturnType<typeof setTimeout>;
    let ambient = 0;
    let landed = !!memory; // the land has started to rise
    let sheet = propsRef.current.sheet;
    let reset = propsRef.current.reset;
    let zoomed = false;
    let started: string | null = null; // the start country already turned to
    let rippleList = propsRef.current.ripples;
    let rippleAt = -1e9;
    let moment = propsRef.current.moment;
    let filledAt = -1e9;
    const fillLength = () => (calm.matches ? FILL_CALM_MS : FILL_MS) / 1000;
    const rippleLength = () => (calm.matches ? RIPPLE_CALM_S : RIPPLE_S);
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
      tw.step(dt * 1000);

      // Props: data, selection, filter, start country, ripples.
      const p = propsRef.current;
      if (p.data && p.data !== builtFrom) syncMarkers(p.data);
      if (!landed && ready && markers.length) land();
      if (markers.length && p.selected !== selectedCode) {
        const m = p.selected ? byCode.get(p.selected) : null;
        if (m || !p.selected) {
          selectedCode = p.selected;
          if (m) flyToCountry(m);
          else flyHome();
          appliedFilter = undefined; // the open country is never folded or filtered out
          touched = true;
          tintAfter = t + (calm.matches || !m ? 0 : 0.6);
          lastAct = lastSeen = performance.now();
          setHover(null); // the panel shows the country; drop the label from the tap
        }
      }
      if (p.sheet !== sheet) {
        sheet = p.sheet;
        if (selectedCode && mobile) frameTo(countryView(mobile, W, sheet), calm.matches ? 0 : SHEET_MS, EASE.sheet);
      }
      if (p.reset !== reset) {
        reset = p.reset;
        flyHome();
        lastAct = performance.now();
      }
      if (markers.length && (p.filter !== appliedFilter || p.only !== appliedOnly)) applyFilter(p.filter, p.only);
      if (p.quiet !== quiet) {
        quiet = p.quiet;
        for (const b of badges) b.style.opacity = quiet ? QUIET_BADGES : "1";
        if (markers.length) sendMarkers();
      }
      if (p.pins !== pinsFrom) drawPins(p.pins);
      if (markers.length && p.start && p.start !== started) {
        // Start on the visitor's country, unless they have already moved the planet or opened something.
        started = p.start;
        const m = byCode.get(p.start);
        if (m && !selectedCode && !touched) {
          flyTo(Math.max(-START_MAX_LAT, Math.min(START_MAX_LAT, m.lat)), m.lng, homeView(mobile), frames.drawn ? FLY_MS : 0); // nothing on screen yet: begin there
          lastAct = performance.now() + START_HOLD_MS - ROTATE_AFTER_MS;
        }
      }
      if (p.ripples !== rippleList) {
        rippleList = p.ripples;
        rippleAt = t;
        if (!calm.matches) for (const c of rippleList) { const m = byCode.get(c); if (m) tw.steps(m, "bump", [[1, 140, EASE.glide], [0, 360, EASE.pop]]); }
      }

      if (p.moment !== moment) {
        moment = p.moment;
        const m = selectedCode && byCode.get(selectedCode);
        if (m && moment?.kind === "filled") {
          filledAt = t;
          if (!calm.matches) {
            tw.steps(m, "bounce", [[1.3, 180, EASE.glide], [1, 520, EASE.pop]]);
            tw.steps(uniforms.uFlash, "value", [[1, 120, EASE.glide], [0, 600, EASE.glide]]);
          }
        } else if (m && !calm.matches) {
          // Partly filled: one quiet ripple.
          rippleList = [m.code];
          rippleAt = t;
        }
      }

      // The planet's own motion.
      if (!landed && !calm.matches) cam.spin += LOADING_TURN * dt;
      if (!drag && !pinch) {
        const keep = Math.pow(INERTIA, (dt * 1000) / 16.7);
        vx *= keep;
        vy *= keep;
        if (Math.abs(vx) + Math.abs(vy) < 2e-5) vx = vy = 0;
        cam.spin += vx;
        cam.tilt = Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, cam.tilt + vy));
      }
      const idle = performance.now();
      const mayRotate = landed && !calm.matches && !selectedCode && !hoveredM && !drag && !pinch && !flying() && zoomTarget < 1.02 && !(phone && idle - lastSeen > PHONE_ROTATE_FOR_MS);
      if ((mayRotate && idle - lastAct > ROTATE_AFTER_MS) !== rotates) {
        rotates = !rotates;
        tw.to(cam, "turning", rotates ? 1 : 0, rotates ? 1200 : 400, rotates ? EASE.ramp : EASE.glide);
      }
      cam.spin += AUTO_ROTATE * cam.turning * dt;
      if (!tw.has(cam, "zoom") && cam.zoom !== zoomTarget) cam.zoom = Math.abs(zoomTarget - cam.zoom) < 1e-3 ? zoomTarget : cam.zoom + (zoomTarget - cam.zoom) * (1 - Math.exp(-dt / 0.085));
      if (zoomed !== (!selectedCode && zoomTarget > ZOOMED)) p.onZoomed((zoomed = !zoomed));
      placeCamera();

      // Selected land.
      const open = selectedCode ? byCode.get(selectedCode) : undefined;
      const openLand = open?.ccn3 ?? null;
      if (world && tinted !== openLand) {
        // The old country's colour leaves before the new one's comes in.
        if (!untinting) tw.to(uniforms.uTint, "value", 0, calm.matches || uniforms.uTint.value === 0 ? 0 : 300);
        untinting = uniforms.uTint.value > 0;
        if (!untinting) {
          tinted = openLand;
          if (open) {
            world.setTinted(open.ccn3);
            tintOf(open, uniforms.uTintColor.value);
            tw.to(uniforms.uTint, "value", 1, calm.matches ? 0 : 500, EASE.glide, Math.max(0, tintAfter - t) * 1000);
          }
        }
      } else if (open) uniforms.uTintColor.value.lerp(tintOf(open, tintColour), 1 - Math.exp(-dt / 0.1));

      // Markers.
      const R = radiusPx();
      if (landed && markers.length && Math.abs(R - clusteredAt) > clusteredAt * RECLUSTER) foldMarkers();
      swapIcons();
      spin.updateWorldMatrix(true, false);
      const changing = field.update(markers, {
        dt, t, radiusPx: R, maxVolume, selected: selectedCode, calm: calm.matches, ambient,
        camera: spin.worldToLocal(tmp.copy(camera.position)).clone(),
        ripple: { codes: rippleList, p: Math.min(1, (t - rippleAt) / rippleLength()) },
        fillMs: t - filledAt < fillLength() ? (t - filledAt) * 1000 : null,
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
      if (phone && p.antialias && world && t > SETTLED_S && gap < 200) {
        slow = { n: slow.n + 1, work: slow.work + work, gap: slow.gap + gap };
        if (slow.n === SLOW_FRAMES) {
          if (slow.work / slow.n > SLOW_FRAME_MS || slow.gap / slow.n > 2 * SLOW_FRAME_MS) return p.onSlow();
          slow = { n: 0, work: 0, gap: 0 };
        }
      }

      const changed = changing || tw.busy || !landed || vx || vy || cam.zoom !== zoomTarget || cam.turning > 0 || t - rippleAt < rippleLength() || t - filledAt < fillLength() || (landed && markers.length > 0 && clusteredAt === 0);
      if (changed) lastMoved = idle;
      const loops = !calm.matches && idle - Math.max(lastMoved, lastSeen) < AMBIENT_MS;
      ambient = Math.min(1, Math.max(0, ambient + (loops ? dt : -dt) / AMBIENT_FADE_S));
      const moving = changed || loops || ambient > 0;
      if (!moving && mayRotate) {
        // Resting until it is time to turn again.
        clearTimeout(rotateTimer);
        rotateTimer = setTimeout(invalidate, lastAct + ROTATE_AFTER_MS + 20 - idle);
      }
      // Something in this frame may have asked for the next one already.
      if (moving && !raf && alive && onPage && !document.hidden) raf = requestAnimationFrame(frame);
    };
    /** The land is here: it rises from the sea, and the markers follow. */
    const land = () => {
      landed = true;
      propsRef.current.onLanded();
      placeCamera();
      spin.updateWorldMatrix(true, false);
      spin.worldToLocal(uniforms.uFront.value.copy(camera.position)).normalize();
      if (calm.matches) uniforms.uRise.value = RISEN;
      else tw.to(uniforms.uRise, "value", RISEN, RISE_MS, EASE.linear);
      clusteredAt = 0;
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
      if (!flying()) frameTo(selectedCode ? countryView(mobile, W, sheet) : homeView(mobile), 0);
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
    if (!memory) {
      uniforms.uRise.value = 0;
      fade(0, calm.matches ? 200 : 600, calm.matches ? "linear" : "cubic-bezier(0.22, 1, 0.36, 1)");
      if (!calm.matches) {
        Object.assign(cam, { enter: ENTER_SCALE, enterTurn: ENTER_TURN });
        tw.to(cam, "enter", 1, 1400);
        tw.to(cam, "enterTurn", 0, 1400);
      }
    }
    invalidate();

    // Development-only hooks for automated checks. Not set in production.
    if (process.env.NODE_ENV !== "production") {
      (window as any).__planet = {
        stats: () => ({
          frames: frames.drawn, running: raf !== 0, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, radiusPx: radiusPx(), zoom: cam.zoom, antialias: propsRef.current.antialias, phone,
          pixelRatio, filter: appliedFilter, selected: selectedCode, flying: flying(), busy: tw.busy, turning: cam.turning, ambient, rise: uniforms.uRise.value, enter: cam.enter, tint: uniforms.uTint.value,
          view: { lat: cam.tilt / D, lon: -(cam.spin + Math.PI / 2) / D, r: cam.r, cx: cam.cx, cy: cam.cy },
          markers: markers.filter((m) => m.all.events > 0).length,
          inFilter: markers.filter((m) => m.inFilter && m.view.events > 0).length,
          folded: markers.filter((m) => m.inFilter && m.view.events > 0 && m.folded).length,
          up: markers.filter((m) => m.column > 0.5 && m.facing > 0).length,
        }),
        markers: () => markers.map((m) => ({ code: m.code, name: m.name, lat: m.lat, lng: m.lng, category: m.view.category, volume: m.view.volume24hUsd, members: m.members, folded: m.folded, inFilter: m.inFilter, up: m.aim.up, leader: m.leader, column: m.column, pad: m.pad, icon: m.icon, size: m.recede * m.hover * m.press * m.bounce, facing: m.facing, rings: t - rippleAt < rippleLength() && rippleList.includes(m.code) })),
        setView: (lat: number, lon: number, z = 1) => {
          tw.drop(cam, "tilt", "spin", "zoom", "hop");
          Object.assign(cam, { hop: 0, tilt: lat * D, spin: -Math.PI / 2 - lon * D });
          cam.zoom = zoomTarget = clampZoom(z);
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
          return { frames: log.length, fps: log.length ? 1000 / mean(of("gap")) : 0, script: mean(of("work")), full: mean(of("full")), full95: at(of("full"), 0.95), fullMax: at(of("full"), 0.999), over: log.filter((f) => f.full > 16.7).length, worst: log.map((f, i) => ({ i, ...f })).sort((x, y) => y.full - x.full)[0] };
        },
      };
    }

    return () => {
      alive = false;
      pause();
      clearTimeout(rotateTimer);
      wake.current = () => {};
      propsRef.current.onLeave({ tilt: cam.tilt, spin: cam.spin });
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
      <div ref={badgesRef} className="pointer-events-none absolute inset-0 z-[1]" />
      <div ref={labelRef} aria-hidden="true" data-show="false" className="planet-label pointer-events-none absolute left-0 top-0 z-[2]" style={{ willChange: "transform" }}>
        {hovered && <HoverLabel {...hovered} />}
      </div>
    </div>
  );
}

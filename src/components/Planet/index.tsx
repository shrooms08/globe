"use client";

// Client-only entry: the planet needs WebGL and window, so it is never server-rendered, and three.js is only loaded in
// browsers that can draw it. Without WebGL the page shows a plain list instead (Home/FlatWorld).
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PlanetProps } from "./Planet";

const Planet = dynamic(() => import("./Planet"), { ssr: false });

function hasWebGL(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext(); // give the test's slot back
    return gl !== null;
  } catch {
    return false;
  }
}

export default function PlanetOrNothing(props: PlanetProps) {
  const { onUnsupported } = props;
  const [supported, setSupported] = useState(false);
  const [antialias, setAntialias] = useState(true);
  const memory = useRef<{ tilt: number; spin: number } | null>(null);
  useEffect(() => {
    if (hasWebGL()) setSupported(true);
    else onUnsupported();
  }, [onUnsupported]);
  const onSlow = useCallback(() => setAntialias(false), []);
  const onLeave = useCallback((m: { tilt: number; spin: number }) => { memory.current = m; }, []);
  return supported ? <Planet key={String(antialias)} {...props} antialias={antialias} onSlow={onSlow} memory={memory.current} onLeave={onLeave} /> : null;
}

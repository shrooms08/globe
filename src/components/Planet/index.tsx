"use client";

// Client-only entry: the planet needs WebGL and window, so it is never server-rendered, and three.js is only loaded in
// browsers that can draw it. Without WebGL the page shows a plain list instead (Home/FlatWorld).
import dynamic from "next/dynamic";
import { useEffect, useState, type ComponentProps } from "react";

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

export default function PlanetOrNothing(props: ComponentProps<typeof Planet>) {
  const { onUnsupported } = props;
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    if (hasWebGL()) setSupported(true);
    else onUnsupported();
  }, [onUnsupported]);
  return supported ? <Planet {...props} /> : null;
}

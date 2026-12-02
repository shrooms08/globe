"use client";

// react-globe.gl needs the browser (WebGL, window): load it client-side only, no server rendering.
import dynamic from "next/dynamic";

const GlobeView = dynamic(() => import("./GlobeView"), { ssr: false });

export default function GlobeClient() {
  return <GlobeView />;
}

"use client";

// Client-only entry: the planet needs WebGL and window, so it is never server-rendered.
import dynamic from "next/dynamic";

const Planet = dynamic(() => import("./Planet"), { ssr: false });

export default Planet;

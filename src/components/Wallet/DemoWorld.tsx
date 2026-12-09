"use client";

// Development only (HomeScreen leaves it out of production): /?demo=world opens Your world on made-up positions, with no
// wallet. &state=empty, &state=fail or &state=nowallet show those states; &state=pill only fills the header pill.
import { useEffect } from "react";

export default function DemoWorld({ onWorld }: { onWorld: (source: string | null, open: boolean) => void }) {
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("demo") !== "world") return;
    const state = q.get("state");
    if (state === "nowallet") return onWorld(null, true);
    onWorld(`/api/positions/demo${state === "empty" || state === "fail" ? `?state=${state}` : ""}`, state !== "pill");
  }, [onWorld]);
  return null;
}

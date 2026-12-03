"use client";

// The globe data: starts from what the server rendered, then reads /api/globe every 60 seconds.
// On failure the last data stays up, `reconnecting` turns on, and it tries again sooner.
import { useEffect, useState } from "react";
import type { GlobeFile } from "@/lib/globe-data";

const POLL_MS = 60_000;
const RETRY_MS = 10_000;

export function useGlobeData(initial: GlobeFile) {
  const [data, setData] = useState(initial);
  const [reconnecting, setReconnecting] = useState(false);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      let ok = false;
      try {
        // no-cache revalidates: unchanged data comes back as a 304.
        const res = await fetch("/api/globe", { cache: "no-cache", signal: AbortSignal.timeout(20_000) });
        const next = res.ok ? ((await res.json()) as GlobeFile) : null;
        if (next?.countries?.length) {
          ok = true;
          if (live) setData((cur) => (cur.pulledAt === next.pulledAt ? cur : next));
        }
      } catch {
        // offline, timed out, or the server is restarting
      }
      if (!live) return;
      setReconnecting(!ok);
      timer = setTimeout(read, ok ? POLL_MS : RETRY_MS);
    };
    timer = setTimeout(read, POLL_MS);
    return () => { live = false; clearTimeout(timer); };
  }, []);

  return { data, reconnecting };
}

"use client";

import { useSyncExternalStore } from "react";
import LegacyRadar from "./legacy";
import { RadarWorkspace } from "./workspace";

const locationSnapshot = () => location.search + location.hash;
const subscribe = (listener: () => void) => {
  addEventListener("popstate",listener);
  return () => removeEventListener("popstate",listener);
};

export default function RadarPage() {
  const url = useSyncExternalStore(subscribe,locationSnapshot,()=>"/");
  const [search,hash] = url.split("#");
  const params = new URLSearchParams(search);
  if (params.has("analise") || ["radar","overview","weekly","history","tests"].includes(hash || "")) return <LegacyRadar/>;
  return <RadarWorkspace params={params} legacyTab={hash || ""}/>;
}

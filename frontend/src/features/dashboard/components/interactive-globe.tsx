"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { GlobeMethods } from "react-globe.gl";
import { scaleLinear } from "d3-scale";
import * as THREE from "three";
import type { CountryVolumeItem } from "@/features/dashboard/api/dashboard";
import { useT } from "@/lib/i18n/language-provider";

const Globe = dynamic(() => import("react-globe.gl"), { ssr: false });

const GEO_URL = "/data/world-countries.geojson";

const NO_DATA_COLOR = "rgba(210, 214, 230, 0.55)";

interface CountryFeature {
  type: string;
  properties: { NAME: string };
  geometry: { type: string; coordinates: number[] };
}

export function InteractiveGlobe({
  selected,
  onSelect,
  countryData,
}: {
  selected: string | null;
  onSelect: (country: string) => void;
  countryData: CountryVolumeItem[];
}) {
  const t = useT();
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const [countries, setCountries] = useState<CountryFeature[]>([]);
  const [hoverName, setHoverName] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 400, height: 400 });

  const callsByCountry = useMemo(() => new Map(countryData.map((c) => [c.country, c])), [countryData]);
  const maxCalls = useMemo(() => Math.max(1, ...countryData.map((c) => c.calls)), [countryData]);
  const colorScale = useMemo(
    () =>
      scaleLinear<string>()
        .domain([0, maxCalls * 0.1, maxCalls * 0.35, maxCalls])
        .range(["#EAF3FF", "#8FC9FF", "#3B9EFF", "#5B3EE8"])
        .clamp(true),
    [maxCalls]
  );

  // Tinting the Phong material's color (rather than swapping the base
  // texture) multiplies uniformly against earth-blue-marble.jpg, lightening
  // its oceans while keeping the photographic land detail intact.
  const globeMaterial = useMemo(() => {
    const material = new THREE.MeshPhongMaterial();
    material.color = new THREE.Color("#BFE0FF");
    const loader = new THREE.TextureLoader();
    loader.load(
      "//unpkg.com/three-globe/example/img/earth-blue-marble.jpg",
      (texture) => {
        material.map = texture;
        material.needsUpdate = true;
      }
    );
    loader.load(
      "//unpkg.com/three-globe/example/img/earth-topology.png",
      (texture) => {
        material.bumpMap = texture;
        material.bumpScale = 8;
        material.needsUpdate = true;
      }
    );
    return material;
  }, []);

  useEffect(() => {
    fetch(GEO_URL)
      .then((res) => res.json())
      .then((data) => setCountries(data.features));
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        const { width, height } = entry.contentRect;
        setSize({ width, height });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleGlobeReady = useCallback(() => {
    const controls = globeRef.current?.controls();
    if (controls) {
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.6;
      controls.enableZoom = true;
      controls.enableDamping = true;
    }
    globeRef.current?.pointOfView({ lat: 20, lng: 78, altitude: 2.1 }, 0);
  }, []);

  // Pausing auto-spin while the user is actively dragging keeps the
  // rotation from fighting OrbitControls' own drag momentum.
  const stopSpin = useCallback(() => {
    const controls = globeRef.current?.controls();
    if (controls) controls.autoRotate = false;
  }, []);

  const resumeSpin = useCallback(() => {
    const controls = globeRef.current?.controls();
    if (controls) controls.autoRotate = true;
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden rounded-2xl"
      onPointerDown={stopSpin}
      onPointerUp={resumeSpin}
      onPointerLeave={resumeSpin}
    >
      <Globe
        ref={globeRef}
        width={size.width}
        height={size.height}
        backgroundColor="rgba(0,0,0,0)"
        globeMaterial={globeMaterial}
        showAtmosphere
        atmosphereColor="#7C5CFC"
        atmosphereAltitude={0.18}
        onGlobeReady={handleGlobeReady}
        polygonsData={countries}
        polygonGeoJsonGeometry={(d) => (d as CountryFeature).geometry as unknown as { type: string; coordinates: number[] }}
        polygonCapColor={(d) => {
          const name = (d as CountryFeature).properties.NAME;
          if (name === selected) return "#5B3EE8";
          if (name === hoverName) return "#7C5CFC";
          const data = callsByCountry.get(name);
          return data ? colorScale(data.calls) : NO_DATA_COLOR;
        }}
        polygonSideColor={() => "rgba(90, 90, 120, 0.15)"}
        polygonStrokeColor={() => "#FFFFFF"}
        polygonAltitude={(d) => {
          const name = (d as CountryFeature).properties.NAME;
          return name === selected ? 0.05 : name === hoverName ? 0.02 : 0.006;
        }}
        polygonsTransitionDuration={200}
        polygonLabel={(d) => {
          const name = (d as CountryFeature).properties.NAME;
          const data = callsByCountry.get(name);
          const callsLabel = t("dashboard.interactiveGlobe.callsSuccess", "{calls} calls · {rate}% success")
            .replace("{calls}", data ? data.calls.toLocaleString() : "")
            .replace("{rate}", data ? String(data.successRate) : "");
          const noDataLabel = t("dashboard.interactiveGlobe.noData", "No call data");
          return `<div style="background:rgba(255,255,255,0.96);border-radius:10px;padding:6px 10px;font-family:Inter,sans-serif;font-size:12px;color:#1E2333;box-shadow:0 4px 16px rgba(0,0,0,0.15)">
            <strong>${name}</strong><br/>
            ${data ? callsLabel : noDataLabel}
          </div>`;
        }}
        onPolygonHover={(d) =>
          setHoverName(d ? (d as CountryFeature).properties.NAME : null)
        }
        onPolygonClick={(d) => onSelect((d as CountryFeature).properties.NAME)}
      />
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FeatureCollection, Geometry } from "geojson";
import maplibregl, { type Map as MapLibreMap } from "maplibre-gl";
import { AlertTriangle, Layers3 } from "lucide-react";
import { percentile } from "@/lib/analytics";
import type { DashboardBundle, MapMetric, ZipStat } from "@/types/dashboard";

const METRICS: Record<MapMetric, { label: string; color: string; format: (value: number) => string }> = {
  uniqueLeads: { label: "Unique leads", color: "#2855d9", format: (value) => Math.round(value).toLocaleString() },
  positiveLeads: { label: "Positive-intent leads", color: "#0b8f72", format: (value) => Math.round(value).toLocaleString() },
  targetChildren: { label: "Target-age children", color: "#7357c6", format: (value) => Math.round(value).toLocaleString() },
  childDensity: { label: "Children / sq mi", color: "#d88718", format: (value) => Math.round(value).toLocaleString() },
  footprint: { label: "Leads / 1k children 5–13", color: "#4d65b4", format: (value) => value.toFixed(1) },
  benchmarkGap: { label: "Directional lead gap", color: "#cf4c76", format: (value) => Math.round(value).toLocaleString() },
  southAsianShare: { label: "Selected South Asian share", color: "#087f82", format: (value) => `${(100 * value).toFixed(1)}%` },
};

function metricValue(zip: ZipStat, metric: MapMetric): number {
  if (metric === "childDensity") return zip.selectedChildDensity ?? 0;
  if (metric === "southAsianShare") return zip.community.selectedSouthAsianShare ?? 0;
  const value = zip[metric];
  return typeof value === "number" ? value : 0;
}

function layerGeoJson(bundle: DashboardBundle, zipStats: ZipStat[], metric: MapMetric): FeatureCollection<Geometry> {
  const lookup = new Map(zipStats.map((zip) => [zip.zipCode, zip]));
  return {
    type: "FeatureCollection",
    features: bundle.geometry.features
      .filter((feature) => lookup.has(feature.properties.zipCode))
      .map((feature) => {
        const zip = lookup.get(feature.properties.zipCode)!;
        return {
          type: "Feature",
          geometry: feature.geometry as Geometry,
          properties: {
            zipCode: zip.zipCode,
            area: zip.area,
            metricValue: metricValue(zip, metric),
            uniqueLeads: zip.uniqueLeads,
            targetChildren: zip.targetChildren ?? 0,
          },
        };
      }),
  };
}

function colorExpression(color: string, maximum: number): maplibregl.ExpressionSpecification {
  const ceiling = Math.max(maximum, 1);
  return [
    "interpolate",
    ["linear"],
    ["coalesce", ["get", "metricValue"], 0],
    0,
    "rgba(226,232,240,0.42)",
    ceiling * 0.18,
    "#dbe7ff",
    ceiling * 0.5,
    color,
    ceiling,
    "#102a63",
  ];
}

export function MarketMap({
  bundle,
  zipStats,
  metric,
  selectedZip,
  onMetricChange,
  onSelectZip,
  facility,
}: {
  bundle: DashboardBundle;
  zipStats: ZipStat[];
  metric: MapMetric;
  selectedZip: string | null;
  onMetricChange: (metric: MapMetric) => void;
  onSelectZip: (zip: string) => void;
  facility: "all" | "leander" | "pflugerville";
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const latestGeoJson = useRef<FeatureCollection<Geometry>>({ type: "FeatureCollection", features: [] });
  const latestColor = useRef("#2855d9");
  const latestMaximum = useRef(1);
  const latestMetric = useRef<MapMetric>(metric);
  const handlersInstalled = useRef(false);
  const [fallbackMap, setFallbackMap] = useState(false);

  const geojson = useMemo(() => layerGeoJson(bundle, zipStats, metric), [bundle, zipStats, metric]);
  const values = useMemo(() => zipStats.map((zip) => metricValue(zip, metric)).filter((value) => value > 0), [zipStats, metric]);
  const maximum = Math.max(percentile(values, 0.95), 1);

  useEffect(() => {
    latestGeoJson.current = geojson;
    latestColor.current = METRICS[metric].color;
    latestMaximum.current = maximum;
    latestMetric.current = metric;
  }, [geojson, maximum, metric]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          basemap: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "© OpenStreetMap contributors",
          },
        },
        layers: [
          { id: "background", type: "background", paint: { "background-color": "#edf1f5" } },
          { id: "basemap", type: "raster", source: "basemap", paint: { "raster-opacity": 0.62, "raster-saturation": -0.65 } },
        ],
      },
      center: [-97.69, 30.47],
      zoom: 8.25,
      minZoom: 6.5,
      maxZoom: 14,
      attributionControl: false,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

    const installLayers = () => {
      if (!map.getSource("zip-markets")) {
        map.addSource("zip-markets", { type: "geojson", data: latestGeoJson.current });
        map.addLayer({
          id: "zip-fill",
          type: "fill",
          source: "zip-markets",
          paint: {
            "fill-color": colorExpression(latestColor.current, latestMaximum.current),
            "fill-opacity": 0.76,
          },
        });
        map.addLayer({
          id: "zip-outline",
          type: "line",
          source: "zip-markets",
          paint: { "line-color": "rgba(255,255,255,0.9)", "line-width": 1.1 },
        });
        map.addLayer({
          id: "zip-selected",
          type: "line",
          source: "zip-markets",
          paint: { "line-color": "#111c32", "line-width": 3 },
          filter: ["==", ["get", "zipCode"], ""],
        });
      }
      if (!handlersInstalled.current) {
        handlersInstalled.current = true;
        map.on("click", "zip-fill", (event) => {
          const zipCode = String(event.features?.[0]?.properties?.zipCode ?? "");
          if (zipCode) onSelectZip(zipCode);
        });
        map.on("mouseenter", "zip-fill", () => { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", "zip-fill", () => {
          map.getCanvas().style.cursor = "";
          popupRef.current?.remove();
        });
        map.on("mousemove", "zip-fill", (event) => {
          const properties = event.features?.[0]?.properties;
          if (!properties) return;
          const wrapper = document.createElement("div");
          const title = document.createElement("strong");
          title.textContent = `${properties.zipCode} · ${properties.area}`;
          const detail = document.createElement("div");
          detail.style.cssText = "margin-top:3px;color:#657188;font-size:12px";
          const currentMetric = latestMetric.current;
          detail.textContent = `${METRICS[currentMetric].label}: ${METRICS[currentMetric].format(Number(properties.metricValue ?? 0))}`;
          wrapper.append(title, detail);
          popupRef.current?.remove();
          popupRef.current = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 })
            .setLngLat(event.lngLat)
            .setDOMContent(wrapper)
            .addTo(map);
        });
      }
    };

    map.on("style.load", installLayers);
    for (const site of bundle.facilities) {
      const marker = document.createElement("div");
      marker.className = "grid h-8 w-8 place-items-center rounded-full border-[3px] border-white bg-[#14213a] text-[13px] shadow-lg";
      marker.textContent = "🏏";
      marker.title = site.name;
      new maplibregl.Marker({ element: marker }).setLngLat([site.longitude, site.latitude]).addTo(map);
    }
    map.on("error", (event) => {
      if (String(event.error?.message ?? "").toLowerCase().includes("tile")) setFallbackMap(true);
    });
    return () => {
      popupRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, [bundle.facilities, onSelectZip]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getSource("zip-markets")) return;
    (map.getSource("zip-markets") as maplibregl.GeoJSONSource).setData(geojson);
    map.setPaintProperty("zip-fill", "fill-color", colorExpression(METRICS[metric].color, maximum));
  }, [geojson, maximum, metric]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer("zip-selected")) {
      map.setFilter("zip-selected", ["==", ["get", "zipCode"], selectedZip ?? ""]);
    }
  }, [selectedZip]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const site = bundle.facilities.find((item) => item.id === facility);
    map.easeTo({ center: site ? [site.longitude, site.latitude] : [-97.69, 30.47], zoom: site ? 9 : 8.25, duration: 500 });
  }, [bundle.facilities, facility]);

  return (
    <div className="relative min-h-[520px] overflow-hidden rounded-[16px] bg-[#edf1f5]">
      <div className="absolute inset-0">
        <div ref={containerRef} className="h-full w-full" aria-label="Interactive ZIP market map" />
      </div>
      <div className="absolute left-3 top-3 z-10 w-[min(290px,calc(100%-24px))] rounded-xl border border-white/70 bg-white/95 p-2.5 shadow-lg backdrop-blur">
        <label htmlFor="map-metric" className="flex items-center gap-2 text-[0.68rem] font-extrabold uppercase tracking-[0.08em] text-[#627087]">
          <Layers3 size={14} /> Map layer
        </label>
        <select id="map-metric" value={metric} onChange={(event) => onMetricChange(event.target.value as MapMetric)} className="mt-2 w-full rounded-lg border border-[#dce2eb] bg-white px-2.5 py-2 text-sm font-semibold outline-none focus:border-[#7392e8]">
          {Object.entries(METRICS).map(([value, definition]) => <option key={value} value={value}>{definition.label}</option>)}
        </select>
        <div className="mt-2 flex items-center gap-2 text-[0.66rem] text-[#6d798e]">
          <span className="h-2.5 w-16 rounded-full" style={{ background: `linear-gradient(90deg,#e2e8f0,${METRICS[metric].color},#102a63)` }} />
          <span>Low</span><span className="ml-auto">High</span>
        </div>
      </div>
      {fallbackMap && (
        <div className="absolute bottom-7 left-3 z-10 flex items-center gap-2 rounded-lg bg-white/95 px-3 py-2 text-xs font-semibold text-[#6d4c17] shadow">
          <AlertTriangle size={14} /> Some basemap tiles are unavailable; ZIP analysis remains active.
        </div>
      )}
    </div>
  );
}

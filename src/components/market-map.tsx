"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FeatureCollection, Geometry } from "geojson";
import maplibregl, { type Map as MapLibreMap } from "maplibre-gl";
import { AlertTriangle, Layers3 } from "lucide-react";
import type { DashboardBundle, MapMetric, ZipOpportunity } from "@/types/dashboard";

const METRICS: Record<MapMetric, { label: string; color: string; format: (value: number) => string }> = {
  penetration: { label: "Leads per 1,000 in market", color: "#0b8f72", format: (value) => value.toFixed(1) },
  uniqueLeads: { label: "Lead count", color: "#2855d9", format: (value) => Math.round(value).toLocaleString() },
  opportunity: { label: "Opportunity score", color: "#7657c7", format: (value) => Math.round(value).toString() },
};

/**
 * ZIPs with no lead at all get their own colour rather than the pale end of the
 * ramp, where "never reached" and "reached a little" are indistinguishable.
 */
const NEVER_REACHED_COLOR = "#e5786f";

/**
 * The 30-minute contour is the headline and gets a white casing so it separates
 * from the choropleth beneath; the other two rings stay deliberately quiet.
 */
const ISOCHRONE_STYLE: Record<number, { color: string; width: number; opacity: number; dash?: number[] }> = {
  15: { color: "#0b8f72", width: 1.6, opacity: 0.65, dash: [4, 2] },
  30: { color: "#111c32", width: 2.0, opacity: 0.9 },
  45: { color: "#7657c7", width: 1.4, opacity: 0.5, dash: [3, 3] },
};

function metricValue(zip: ZipOpportunity, metric: MapMetric): number {
  if (metric === "penetration") return zip.penetrationPerThousand ?? 0;
  if (metric === "opportunity") return zip.opportunityScore;
  return zip.uniqueLeads;
}

function layerGeoJson(bundle: DashboardBundle, rows: ZipOpportunity[], metric: MapMetric): FeatureCollection<Geometry> {
  const lookup = new Map(rows.map((zip) => [zip.zipCode, zip]));
  return {
    type: "FeatureCollection",
    features: bundle.geometry.features.flatMap((feature) => {
      const zip = lookup.get(feature.properties.zipCode);
      if (!zip) return [];
      return [{
        type: "Feature" as const,
        geometry: feature.geometry as Geometry,
        properties: {
          zipCode: zip.zipCode,
          area: zip.area,
          metricValue: metricValue(zip, metric),
          neverReached: zip.bucket === "neverReached",
          crmLeads: zip.uniqueLeads,
          youthPopulation: zip.youthPopulation ?? 0,
          driveMinutes: zip.nearestDriveMinutes,
          action: zip.action,
        },
      }];
    }),
  };
}

function colorExpression(color: string, maximum: number): maplibregl.ExpressionSpecification {
  const ceiling = Math.max(maximum, 1);
  return [
    "case",
    ["==", ["get", "neverReached"], true], NEVER_REACHED_COLOR,
    [
      "interpolate", ["linear"], ["coalesce", ["get", "metricValue"], 0],
      0, "rgba(226,232,240,0.48)",
      ceiling * 0.2, "#e2e7f8",
      ceiling * 0.55, color,
      ceiling, "#102a63",
    ],
  ];
}


/**
 * Bounds of every rendered ZIP, so the view frames the catchment instead of a
 * fixed slab of central Texas. Recomputed only on the first paint: refitting on
 * every filter change would yank the map while someone is talking over it.
 */
function boundsOf(collection: FeatureCollection<Geometry>): maplibregl.LngLatBounds | null {
  const bounds = new maplibregl.LngLatBounds();
  let found = false;
  const walk = (node: unknown): void => {
    if (!Array.isArray(node)) return;
    if (typeof node[0] === "number" && typeof node[1] === "number") {
      bounds.extend([node[0], node[1]]);
      found = true;
      return;
    }
    for (const child of node) walk(child);
  };
  for (const feature of collection.features) {
    walk((feature.geometry as { coordinates?: unknown } | null)?.coordinates);
  }
  return found ? bounds : null;
}

/** Frame the rendered ZIPs. Called from whichever of style-load or the first
 *  data update happens to win the race; the ref makes it idempotent.
 *
 *  Padding is derived from the canvas rather than fixed: the left inset exists
 *  to clear the floating metric panel, and on a phone a fixed 300px exceeds the
 *  canvas width, which makes MapLibre refuse the fit and silently leave the map
 *  at its default wide zoom. */
function fitToData(map: MapLibreMap, collection: FeatureCollection<Geometry>, fitted?: { current: boolean }): void {
  if (fitted?.current || !collection.features.length) return;
  const bounds = boundsOf(collection);
  if (!bounds) return;
  const canvas = map.getCanvas();
  const width = canvas.clientWidth || 0;
  const height = canvas.clientHeight || 0;
  if (width < 80 || height < 80) return;
  const edge = Math.min(40, Math.floor(height / 6), Math.floor(width / 6));
  // The panel only floats over the map once there is room for it beside the data.
  const left = width >= 900 ? Math.min(300, Math.floor(width * 0.28)) : edge;
  if (fitted) fitted.current = true;
  map.fitBounds(bounds, {
    padding: { top: edge, bottom: edge, left, right: edge },
    duration: 0,
    maxZoom: 11,
  });
}

export function MarketMap({
  bundle,
  rows,
  metric,
  selectedZip,
  onMetricChange,
  onSelectZip,
}: {
  bundle: DashboardBundle;
  rows: ZipOpportunity[];
  metric: MapMetric;
  selectedZip: string | null;
  onMetricChange: (metric: MapMetric) => void;
  onSelectZip: (zipCode: string) => void;
}) {
  const [showIsochrones, setShowIsochrones] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const latestGeoJson = useRef<FeatureCollection<Geometry>>({ type: "FeatureCollection", features: [] });
  const latestMaximum = useRef(1);
  const latestMetric = useRef<MapMetric>(metric);
  const handlersInstalled = useRef(false);
  const hasFitBounds = useRef(false);
  const [fallbackMap, setFallbackMap] = useState(false);

  const geojson = useMemo(() => layerGeoJson(bundle, rows, metric), [bundle, rows, metric]);
  const maximum = Math.max(...rows.map((zip) => metricValue(zip, metric)), 1);

  useEffect(() => {
    latestGeoJson.current = geojson;
    latestMaximum.current = maximum;
    latestMetric.current = metric;
  }, [geojson, maximum, metric]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: { basemap: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, attribution: "© OpenStreetMap contributors" } },
        layers: [
          { id: "background", type: "background", paint: { "background-color": "#edf1f5" } },
          { id: "basemap", type: "raster", source: "basemap", paint: { "raster-opacity": 0.58, "raster-saturation": -0.7 } },
        ],
      },
      center: [-97.69, 30.47],
      zoom: 8.25,
      minZoom: 6.5,
      maxZoom: 14,
      attributionControl: false,
    });
    mapRef.current = map;
    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(containerRef.current);
    const resizeFrame = window.requestAnimationFrame(() => map.resize());
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

    const installLayers = () => {
      if (!map.getSource("market-zips")) {
        map.addSource("market-zips", { type: "geojson", data: latestGeoJson.current });
        map.addLayer({ id: "market-zip-fill", type: "fill", source: "market-zips", paint: { "fill-color": colorExpression(METRICS[latestMetric.current].color, latestMaximum.current), "fill-opacity": 0.8 } });
        map.addLayer({ id: "market-zip-outline", type: "line", source: "market-zips", paint: { "line-color": "rgba(255,255,255,0.92)", "line-width": 1.1 } });
        map.addLayer({ id: "market-zip-selected", type: "line", source: "market-zips", paint: { "line-color": "#111c32", "line-width": 3 }, filter: ["==", ["get", "zipCode"], ""] });
        fitToData(map, latestGeoJson.current, hasFitBounds);
      }
      if (!map.getSource("drive-isochrones") && bundle.isochrones?.features?.length) {
        map.addSource("drive-isochrones", { type: "geojson", data: bundle.isochrones as never });
        // Casing first, so the catchment line stays readable over dark fills.
        map.addLayer({
          id: "isochrone-30-casing",
          type: "line",
          source: "drive-isochrones",
          filter: ["==", ["get", "minutes"], 30],
          paint: { "line-color": "#ffffff", "line-width": 4, "line-opacity": 0.8, "line-blur": 0.5 },
        });
        for (const minutes of [45, 15, 30]) {
          const style = ISOCHRONE_STYLE[minutes];
          map.addLayer({
            id: `isochrone-${minutes}`,
            type: "line",
            source: "drive-isochrones",
            filter: ["==", ["get", "minutes"], minutes],
            paint: {
              "line-color": style.color,
              "line-width": style.width,
              "line-opacity": style.opacity,
              ...(style.dash ? { "line-dasharray": style.dash } : {}),
            },
          });
        }
      }
      if (!handlersInstalled.current) {
        handlersInstalled.current = true;
        map.on("click", "market-zip-fill", (event) => {
          const zipCode = String(event.features?.[0]?.properties?.zipCode ?? "");
          if (zipCode) onSelectZip(zipCode);
        });
        map.on("mouseenter", "market-zip-fill", () => { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", "market-zip-fill", () => { map.getCanvas().style.cursor = ""; popupRef.current?.remove(); });
        map.on("mousemove", "market-zip-fill", (event) => {
          const properties = event.features?.[0]?.properties;
          if (!properties) return;
          const wrapper = document.createElement("div");
          const title = document.createElement("strong");
          title.textContent = `${properties.zipCode} · ${properties.area}`;
          const detail = document.createElement("div");
          detail.style.cssText = "margin-top:3px;color:#657188;font-size:12px";
          const currentMetric = latestMetric.current;
          detail.textContent = `${METRICS[currentMetric].label}: ${METRICS[currentMetric].format(Number(properties.metricValue ?? 0))}`;
          const drive = document.createElement("div");
          drive.style.cssText = "margin-top:3px;color:#657188;font-size:12px";
          const driveMinutes = Number(properties.driveMinutes ?? NaN);
          drive.textContent = Number.isFinite(driveMinutes)
            ? `Drive time: ${Math.round(driveMinutes)} min`
            : "Drive time: not routed";
          const action = document.createElement("div");
          const never = properties.neverReached === true || properties.neverReached === "true";
          action.style.cssText = `margin-top:3px;font-size:11px;font-weight:700;color:${never ? "#a8433c" : "#344866"}`;
          action.textContent = String(properties.action ?? "Grow coverage");
          wrapper.append(title, detail, drive, action);
          popupRef.current?.remove();
          popupRef.current = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 }).setLngLat(event.lngLat).setDOMContent(wrapper).addTo(map);
        });
      }
    };

    map.on("style.load", installLayers);
    for (const site of bundle.facilities) {
      const marker = document.createElement("div");
      marker.className = "grid h-8 w-8 place-items-center rounded-full border-[3px] border-white bg-[#14213a] text-[13px] shadow-lg";
      marker.textContent = "●";
      marker.title = site.name;
      new maplibregl.Marker({ element: marker }).setLngLat([site.longitude, site.latitude]).addTo(map);
    }
    map.on("error", (event) => {
      if (String(event.error?.message ?? "").toLowerCase().includes("tile")) setFallbackMap(true);
    });
    return () => {
      window.cancelAnimationFrame(resizeFrame);
      resizeObserver.disconnect();
      popupRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, [bundle.facilities, bundle.isochrones, onSelectZip]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getSource("market-zips")) return;
    (map.getSource("market-zips") as maplibregl.GeoJSONSource).setData(geojson);
    map.setPaintProperty("market-zip-fill", "fill-color", colorExpression(METRICS[metric].color, maximum));
    fitToData(map, geojson, hasFitBounds);
  }, [geojson, maximum, metric]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer("market-zip-selected")) map.setFilter("market-zip-selected", ["==", ["get", "zipCode"], selectedZip ?? ""]);
  }, [selectedZip]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const layerId of ["isochrone-15", "isochrone-30", "isochrone-45", "isochrone-30-casing"]) {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, "visibility", showIsochrones ? "visible" : "none");
      }
    }
  }, [showIsochrones]);

  return (
    // Below `lg` the controls flow underneath the map instead of floating over
    // it: at phone width the panel is most of the map, so overlaying it hides
    // the thing it describes.
    <div className="overflow-hidden rounded-[16px] bg-[#edf1f5] lg:relative lg:min-h-[520px]">
      <div className="h-[400px] lg:absolute lg:inset-0 lg:h-auto"><div ref={containerRef} className="h-full w-full" aria-label="Interactive ZIP penetration and opportunity map" /></div>
      <div className="z-10 m-3 rounded-xl border border-white/70 bg-white/95 p-3 shadow-lg backdrop-blur lg:absolute lg:left-3 lg:top-3 lg:m-0 lg:w-[min(260px,calc(100%-24px))]">
        <label htmlFor="map-metric" className="flex items-center gap-2 text-[0.68rem] font-extrabold uppercase tracking-[0.08em] text-[#627087]"><Layers3 size={14} /> Map metric</label>
        <select id="map-metric" value={metric} onChange={(event) => onMetricChange(event.target.value as MapMetric)} className="mt-2 w-full rounded-lg border border-[#dce2eb] bg-white px-2.5 py-2 text-sm font-semibold outline-none focus:border-[#7392e8]">
          {Object.entries(METRICS).map(([value, definition]) => <option key={value} value={value}>{definition.label}</option>)}
        </select>
        <div className="mt-3 flex items-center gap-2 text-[0.66rem] text-[#6d798e]"><span className="h-2.5 w-16 rounded-full" style={{ background: `linear-gradient(90deg,#e2e8f0,${METRICS[metric].color},#102a63)` }} /><span>Lower</span><span className="ml-auto">Higher</span></div>
        <div className="mt-2 flex items-center gap-2 text-[0.66rem] font-bold text-[#8c3f39]"><span className="h-2.5 w-5 rounded-full" style={{ background: NEVER_REACHED_COLOR }} /><span>No leads, ever</span></div>
        <div className="mt-3 border-t border-[#e6eaf1] pt-3">
          <label className="flex cursor-pointer items-center gap-2 text-[0.68rem] font-extrabold uppercase tracking-[0.08em] text-[#627087]">
            <input type="checkbox" checked={showIsochrones} onChange={(event) => setShowIsochrones(event.target.checked)} className="h-3.5 w-3.5 accent-[#2855d9]" />
            Drive-time rings
          </label>
          <div className="mt-2 space-y-1">
            {[15, 30, 45].map((minutes) => (
              <div key={minutes} className="flex items-center gap-2 text-[0.66rem] text-[#6d798e]">
                <span className="h-0 w-5" style={{ borderTopWidth: minutes === 30 ? 3 : 2, borderColor: ISOCHRONE_STYLE[minutes].color, borderStyle: ISOCHRONE_STYLE[minutes].dash ? "dashed" : "solid" }} />
                <span className={minutes === 30 ? "font-bold text-[#344866]" : ""}>{minutes} min drive{minutes === 30 ? " · catchment" : ""}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[0.62rem] leading-4 text-[#8b96a8]">Spikes follow the highways — you get much further in 30 minutes along a toll corridor. Free-flow times; evening traffic is not modeled.</p>
        </div>
      </div>
      {fallbackMap ? <div className="mx-3 mb-3 flex items-center gap-2 lg:absolute lg:bottom-7 lg:left-3 lg:z-10 lg:mx-0 lg:mb-0 rounded-lg bg-white/95 px-3 py-2 text-xs font-semibold text-[#6d4c17] shadow"><AlertTriangle size={14} /> Basemap tiles are limited; ZIP data remains active.</div> : null}
    </div>
  );
}

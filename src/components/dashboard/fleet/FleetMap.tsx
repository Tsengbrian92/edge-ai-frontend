"use client";
import {Localize, useLanguage} from "./Language";
import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed, Layers, MapPin } from "lucide-react";
import { useGroundFleet } from "../../../hooks/useGroundFleet";
import { fresh, label, numeric } from "../../../lib/ground";
export type DraftPoint = { id: string; lat: number; lng: number; alt: number };
export function FleetMap({
  draft = [],
  editing = false,
  onPoint,
}: {
  draft?: DraftPoint[];
  editing?: boolean;
  onPoint?: (lat: number, lng: number) => void;
}) {
  const {t, language} = useLanguage();
  const { uavs, selectedId, select, now } = useGroundFleet();
  const div = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    markers = useRef<L.LayerGroup | null>(null),
    plan = useRef<L.LayerGroup | null>(null),
    layers = useRef<L.TileLayer[]>([]),
    ready = useRef(false),
    click = useRef({ editing, onPoint });
  click.current = { editing, onPoint };
  const [satellite, setSatellite] = useState(true),
    [tileError, setTileError] = useState(false);
  useEffect(() => {
    if (!div.current) return;
    const m = L.map(div.current, {
      zoomControl: false,
      attributionControl: true,
    }).setView([23.5635, 120.473], 16);
    map.current = m;
    markers.current = L.layerGroup().addTo(m);
    plan.current = L.layerGroup().addTo(m);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    L.control.scale({ imperial: false, position: "bottomleft" }).addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => {
      if (click.current.editing)
        click.current.onPoint?.(e.latlng.wrap().lat, e.latlng.wrap().lng);
    });
    const observer = new ResizeObserver(() => m.invalidateSize());
    observer.observe(div.current);
    return () => {
      observer.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    layers.current.forEach((l) => l.remove());
    let errors = 0;
    setTileError(false);
    const imagery = L.tileLayer(
      satellite
        ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        : "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 20,
        maxNativeZoom: satellite ? 19 : 19,
        attribution: satellite
          ? "Tiles © Esri, Maxar, Earthstar Geographics"
          : "© OpenStreetMap contributors",
      },
    ).addTo(m);
    imagery.on("tileerror", () => {
      if (++errors >= 5) setTileError(true);
    });
    layers.current = [imagery];
    if (satellite) {
      const labels = L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
        { maxZoom: 20, maxNativeZoom: 16, attribution: "Labels © Esri" },
      ).addTo(m);
      layers.current.push(labels);
    }
  }, [satellite]);
  useEffect(() => {
    const m = map.current,
      group = markers.current;
    if (!m || !group) return;
    group.clearLayers();
    const positions: L.LatLngTuple[] = [];
    uavs.forEach((u, index) => {
      const d = u.telemetry.data;
      const lat = numeric(d, "lat_deg"),
        lng = numeric(d, "lon_deg");
      if (
        lat == null ||
        lng == null ||
        Math.abs(lat) > 90 ||
        Math.abs(lng) > 180
      )
        return;
      positions.push([lat, lng]);
      const selected = u.uav_id === selectedId,
        valid = fresh(u);
      const name = label(u.uav_id).replace(/[<>&"']/g, "");
      const marker = L.marker([lat, lng], {
        keyboard: true,
        title: name,
        alt: name,
        icon: L.divIcon({
          className: `fleet-map-pin ${selected ? "selected" : ""} ${valid ? "" : "stale"}`,
          html: `<span class="pin-body ${index % 2 ? "blue" : "green"}">${index + 1}</span><span class="pin-label">${name}${valid ? "" : t(" · 最後位置")}</span>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        }),
        zIndexOffset: selected ? 1000 : 0,
      }).addTo(group);
      marker.on("click", () => select(u.uav_id));
      const tooltip = document.createElement("div");
      tooltip.textContent = `${name} · ${d?.mode ?? t("模式未知")}${valid ? "" : t(" · 資料已過期")}`;
      marker.bindTooltip(tooltip, { direction: "top", offset: [0, -12] });
    });
    if (positions.length && !ready.current) {
      m.fitBounds(L.latLngBounds(positions), {
        padding: [70, 70],
        maxZoom: 17,
      });
      ready.current = true;
    }
  }, [uavs, selectedId, select, now, t, language]);
  useEffect(() => {
    const group = plan.current;
    if (!group) return;
    group.clearLayers();
    draft.forEach((p, i) =>
      L.circleMarker([p.lat, p.lng], {
        radius: 5,
        color: "#fbbf24",
        fillOpacity: 0.9,
      })
        .addTo(group)
        .bindTooltip(String(i + 1), { permanent: true, direction: "top" }),
    );
    if (draft.length > 1)
      L.polyline(
        draft.map((p) => [p.lat, p.lng] as L.LatLngTuple),
        { color: "#fbbf24", weight: 2, dashArray: "5 6" },
      ).addTo(group);
  }, [draft]);
  function fit() {
    const points = uavs
      .map((u) => [
        numeric(u.telemetry.data, "lat_deg"),
        numeric(u.telemetry.data, "lon_deg"),
      ])
      .filter((p) => p.every((x) => x != null)) as L.LatLngTuple[];
    if (points.length)
      map.current?.fitBounds(L.latLngBounds(points), {
        padding: [65, 65],
        maxZoom: 17,
      });
  }
  return (
    <Localize><section className="fleet-panel map-panel" aria-label="多機即時地圖">
      <header>
        <h2>
          <MapPin size={14} />
          Live Map <span>機隊即時位置</span>
        </h2>
        <span className="subtle">WGS 84</span>
      </header>
      <div className="fleet-map-wrap">
        <div ref={div} className="fleet-map" />
        <div className="map-tools">
          <button onClick={fit}>
            <LocateFixed size={14} />
            全機視野
          </button>
          <button onClick={() => setSatellite((v) => !v)}>
            <Layers size={14} />
            {satellite ? "衛星" : "街道"}
          </button>
        </div>
        <div className="map-key">
          <span>
            <i className="dot good" />
            UAV 01
          </span>
          <span>
            <i className="dot blue" />
            UAV 02
          </span>
          <span className="subtle">點選標記切換機體</span>
        </div>
        {editing && <div className="map-hint">規劃模式 · 點擊地圖新增航點</div>}
        {tileError && (
          <div className="map-hint map-error">
            底圖暫時無法載入，請切換底圖或檢查網路
          </div>
        )}
      </div>
    </section></Localize>
  );
}

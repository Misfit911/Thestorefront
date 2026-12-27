"use client";

import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type * as LeafletTypes from "leaflet";
import { coordinatesInCountry, COUNTRY_BOUNDS, normalizeShopCountry, type ShopCountry } from "@/lib/delivery-providers";

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    city?: string;
    county?: string;
    state?: string;
    countrycode?: string;
  };
};

type SearchResult = {
  id: string;
  label: string;
  area: string;
  street: string;
  lat: number;
  lng: number;
};

function formatPhotonFeature(feature: PhotonFeature, index: number, country: ShopCountry): SearchResult | null {
  const coords = feature.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!coordinatesInCountry(lat, lng, country)) return null;

  const props = feature.properties ?? {};
  const cc = (props.countrycode ?? "").trim().toLowerCase();
  if (cc && cc !== COUNTRY_BOUNDS[country].photonCountryCode) return null;

  const streetPart = [props.housenumber, props.street].filter(Boolean).join(" ").trim();
  const areaPart = [props.district, props.city, props.county, props.state]
    .map((part) => (part ?? "").trim())
    .filter((part, idx, arr) => Boolean(part) && arr.indexOf(part) === idx)
    .slice(0, 2)
    .join(", ");
  const name = (props.name ?? "").trim();

  const area = areaPart || name || streetPart;
  const street = streetPart || name;
  const label = [name, streetPart !== name ? streetPart : "", areaPart].filter(Boolean).join(" · ") || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

  return {
    id: `${lat.toFixed(5)}-${lng.toFixed(5)}-${index}`,
    label,
    area,
    street,
    lat,
    lng,
  };
}

export function LocationPicker({
  country,
  area,
  street,
  building,
  instructions,
  lat,
  lng,
  onChange,
  onClearCoords,
}: {
  country: string;
  area: string;
  street: string;
  building: string;
  instructions: string;
  lat: number | null;
  lng: number | null;
  onChange: (patch: {
    area?: string;
    street?: string;
    building?: string;
    instructions?: string;
    lat?: number | null;
    lng?: number | null;
  }) => void;
  onClearCoords: () => void;
}) {
  const shopCountry: ShopCountry = normalizeShopCountry(country) ?? "KE";
  const bounds = COUNTRY_BOUNDS[shopCountry];

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(lat !== null && lng !== null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletTypes.Map | null>(null);
  const markerRef = useRef<LeafletTypes.Marker | null>(null);
  const leafletRef = useRef<typeof LeafletTypes | null>(null);
  const onChangeRef = useRef(onChange);
  const countryRef = useRef(shopCountry);
  const lastValidRef = useRef<[number, number] | null>(lat !== null && lng !== null ? [lat, lng] : null);

  useEffect(() => {
    onChangeRef.current = onChange;
    countryRef.current = shopCountry;
  }, [onChange, shopCountry]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setMapError(null);
      try {
        const bbox = `${bounds.minLng},${bounds.minLat},${bounds.maxLng},${bounds.maxLat}`;
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&limit=5&bbox=${encodeURIComponent(bbox)}`;
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
          setResults([]);
          return;
        }
        const data = (await response.json()) as { features?: PhotonFeature[] };
        const parsed = (data.features ?? [])
          .map((feature, index) => formatPhotonFeature(feature, index, shopCountry))
          .filter((item): item is SearchResult => item !== null);
        setResults(parsed);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [bounds.maxLat, bounds.maxLng, bounds.minLat, bounds.minLng, query, shopCountry]);

  useEffect(() => {
    if (!mapOpen || !mapContainerRef.current) return;
    let cancelled = false;

    async function reverseGeocode(nextLat: number, nextLng: number) {
      try {
        const response = await fetch(
          `https://photon.komoot.io/reverse?lat=${encodeURIComponent(String(nextLat))}&lon=${encodeURIComponent(String(nextLng))}`,
        );
        if (!response.ok) return;
        const data = (await response.json()) as { features?: PhotonFeature[] };
        const first = data.features?.[0];
        if (!first) return;
        const formatted = formatPhotonFeature(first, 0, countryRef.current);
        if (!formatted) return;
        onChangeRef.current({
          area: formatted.area || undefined,
          street: formatted.street || undefined,
          lat: nextLat,
          lng: nextLng,
        });
      } catch {
        // Offline or reverse geocode error: keep coordinates only.
      }
    }

    async function initMap() {
      const L = await import("leaflet");
      if (cancelled || !mapContainerRef.current) return;
      leafletRef.current = L;

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }

      const activeBounds = COUNTRY_BOUNDS[countryRef.current];
      const hasCoords = lat !== null && lng !== null && coordinatesInCountry(lat, lng, countryRef.current);
      const startCenter: [number, number] = hasCoords ? [lat, lng] : activeBounds.defaultCenter;
      const startZoom = hasCoords ? 15 : activeBounds.defaultZoom;

      const map = L.map(mapContainerRef.current, {
        center: startCenter,
        zoom: startZoom,
        maxBounds: [
          [activeBounds.minLat - 0.5, activeBounds.minLng - 0.5],
          [activeBounds.maxLat + 0.5, activeBounds.maxLng + 0.5],
        ],
        maxBoundsViscosity: 0.9,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }).addTo(map);

      const pinIcon = L.divIcon({
        className: "ck-map-pin",
        html: '<div style="width:20px;height:20px;border-radius:9999px;background:#111111;border:3px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>',
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });

      const placeMarker = (targetLat: number, targetLng: number) => {
        if (markerRef.current) {
          markerRef.current.setLatLng([targetLat, targetLng]);
          return;
        }
        const marker = L.marker([targetLat, targetLng], { draggable: true, icon: pinIcon }).addTo(map);
        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          if (!coordinatesInCountry(pos.lat, pos.lng, countryRef.current)) {
            setMapError(`Please keep the pin inside ${COUNTRY_BOUNDS[countryRef.current].label}.`);
            if (lastValidRef.current) {
              marker.setLatLng(lastValidRef.current);
            }
            return;
          }
          setMapError(null);
          lastValidRef.current = [pos.lat, pos.lng];
          onChangeRef.current({ lat: pos.lat, lng: pos.lng });
          void reverseGeocode(pos.lat, pos.lng);
        });
        markerRef.current = marker;
      };

      if (hasCoords) {
        lastValidRef.current = [lat, lng];
        placeMarker(lat, lng);
      }

      map.on("click", (event: LeafletTypes.LeafletMouseEvent) => {
        const nextLat = event.latlng.lat;
        const nextLng = event.latlng.lng;
        if (!coordinatesInCountry(nextLat, nextLng, countryRef.current)) {
          setMapError(`Please choose a location inside ${COUNTRY_BOUNDS[countryRef.current].label}.`);
          return;
        }
        setMapError(null);
        lastValidRef.current = [nextLat, nextLng];
        placeMarker(nextLat, nextLng);
        onChangeRef.current({ lat: nextLat, lng: nextLng });
        void reverseGeocode(nextLat, nextLng);
      });

      mapRef.current = map;
      window.setTimeout(() => map.invalidateSize(), 120);
    }

    void initMap();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
    };
    // Initialize map when toggled open or country changes; coordinate updates sync via the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapOpen, shopCountry]);

  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L) return;
    if (lat === null || lng === null) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      lastValidRef.current = null;
      return;
    }
    if (!coordinatesInCountry(lat, lng, shopCountry)) return;
    lastValidRef.current = [lat, lng];
    if (markerRef.current) {
      markerRef.current.setLatLng([lat, lng]);
    } else {
      const pinIcon = L.divIcon({
        className: "ck-map-pin",
        html: '<div style="width:20px;height:20px;border-radius:9999px;background:#111111;border:3px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>',
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });
      const marker = L.marker([lat, lng], { draggable: true, icon: pinIcon }).addTo(map);
      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        if (!coordinatesInCountry(pos.lat, pos.lng, countryRef.current)) {
          setMapError(`Please keep the pin inside ${COUNTRY_BOUNDS[countryRef.current].label}.`);
          if (lastValidRef.current) marker.setLatLng(lastValidRef.current);
          return;
        }
        setMapError(null);
        lastValidRef.current = [pos.lat, pos.lng];
        onChangeRef.current({ lat: pos.lat, lng: pos.lng });
      });
      markerRef.current = marker;
    }
    map.setView([lat, lng], Math.max(map.getZoom(), 15));
  }, [lat, lng, shopCountry]);

  function selectResult(item: SearchResult) {
    setQuery(item.label);
    setResults([]);
    setMapError(null);
    setMapOpen(true);
    onChange({
      area: item.area,
      street: item.street || street,
      lat: item.lat,
      lng: item.lng,
    });
  }

  const activeQuery = query.trim().length >= 2;
  const visibleResults = activeQuery ? results : [];
  const isSearching = activeQuery && searching;

  return (
    <div className="space-y-3">
      <div className="relative">
        <label className="block text-sm">
          <span className="mb-1 block text-muted">Search delivery location ({bounds.label})</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Search area, estate, or street in ${bounds.label}`}
            autoComplete="off"
            className="w-full rounded-xl border border-line px-3 py-3 text-sm outline-none"
          />
        </label>
        {isSearching ? <p className="mt-1 text-xs text-muted">Searching locations…</p> : null}
        {visibleResults.length > 0 ? (
          <ul className="mt-1 divide-y divide-line overflow-hidden rounded-xl border border-line bg-white shadow-sm">
            {visibleResults.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => selectResult(item)}
                  className="w-full px-3 py-2.5 text-left text-sm hover:bg-canvas"
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <button
          type="button"
          onClick={() => setMapOpen((open) => !open)}
          className="underline underline-offset-4 text-ink"
        >
          {mapOpen ? "Hide map pin" : "Pin on map (optional)"}
        </button>
        {lat !== null && lng !== null ? (
          <div className="flex items-center gap-2 text-muted">
            <span>
              Pinned: {lat.toFixed(5)}, {lng.toFixed(5)}
            </span>
            <button type="button" onClick={onClearCoords} className="underline underline-offset-2 text-ink">
              Clear pin
            </button>
          </div>
        ) : null}
      </div>

      {mapOpen ? (
        <div className="overflow-hidden rounded-xl border border-line bg-canvas">
          <div ref={mapContainerRef} className="h-56 w-full" aria-label={`Delivery map for ${bounds.label}`} />
          <p className="border-t border-line bg-white px-3 py-1.5 text-[11px] text-muted">
            Click the map or drag the pin to adjust your delivery spot ({bounds.label} only).
          </p>
        </div>
      ) : null}

      {mapError ? <p className="text-xs text-sale">{mapError}</p> : null}

      <label className="block text-sm">
        <span className="mb-1 block text-muted">Area or estate</span>
        <input
          type="text"
          value={area}
          autoComplete="address-level2"
          onChange={(event) => onChange({ area: event.target.value })}
          className="w-full rounded-xl border border-line px-3 py-3 outline-none"
        />
      </label>

      <label className="block text-sm">
        <span className="mb-1 block text-muted">Street or address</span>
        <input
          type="text"
          value={street}
          autoComplete="street-address"
          onChange={(event) => onChange({ street: event.target.value })}
          className="w-full rounded-xl border border-line px-3 py-3 outline-none"
        />
      </label>

      <label className="block text-sm">
        <span className="mb-1 block text-muted">Building / flat (optional)</span>
        <input
          type="text"
          value={building}
          autoComplete="address-line2"
          onChange={(event) => onChange({ building: event.target.value })}
          className="w-full rounded-xl border border-line px-3 py-3 outline-none"
        />
      </label>

      <label className="block text-sm">
        <span className="mb-1 block text-muted">Delivery instructions (optional)</span>
        <input
          type="text"
          value={instructions}
          onChange={(event) => onChange({ instructions: event.target.value })}
          placeholder="Gate code, landmark, or drop-off note"
          className="w-full rounded-xl border border-line px-3 py-3 outline-none"
        />
      </label>
    </div>
  );
}

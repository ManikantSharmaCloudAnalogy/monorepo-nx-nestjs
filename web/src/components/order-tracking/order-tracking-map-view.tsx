"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CircleMarker as LeafletCircleMarker, Map as LeafletMap } from "leaflet";
import type { OrderTrackingMapProps } from "./order-tracking-map";

const ROUTE_SIMULATION_DURATION_MS = 15_000;

const routeDistance = (start: [number, number], end: [number, number]) => {
  const meanLatitude = ((start[0] + end[0]) / 2) * (Math.PI / 180);
  const latitudeDistance = end[0] - start[0];
  const longitudeDistance = (end[1] - start[1]) * Math.cos(meanLatitude);
  return Math.hypot(latitudeDistance, longitudeDistance);
};

const getPositionAlongRoute = (
  route: [number, number][],
  progress: number,
): [number, number] => {
  if (route.length < 2 || progress <= 0) return route[0];
  if (progress >= 1) return route[route.length - 1];

  const distances = route.slice(1).map((point, index) =>
    routeDistance(route[index], point),
  );
  const totalDistance = distances.reduce((total, distance) => total + distance, 0);
  if (totalDistance === 0) return route[route.length - 1];

  let distanceAlongRoute = totalDistance * progress;
  for (let index = 0; index < distances.length; index += 1) {
    const segmentDistance = distances[index];
    if (distanceAlongRoute <= segmentDistance) {
      const segmentProgress =
        segmentDistance === 0 ? 1 : distanceAlongRoute / segmentDistance;
      return [
        route[index][0] +
          (route[index + 1][0] - route[index][0]) * segmentProgress,
        route[index][1] +
          (route[index + 1][1] - route[index][1]) * segmentProgress,
      ];
    }
    distanceAlongRoute -= segmentDistance;
  }
  return route[route.length - 1];
};

export default function OrderTrackingMapView({
  currentLocation,
  destination,
  route,
  simulateRoute = false,
}: OrderTrackingMapProps) {
  const [mapStyle, setMapStyle] = useState<"street" | "satellite">("street");
  const [leaflet, setLeaflet] = useState<typeof import("leaflet") | null>(null);
  const [mapError, setMapError] = useState(false);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const courierMarkerRef = useRef<LeafletCircleMarker | null>(null);
  const routeCoordinates = useMemo(
    () =>
      route?.map(
        ({ latitude, longitude }) => [latitude, longitude] as [number, number],
      ) ?? [],
    [route],
  );
  const destinationLatitude = destination?.latitude;
  const destinationLongitude = destination?.longitude;
  const destinationLabel = destination?.label;
  const shouldSimulateRoute = simulateRoute && routeCoordinates.length > 1;
  const [courierPosition, setCourierPosition] = useState<[number, number]>(
    () =>
      shouldSimulateRoute
        ? routeCoordinates[0]
        : [currentLocation.latitude, currentLocation.longitude],
  );
  const bounds = useMemo(() => {
    const points: [number, number][] = routeCoordinates.length
      ? [...routeCoordinates]
      : [[currentLocation.latitude, currentLocation.longitude]];
    if (
      destinationLatitude !== undefined &&
      destinationLongitude !== undefined
    ) {
      points.push([destinationLatitude, destinationLongitude]);
    }
    return points;
  }, [
    currentLocation.latitude,
    currentLocation.longitude,
    destinationLatitude,
    destinationLongitude,
    routeCoordinates,
  ]);

  useEffect(() => {
    let active = true;
    void import("leaflet")
      .then((module) => {
        if (active) setLeaflet(module);
      })
      .catch(() => {
        if (active) setMapError(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const element = mapContainerRef.current;
    if (!leaflet || !element) return;

    const map = leaflet.map(element, { scrollWheelZoom: false });
    mapRef.current = map;

    return () => {
      map.remove();
      if (mapRef.current === map) mapRef.current = null;
      courierMarkerRef.current = null;
    };
  }, [leaflet]);

  useEffect(() => {
    const map = mapRef.current;
    if (!leaflet || !map) return;

    const attribution =
      mapStyle === "street"
        ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        : 'Tiles &copy; <a href="https://www.esri.com/">Esri</a> — Sources: Esri, Maxar, Earthstar Geographics, and the GIS User Community';
    const tiles = leaflet
      .tileLayer(
        mapStyle === "street"
          ? "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          : "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        { attribution, maxZoom: 19 },
      )
      .addTo(map);
    const routeLine =
      routeCoordinates.length > 1
        ? leaflet
            .polyline(routeCoordinates, {
              color: "#047857",
              opacity: 0.65,
              weight: 4,
            })
            .addTo(map)
        : null;
    const initialCourierPosition = shouldSimulateRoute
      ? routeCoordinates[0]
      : ([currentLocation.latitude, currentLocation.longitude] as [
          number,
          number,
        ]);
    const courierMarker = leaflet
      .circleMarker(initialCourierPosition, {
        radius: 9,
        color: "#ffffff",
        fillColor: "#047857",
        fillOpacity: 1,
        weight: 3,
      })
      .bindPopup(
        shouldSimulateRoute
          ? "Demo courier location · simulated"
          : currentLocation.label,
      )
      .addTo(map);
    courierMarkerRef.current = courierMarker;

    const destinationMarker =
      destinationLatitude !== undefined &&
      destinationLongitude !== undefined &&
      destinationLabel !== undefined
      ? leaflet
          .circleMarker([destinationLatitude, destinationLongitude], {
            radius: 8,
            color: "#ffffff",
            fillColor: "#b45309",
            fillOpacity: 1,
            weight: 3,
          })
          .bindPopup(destinationLabel)
          .addTo(map)
      : null;

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [32, 32] });
    } else {
      map.setView(bounds[0], 13);
    }

    return () => {
      tiles.remove();
      routeLine?.remove();
      courierMarker.remove();
      destinationMarker?.remove();
      if (courierMarkerRef.current === courierMarker) {
        courierMarkerRef.current = null;
      }
    };
  }, [
    bounds,
    currentLocation.label,
    currentLocation.latitude,
    currentLocation.longitude,
    destinationLabel,
    destinationLatitude,
    destinationLongitude,
    leaflet,
    mapStyle,
    routeCoordinates,
    shouldSimulateRoute,
  ]);

  useEffect(() => {
    if (shouldSimulateRoute) {
      courierMarkerRef.current?.setLatLng(courierPosition);
    } else {
      courierMarkerRef.current?.setLatLng([
        currentLocation.latitude,
        currentLocation.longitude,
      ]);
    }
  }, [
    courierPosition,
    currentLocation.latitude,
    currentLocation.longitude,
    shouldSimulateRoute,
  ]);

  useEffect(() => {
    if (!shouldSimulateRoute) return;

    const startedAt = Date.now();
    const intervalId = window.setInterval(() => {
      const progress = Math.min(
        (Date.now() - startedAt) / ROUTE_SIMULATION_DURATION_MS,
        1,
      );
      setCourierPosition(getPositionAlongRoute(routeCoordinates, progress));
      if (progress >= 1) window.clearInterval(intervalId);
    }, 100);

    return () => window.clearInterval(intervalId);
  }, [
    routeCoordinates,
    shouldSimulateRoute,
  ]);

  return (
    <div className="relative isolate z-0 h-80 overflow-hidden rounded-lg border border-border">
      <div
        className="absolute right-3 top-3 z-[1000] inline-flex overflow-hidden rounded-md border border-zinc-300 bg-white shadow-md"
        aria-label="Map style"
      >
        <button
          type="button"
          aria-pressed={mapStyle === "street"}
          onClick={() => setMapStyle("street")}
          className={`px-3 py-2 text-xs font-semibold ${
            mapStyle === "street"
              ? "bg-zinc-900 text-white"
              : "text-zinc-800 hover:bg-zinc-100"
          }`}
        >
          Street
        </button>
        <button
          type="button"
          aria-pressed={mapStyle === "satellite"}
          onClick={() => setMapStyle("satellite")}
          className={`border-l border-zinc-300 px-3 py-2 text-xs font-semibold ${
            mapStyle === "satellite"
              ? "bg-zinc-900 text-white"
              : "text-zinc-800 hover:bg-zinc-100"
          }`}
        >
          Satellite
        </button>
      </div>
      {mapError && (
        <div
          className="absolute inset-0 flex items-center justify-center bg-muted text-sm text-muted-foreground"
          role="alert"
        >
          Tracking map could not be loaded.
        </div>
      )}
      <div ref={mapContainerRef} className="h-full w-full" />
    </div>
  );
}

"use client";

import { useEffect } from "react";
import {
  CircleMarker,
  MapContainer,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import type { OrderTrackingMapProps } from "./order-tracking-map";

function MapViewport({
  currentLocation,
  destination,
}: OrderTrackingMapProps) {
  const map = useMap();
  const currentLatitude = currentLocation.latitude;
  const currentLongitude = currentLocation.longitude;
  const destinationLatitude = destination?.latitude;
  const destinationLongitude = destination?.longitude;

  useEffect(() => {
    const bounds: [number, number][] = [
      [currentLatitude, currentLongitude],
    ];
    if (
      destinationLatitude !== undefined &&
      destinationLongitude !== undefined
    ) {
      bounds.push([destinationLatitude, destinationLongitude]);
    }

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [32, 32] });
    } else {
      map.setView(bounds[0], 13);
    }
  }, [
    currentLatitude,
    currentLongitude,
    destinationLatitude,
    destinationLongitude,
    map,
  ]);

  return null;
}

export default function OrderTrackingMapView({
  currentLocation,
  destination,
}: OrderTrackingMapProps) {
  return (
    <div className="h-80 overflow-hidden rounded-lg border border-border">
      <MapContainer
        center={[currentLocation.latitude, currentLocation.longitude]}
        zoom={13}
        scrollWheelZoom={false}
        className="h-full w-full"
      >
        <MapViewport
          currentLocation={currentLocation}
          destination={destination}
        />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <CircleMarker
          center={[currentLocation.latitude, currentLocation.longitude]}
          radius={9}
          pathOptions={{
            color: "#ffffff",
            fillColor: "#047857",
            fillOpacity: 1,
            weight: 3,
          }}
        >
          <Popup>{currentLocation.label}</Popup>
        </CircleMarker>
        {destination && (
          <CircleMarker
            center={[destination.latitude, destination.longitude]}
            radius={8}
            pathOptions={{
              color: "#ffffff",
              fillColor: "#b45309",
              fillOpacity: 1,
              weight: 3,
            }}
          >
            <Popup>{destination.label}</Popup>
          </CircleMarker>
        )}
      </MapContainer>
    </div>
  );
}

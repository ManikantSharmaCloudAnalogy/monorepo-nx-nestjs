"use client";

import dynamic from "next/dynamic";

export interface TrackingMapPoint {
  latitude: number;
  longitude: number;
  label: string;
}

export interface OrderTrackingMapProps {
  currentLocation: TrackingMapPoint;
  destination?: TrackingMapPoint;
  route?: TrackingMapPoint[];
  simulateRoute?: boolean;
}

function MapLoading() {
  return (
    <div
      className="flex h-80 items-center justify-center rounded-lg border border-border bg-muted text-sm text-muted-foreground"
      role="status"
    >
      Loading tracking map…
    </div>
  );
}

const LeafletMap = dynamic<OrderTrackingMapProps>(
  () => import("./order-tracking-map-view"),
  { ssr: false, loading: MapLoading },
);

export default function OrderTrackingMap(props: OrderTrackingMapProps) {
  return <LeafletMap {...props} />;
}

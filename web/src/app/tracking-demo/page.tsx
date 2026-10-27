import OrderTrackingMap from "@/components/order-tracking/order-tracking-map";

const DEMO_ROUTE = [
  { latitude: 26.9124, longitude: 75.7873, label: "Pickup · Jaipur" },
  { latitude: 26.9162, longitude: 75.7998, label: "En route · Jaipur" },
  { latitude: 26.9197, longitude: 75.8134, label: "Near destination · Jaipur" },
  { latitude: 26.9239, longitude: 75.8267, label: "Delivered · Jaipur" },
];

export default function TrackingDemoPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6">
        <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
          Order tracking · UI preview
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">
          Track your order
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Demo route through Jaipur. The courier marker moves along the sample
          coordinates and stops at the destination; this is not live GPS.
        </p>
      </div>

      <OrderTrackingMap
        currentLocation={{
          ...DEMO_ROUTE[0],
        }}
        destination={{
          ...DEMO_ROUTE[DEMO_ROUTE.length - 1],
        }}
        route={DEMO_ROUTE}
        simulateRoute
      />

      <p className="mt-3 text-xs text-muted-foreground">
        Map data © OpenStreetMap contributors
      </p>
    </main>
  );
}

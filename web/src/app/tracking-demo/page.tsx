import OrderTrackingMap from "@/components/order-tracking/order-tracking-map";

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
          Demo map with sample Jaipur coordinates. These markers are static and
          are not connected to a real order or live courier location.
        </p>
      </div>

      <OrderTrackingMap
        currentLocation={{
          latitude: 26.9124,
          longitude: 75.7873,
          label: "Courier location · Demo",
        }}
        destination={{
          latitude: 26.9239,
          longitude: 75.8267,
          label: "Delivery destination · Demo",
        }}
      />

      <p className="mt-3 text-xs text-muted-foreground">
        Map data © OpenStreetMap contributors
      </p>
    </main>
  );
}

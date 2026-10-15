import { Suspense } from "react";
import PosterEditor from "@/components/dashboard/poster-editor";

export default function EditPosterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<main className="min-h-[calc(100vh-4rem)] flex-1 px-5 py-10 text-sm text-muted-foreground">Loading poster editor…</main>}>
      <EditPosterContent params={params} />
    </Suspense>
  );
}

async function EditPosterContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PosterEditor posterId={id} />;
}
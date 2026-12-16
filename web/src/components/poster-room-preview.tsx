"use client";

import Image from "next/image";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { ImagePlus, RotateCcw, X } from "lucide-react";

const MAX_ROOM_IMAGE_SIZE = 10 * 1024 * 1024;

type PosterRoomPreviewProps = {
  posterTitle: string;
  posterImageUrl: string;
  posterImageWidth?: number;
  posterImageHeight?: number;
};

type Position = {
  x: number;
  y: number;
};

export default function PosterRoomPreview({
  posterTitle,
  posterImageUrl,
  posterImageWidth,
  posterImageHeight,
}: PosterRoomPreviewProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [roomImageUrl, setRoomImageUrl] = useState<string | null>(null);
  const [roomImageSize, setRoomImageSize] = useState<{ width: number; height: number } | null>(null);
  const [position, setPosition] = useState<Position>({ x: 0.5, y: 0.5 });
  const [posterWidth, setPosterWidth] = useState(0.26);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragOffsetRef = useRef<Position>({ x: 0, y: 0 });
  const posterAspectRatio =
    typeof posterImageWidth === "number" &&
    Number.isFinite(posterImageWidth) &&
    posterImageWidth > 0 &&
    typeof posterImageHeight === "number" &&
    Number.isFinite(posterImageHeight) &&
    posterImageHeight > 0
      ? posterImageWidth / posterImageHeight
      : 2 / 3;
  const roomAspectRatio = roomImageSize
    ? roomImageSize.width / roomImageSize.height
    : 1;
  const maxPosterWidth = Math.min(0.6, 0.9 * posterAspectRatio * roomAspectRatio);
  const minPosterWidth = Math.min(0.1, maxPosterWidth);
  const visiblePosterWidth = Math.min(maxPosterWidth, Math.max(minPosterWidth, posterWidth));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  useEffect(() => {
    if (!roomImageUrl) return;
    return () => URL.revokeObjectURL(roomImageUrl);
  }, [roomImageUrl]);

  useEffect(() => {
    if (!roomImageUrl) return;

    const image = new window.Image();
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) {
        setError("This image could not be opened. Try another photo.");
        setRoomImageUrl(null);
        return;
      }
      if (image.naturalWidth * image.naturalHeight > 40_000_000) {
        setError("This image is too large to preview. Try a smaller photo.");
        setRoomImageUrl(null);
        return;
      }
      setRoomImageSize({
        width: image.naturalWidth,
        height: image.naturalHeight,
      });
    };
    image.onerror = () => {
      setError("This image could not be opened. Try another photo.");
      setRoomImageUrl(null);
    };
    image.src = roomImageUrl;

    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [roomImageUrl]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Choose an image file to continue.");
      return;
    }

    if (file.size > MAX_ROOM_IMAGE_SIZE) {
      setError("Choose an image up to 10 MB.");
      return;
    }

    setError("");
    setRoomImageSize(null);
    setPosition({ x: 0.5, y: 0.5 });
    setPosterWidth(0.26);
    setRoomImageUrl(URL.createObjectURL(file));
  };

  const constrainPosition = (next: Position, width = visiblePosterWidth): Position => {
    const height = width / posterAspectRatio / roomAspectRatio;
    return {
      x: Math.min(1 - width / 2, Math.max(width / 2, next.x)),
      y: Math.min(1 - height / 2, Math.max(height / 2, next.y)),
    };
  };

  const handlePosterPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary) return;
    event.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const bounds = stage.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    dragOffsetRef.current = {
      x: position.x - (event.clientX - bounds.left) / bounds.width,
      y: position.y - (event.clientY - bounds.top) / bounds.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePosterPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const stage = stageRef.current;
    if (!stage) return;

    const bounds = stage.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    setPosition(
      constrainPosition({
        x:
          (event.clientX - bounds.left) / bounds.width +
          dragOffsetRef.current.x,
        y:
          (event.clientY - bounds.top) / bounds.height +
          dragOffsetRef.current.y,
      }),
    );
  };

  const handlePosterKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const movement = 0.02;
    const adjustments: Record<string, Position> = {
      ArrowLeft: { x: -movement, y: 0 },
      ArrowRight: { x: movement, y: 0 },
      ArrowUp: { x: 0, y: -movement },
      ArrowDown: { x: 0, y: movement },
    };
    const adjustment = adjustments[event.key];
    if (!adjustment) return;

    event.preventDefault();
    setPosition((current) =>
      constrainPosition({
        x: current.x + adjustment.x,
        y: current.y + adjustment.y,
      }),
    );
  };

  const clearRoomImage = () => {
    setRoomImageUrl(null);
    setRoomImageSize(null);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
      >
        <ImagePlus className="size-4" aria-hidden="true" />
        See it on your wall
      </button>

      <dialog
        ref={dialogRef}
        onClose={() => setIsOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setIsOpen(false);
        }}
        aria-labelledby="poster-room-preview-title"
        className="m-auto max-h-[90dvh] w-[min(96vw,56rem)] overflow-y-auto rounded-xl border border-border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/60"
      >
        <section className="p-4 sm:p-6">
          <header className="flex items-start justify-between gap-4">
            <div>
              <h2 id="poster-room-preview-title" className="text-lg font-semibold">
                See {posterTitle} on your wall
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Upload a room photo, then drag and resize the poster. Your photo stays on this device.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close room preview"
              className="shrink-0 rounded-md p-2 hover:bg-muted"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </header>

          <input
            ref={fileInputRef}
            id="poster-room-photo"
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="sr-only"
          />

          {error && (
            <p className="mt-4 text-sm text-destructive" role="alert">
              {error}
            </p>
          )}

          {roomImageUrl && roomImageSize ? (
            <div className="mt-5">
              <div
                ref={stageRef}
                className="relative mx-auto max-h-[55vh] w-full overflow-hidden rounded-lg bg-muted"
                style={{
                  aspectRatio: `${roomImageSize.width} / ${roomImageSize.height}`,
                  maxWidth: `min(100%, ${55 * roomAspectRatio}vh)`,
                }}
              >
                <Image
                  src={roomImageUrl}
                  alt="Your room"
                  fill
                  unoptimized
                  sizes="(max-width: 896px) 96vw, 56rem"
                  className="object-contain"
                />
                <button
                  type="button"
                  aria-label="Move poster. Use arrow keys to adjust its position."
                  aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
                  onKeyDown={handlePosterKeyDown}
                  onPointerDown={handlePosterPointerDown}
                  onPointerMove={handlePosterPointerMove}
                  style={{
                    left: `${position.x * 100}%`,
                    top: `${position.y * 100}%`,
                    width: `${visiblePosterWidth * 100}%`,
                    aspectRatio: `${posterAspectRatio}`,
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 touch-none cursor-move border-[5px] border-white bg-white shadow-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <Image
                    src={posterImageUrl}
                    alt=""
                    fill
                    unoptimized
                    sizes="(max-width: 896px) 60vw, 34rem"
                    className="pointer-events-none object-contain"
                  />
                </button>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-end">
                <div>
                  <label htmlFor="poster-preview-size" className="block text-sm font-medium">
                    Poster size
                  </label>
                  <input
                    id="poster-preview-size"
                    type="range"
                    min={minPosterWidth * 100}
                    max={maxPosterWidth * 100}
                    value={visiblePosterWidth * 100}
                    aria-valuetext={`${Math.round(visiblePosterWidth * 100)}% of room photo width`}
                    onChange={(event) => {
                      const nextWidth = Number(event.target.value) / 100;
                      setPosterWidth(nextWidth);
                      setPosition((current) => constrainPosition(current, nextWidth));
                    }}
                    className="mt-2 w-full accent-foreground"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const resetWidth = Math.min(
                      maxPosterWidth,
                      Math.max(minPosterWidth, 0.26),
                    );
                    setPosterWidth(resetWidth);
                    setPosition(
                      constrainPosition({ x: 0.5, y: 0.5 }, resetWidth),
                    );
                  }}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-10 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted"
                >
                  Change photo
                </button>
                <button
                  type="button"
                  onClick={clearRoomImage}
                  className="min-h-10 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted"
                >
                  Remove photo
                </button>
              </div>
            </div>
          ) : roomImageUrl ? (
            <p className="mt-5 text-sm text-muted-foreground" role="status">
              Loading room photo…
            </p>
          ) : (
            <div className="mt-5 rounded-lg border border-dashed border-border bg-card p-6 text-center">
              <p className="text-sm text-muted-foreground">
                Choose a clear photo of the wall where you want to see this poster.
              </p>
              <label
                htmlFor="poster-room-photo"
                className="mt-4 inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              >
                <ImagePlus className="size-4" aria-hidden="true" />
                Upload room photo
              </label>
              <p className="mt-3 text-xs text-muted-foreground">
                Image files up to 10 MB
              </p>
            </div>
          )}
        </section>
      </dialog>
    </>
  );
}

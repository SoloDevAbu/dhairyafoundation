"use client"

import * as React from "react"
import {
  IconCamera,
  IconLoader2,
  IconPhotoUp,
  IconTrash,
  IconZoomIn,
  IconZoomOut,
} from "@tabler/icons-react"
import { toast } from "sonner"

import { AVATAR_UPLOAD } from "@workspace/shared/constants"
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@workspace/ui/components/avatar"
import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { cn } from "@workspace/ui/lib/utils"

import { checkAvatarFile, cropToSquare, loadImage } from "@/lib/avatar-image"
import { initials } from "@/lib/profile-content"

const MIN_ZOOM = 1
const MAX_ZOOM = 3
const MOVE_STEP = 12

type AvatarUploaderProps = {
  name: string
  photo: string | null
  /** Called with an object URL for the new photo, or null when removed. */
  onChange: (photo: string | null, blob: Blob | null) => void
  className?: string
  fallbackClassName?: string
}

/** Profile photo with a camera button: pick a photo, crop it to a square, upload. */
export function AvatarUploader({
  name,
  photo,
  onChange,
  className,
  fallbackClassName,
}: AvatarUploaderProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [source, setSource] = React.useState<{
    url: string
    image: HTMLImageElement
  } | null>(null)

  async function handleFile(file: File | undefined) {
    if (!file) return
    const problem = checkAvatarFile(file)
    if (problem) {
      toast.error("Photo not added", { description: problem })
      return
    }
    const url = URL.createObjectURL(file)
    try {
      const image = await loadImage(url)
      const shortSide = Math.min(image.naturalWidth, image.naturalHeight)
      if (shortSide < AVATAR_UPLOAD.MIN_SOURCE_SIZE) {
        URL.revokeObjectURL(url)
        toast.error("Photo not added", {
          description: `This photo is too small. Choose one at least ${AVATAR_UPLOAD.MIN_SOURCE_SIZE} × ${AVATAR_UPLOAD.MIN_SOURCE_SIZE} pixels.`,
        })
        return
      }
      // "Choose another" replaces the photo being cropped.
      setSource((previous) => {
        if (previous) URL.revokeObjectURL(previous.url)
        return { url, image }
      })
    } catch (error) {
      URL.revokeObjectURL(url)
      toast.error("Photo not added", {
        description: error instanceof Error ? error.message : undefined,
      })
    }
  }

  function closeCropper() {
    if (source) URL.revokeObjectURL(source.url)
    setSource(null)
  }

  const pickPhoto = () => inputRef.current?.click()

  return (
    <div className={cn("relative shrink-0", className)}>
      <Avatar className="size-full ring-4 ring-card">
        {photo ? <AvatarImage src={photo} alt={`Photo of ${name}`} /> : null}
        <AvatarFallback
          className={cn(
            "bg-primary-container font-bold text-primary",
            fallbackClassName
          )}
        >
          {initials(name)}
        </AvatarFallback>
      </Avatar>

      {photo ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <CameraButton label="Change profile photo" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuItem onSelect={pickPhoto}>
              <IconPhotoUp aria-hidden />
              Upload new photo
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => {
                onChange(null, null)
                toast.success("Profile photo removed")
              }}
            >
              <IconTrash aria-hidden />
              Remove photo
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <CameraButton label="Add profile photo" onClick={pickPhoto} />
      )}

      <input
        ref={inputRef}
        type="file"
        accept={AVATAR_UPLOAD.MIME_TYPES.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          void handleFile(event.target.files?.[0])
          event.target.value = ""
        }}
      />

      <Dialog open={!!source} onOpenChange={(open) => !open && closeCropper()}>
        {source ? (
          <CropDialog
            key={source.url}
            image={source.image}
            src={source.url}
            onChoose={pickPhoto}
            onDone={(blob) => {
              onChange(URL.createObjectURL(blob), blob)
              closeCropper()
              toast.success("Profile photo updated")
            }}
          />
        ) : null}
      </Dialog>
    </div>
  )
}

const CameraButton = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<"button"> & { label: string }
>(function CameraButton({ label, className, ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "absolute right-0 bottom-0 grid size-9 place-items-center rounded-full border-2 border-card bg-primary text-primary-foreground shadow-md transition-transform outline-none hover:scale-105 focus-visible:ring-3 focus-visible:ring-ring/50",
        className
      )}
      {...props}
    >
      <IconCamera className="size-4.5" aria-hidden />
    </button>
  )
})

function CropDialog({
  image,
  src,
  onChoose,
  onDone,
}: {
  image: HTMLImageElement
  src: string
  onChoose: () => void
  onDone: (blob: Blob) => void
}) {
  const drag = React.useRef<{ x: number; y: number } | null>(null)
  const [frame, setFrame] = React.useState(0)
  const [zoom, setZoom] = React.useState(1)
  // Latest zoom for handlers that fire faster than React re-renders (key repeat, wheel).
  const zoomRef = React.useRef(1)
  const [offset, setOffset] = React.useState({ x: 0, y: 0 })
  const [saving, setSaving] = React.useState(false)

  const { naturalWidth: width, naturalHeight: height } = image

  // Callback ref: the dialog's portal mounts the frame a render after this
  // component, so an effect on a plain ref would see null.
  const frameRef = React.useCallback((element: HTMLDivElement | null) => {
    if (!element) return
    const observer = new ResizeObserver(([entry]) =>
      setFrame(entry?.contentRect.width ?? 0)
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Start at "cover": the short side fills the square.
  const scale = frame ? (frame / Math.min(width, height)) * zoom : 0
  const shownW = width * scale
  const shownH = height * scale

  // Keep the square covered: the photo can't be moved past its edges.
  const clamp = React.useCallback(
    (next: { x: number; y: number }, z = zoom) => {
      const s = (frame / Math.min(width, height)) * z
      const maxX = Math.max(0, (width * s - frame) / 2)
      const maxY = Math.max(0, (height * s - frame) / 2)
      return {
        x: Math.min(maxX, Math.max(-maxX, next.x)),
        y: Math.min(maxY, Math.max(-maxY, next.y)),
      }
    },
    [frame, width, height, zoom]
  )

  function changeZoom(next: number) {
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next))
    zoomRef.current = z
    setZoom(z)
    setOffset((current) => clamp(current, z))
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    const moves: Record<string, [number, number]> = {
      // Each arrow moves the photo in the direction it points.
      ArrowLeft: [-MOVE_STEP, 0],
      ArrowRight: [MOVE_STEP, 0],
      ArrowUp: [0, -MOVE_STEP],
      ArrowDown: [0, MOVE_STEP],
    }
    const move = moves[event.key]
    if (move) {
      event.preventDefault()
      setOffset((current) =>
        clamp({ x: current.x + move[0], y: current.y + move[1] })
      )
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault()
      changeZoom(zoomRef.current + 0.1)
    } else if (event.key === "-") {
      event.preventDefault()
      changeZoom(zoomRef.current - 0.1)
    }
  }

  async function save() {
    if (!scale) return
    setSaving(true)
    try {
      const left = (frame - shownW) / 2 + offset.x
      const top = (frame - shownH) / 2 + offset.y
      const blob = await cropToSquare(image, {
        x: -left / scale,
        y: -top / scale,
        size: frame / scale,
      })
      // TODO(auth): upload `blob` to the avatars bucket at
      // avatarStoragePath(userId, blob), then PATCH profiles.avatar_url.
      onDone(blob)
    } catch (error) {
      toast.error("Photo not saved", {
        description: error instanceof Error ? error.message : undefined,
      })
      setSaving(false)
    }
  }

  return (
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>Crop profile photo</DialogTitle>
        <DialogDescription>
          Drag to position your face in the circle, and zoom if needed. Your
          photo is saved as a square.
        </DialogDescription>
      </DialogHeader>

      <div
        ref={frameRef}
        role="group"
        tabIndex={0}
        aria-label="Photo position. Drag, or use the arrow keys to move and plus or minus to zoom."
        onKeyDown={handleKeyDown}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { x: event.clientX, y: event.clientY }
        }}
        onPointerMove={(event) => {
          if (!drag.current) return
          const dx = event.clientX - drag.current.x
          const dy = event.clientY - drag.current.y
          drag.current = { x: event.clientX, y: event.clientY }
          setOffset((current) =>
            clamp({ x: current.x + dx, y: current.y + dy })
          )
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onWheel={(event) => changeZoom(zoomRef.current - event.deltaY * 0.002)}
        className="relative mx-auto aspect-square w-full max-w-80 cursor-grab touch-none overflow-hidden rounded-xl bg-muted outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing"
      >
        {scale ? (
          // eslint-disable-next-line @next/next/no-img-element -- local object URL being cropped
          <img
            src={src}
            alt=""
            draggable={false}
            className="pointer-events-none absolute max-w-none"
            style={{
              width: shownW,
              height: shownH,
              left: (frame - shownW) / 2 + offset.x,
              top: (frame - shownH) / 2 + offset.y,
            }}
          />
        ) : null}
        {/* Circle guide: everything outside it is dimmed. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgb(0_0_0/0.55)] ring-2 ring-white/80"
        />
      </div>

      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Zoom out"
          onClick={() => changeZoom(zoomRef.current - 0.2)}
          disabled={zoom <= MIN_ZOOM}
        >
          <IconZoomOut aria-hidden />
        </Button>
        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.01}
          value={zoom}
          aria-label="Zoom"
          onChange={(event) => changeZoom(Number(event.target.value))}
          className="h-2 flex-1 cursor-pointer accent-primary"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Zoom in"
          onClick={() => changeZoom(zoomRef.current + 0.2)}
          disabled={zoom >= MAX_ZOOM}
        >
          <IconZoomIn aria-hidden />
        </Button>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onChoose}>
          <IconPhotoUp aria-hidden />
          Choose another
        </Button>
        <Button type="button" onClick={save} disabled={saving || !scale}>
          {saving ? (
            <IconLoader2 className="animate-spin" aria-hidden />
          ) : (
            <IconCamera aria-hidden />
          )}
          Save Photo
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}

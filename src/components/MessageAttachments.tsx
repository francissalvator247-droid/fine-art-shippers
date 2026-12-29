import { Download, FileText, Film, ImageIcon, Mic, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  formatFileSize,
  inferAttachmentMime,
  isSafeAttachmentUrl,
  type MessageAttachment,
} from "@/lib/attachment-types";
import { cn } from "@/lib/utils";

interface PendingPreviewProps {
  files: File[];
  disabled?: boolean;
  onRemove: (index: number) => void;
}

export function PendingAttachmentsBar({ files, disabled, onRemove }: PendingPreviewProps) {
  const previews = useMemo(
    () =>
      files.map((file) => {
        const mime = inferAttachmentMime(file) ?? file.type;
        const isImage = mime.startsWith("image/");
        const isVideo = mime.startsWith("video/");
        const isAudio = mime.startsWith("audio/");
        return {
          file,
          isImage,
          isVideo,
          isAudio,
          objectUrl: isImage ? URL.createObjectURL(file) : null,
        };
      }),
    [files],
  );

  useEffect(() => {
    return () => {
      for (const p of previews) {
        if (p.objectUrl) URL.revokeObjectURL(p.objectUrl);
      }
    };
  }, [previews]);

  if (files.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2 border-t bg-muted/30 px-3 py-2">
      {previews.map((item, idx) => (
        <div
          key={`${item.file.name}-${item.file.size}-${idx}`}
          className="relative flex max-w-[14rem] items-center gap-2 rounded-md border bg-card py-1.5 pl-1.5 pr-7 text-xs text-card-foreground"
        >
          {item.isImage && item.objectUrl ? (
            <img
              src={item.objectUrl}
              alt={item.file.name}
              className="size-8 shrink-0 rounded object-cover"
            />
          ) : (
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded bg-secondary text-brass">
              {item.isVideo ? (
                <Film className="size-4" />
              ) : item.isAudio ? (
                <Mic className="size-4" />
              ) : (
                <FileText className="size-4" />
              )}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate font-medium">{item.file.name}</p>
            <p className="text-[10px] text-muted-foreground">{formatFileSize(item.file.size)}</p>
          </div>
          <button
            type="button"
            disabled={disabled}
            aria-label={`Remove ${item.file.name}`}
            onClick={() => onRemove(idx)}
            className="absolute right-1 top-1 inline-flex size-5 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <X className="size-3" />
          </button>
        </div>
      ))}
    </div>
  );
}

interface MessageAttachmentsProps {
  attachments?: MessageAttachment[] | undefined;
  isOwnMessage: boolean;
}

export function MessageAttachments({ attachments, isOwnMessage }: MessageAttachmentsProps) {
  const [lightboxImage, setLightboxImage] = useState<MessageAttachment | null>(null);

  if (!attachments || attachments.length === 0) return null;

  const safeAttachments = attachments.filter((att) => isSafeAttachmentUrl(att.url));
  if (safeAttachments.length === 0) return null;

  return (
    <>
      <div className="space-y-2">
        {safeAttachments.map((att) => {
          const downloadHref = `${att.url}?download=1`;

          if (att.kind === "image") {
            return (
              <div key={att.id} className="overflow-hidden rounded-md border border-border/60">
                <button
                  type="button"
                  onClick={() => setLightboxImage(att)}
                  className="group relative block w-full overflow-hidden bg-black/5 text-left"
                  aria-label={`View image ${att.name}`}
                >
                  <img
                    src={att.url}
                    alt={att.name}
                    loading="lazy"
                    className="max-h-64 w-full object-cover transition-transform group-hover:scale-[1.02]"
                  />
                </button>
                <div
                  className={cn(
                    "flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]",
                    isOwnMessage
                      ? "bg-primary/90 text-primary-foreground/90"
                      : "bg-card text-muted-foreground",
                  )}
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <ImageIcon className="size-3 shrink-0" />
                    <span className="truncate">{att.name}</span>
                  </span>
                  <a
                    href={downloadHref}
                    download={att.name}
                    aria-label={`Download ${att.name}`}
                    className="inline-flex shrink-0 items-center gap-1 font-medium hover:underline"
                  >
                    <Download className="size-3" />
                    <span className="sr-only">Download</span>
                  </a>
                </div>
              </div>
            );
          }

          if (att.kind === "video") {
            return (
              <div key={att.id} className="overflow-hidden rounded-md border border-border/60">
                <video
                  src={att.url}
                  controls
                  playsInline
                  preload="metadata"
                  className="max-h-64 w-full bg-black"
                />
                <div
                  className={cn(
                    "flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]",
                    isOwnMessage
                      ? "bg-primary/90 text-primary-foreground/90"
                      : "bg-card text-muted-foreground",
                  )}
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <Film className="size-3 shrink-0" />
                    <span className="truncate">{att.name}</span>
                    <span className="shrink-0 opacity-75">· {formatFileSize(att.size)}</span>
                  </span>
                  <a
                    href={downloadHref}
                    download={att.name}
                    aria-label={`Download ${att.name}`}
                    className="inline-flex shrink-0 items-center gap-1 font-medium hover:underline"
                  >
                    <Download className="size-3" />
                    <span className="sr-only">Download</span>
                  </a>
                </div>
              </div>
            );
          }

          if (att.kind === "audio") {
            return (
              <div
                key={att.id}
                className={cn(
                  "min-w-[14rem] space-y-1.5 rounded-md border p-2.5",
                  isOwnMessage
                    ? "border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground"
                    : "border-border bg-secondary/60 text-foreground",
                )}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                    <Mic className="size-3.5 shrink-0 text-brass" />
                    <span className="truncate">{att.name}</span>
                  </span>
                  <a
                    href={downloadHref}
                    download={att.name}
                    aria-label={`Download ${att.name}`}
                    className="inline-flex shrink-0 items-center gap-1 opacity-80 hover:opacity-100"
                  >
                    <Download className="size-3.5" />
                    <span className="sr-only">Download</span>
                  </a>
                </div>
                <audio
                  src={att.url}
                  controls
                  preload="metadata"
                  className="h-9 w-full"
                />
                <p className="text-[10px] opacity-75">{formatFileSize(att.size)}</p>
              </div>
            );
          }

          return (
            <a
              key={att.id}
              href={downloadHref}
              download={att.name}
              className={cn(
                "flex items-center gap-2.5 rounded-md border px-3 py-2 text-xs transition-colors",
                isOwnMessage
                  ? "border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground hover:bg-primary-foreground/15"
                  : "border-border bg-secondary/60 text-foreground hover:bg-secondary",
              )}
            >
              <FileText className="size-4 shrink-0 text-brass" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{att.name}</p>
                <p className="text-[10px] opacity-75">{formatFileSize(att.size)}</p>
              </div>
              <Download className="size-4 shrink-0 opacity-80" />
            </a>
          );
        })}
      </div>

      <Dialog open={lightboxImage !== null} onOpenChange={(open) => !open && setLightboxImage(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="truncate pr-6 text-base font-medium">
              {lightboxImage?.name ?? "Image preview"}
            </DialogTitle>
            <DialogDescription>
              {lightboxImage ? formatFileSize(lightboxImage.size) : ""}
            </DialogDescription>
          </DialogHeader>
          {lightboxImage && (
            <div className="space-y-4">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.name}
                className="max-h-[70vh] w-full rounded-md bg-muted object-contain"
              />
              <div className="flex justify-end">
                <a
                  href={`${lightboxImage.url}?download=1`}
                  download={lightboxImage.name}
                  className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  <Download className="size-4" /> Download image
                </a>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

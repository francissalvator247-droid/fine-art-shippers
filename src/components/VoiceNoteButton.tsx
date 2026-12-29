import { Mic, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface VoiceNoteButtonProps {
  disabled?: boolean;
  className?: string;
  onRecorded: (file: File) => void;
}

const MAX_RECORDING_SECONDS = 180; // 3 minutes

function pickSupportedAudioMime(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === "undefined") {
    return { mimeType: "audio/webm", ext: ".webm" };
  }
  const candidates = [
    { mimeType: "audio/webm;codecs=opus", ext: ".webm" },
    { mimeType: "audio/webm", ext: ".webm" },
    { mimeType: "audio/mp4", ext: ".m4a" },
    { mimeType: "audio/ogg;codecs=opus", ext: ".ogg" },
    { mimeType: "audio/ogg", ext: ".ogg" },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: "", ext: ".webm" };
}

function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function VoiceNoteButton({ disabled, className, onRecorded }: VoiceNoteButtonProps) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const chosenExtRef = useRef(".webm");
  const chosenMimeRef = useRef("audio/webm");

  const cleanupMedia = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    recorderRef.current = null;
    chunksRef.current = [];
    setRecording(false);
    setSeconds(0);
  };

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      cleanupMedia();
    };
  }, []);

  const stopRecording = (cancel: boolean) => {
    cancelledRef.current = cancel;
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    } else {
      cleanupMedia();
    }
  };

  const startRecording = async () => {
    if (disabled || recording) return;
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      toast.error("Voice recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelledRef.current = false;

      const { mimeType, ext } = pickSupportedAudioMime();
      chosenExtRef.current = ext;
      chosenMimeRef.current = mimeType ? (mimeType.split(";")[0] ?? "audio/webm") : "audio/webm";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const shouldSave = !cancelledRef.current && chunksRef.current.length > 0;
        const blobType = recorder.mimeType || chosenMimeRef.current || "audio/webm";
        const recordedChunks = [...chunksRef.current];
        const fileExt = chosenExtRef.current;
        cleanupMedia();

        if (!shouldSave) return;

        const cleanType = (blobType.split(";")[0] ?? "audio/webm").toLowerCase();
        const blob = new Blob(recordedChunks, { type: cleanType });
        if (blob.size === 0) return;

        const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        const file = new File([blob], `voice-note-${stamp}${fileExt}`, { type: cleanType });
        onRecorded(file);
      };

      recorder.onerror = () => {
        toast.error("Recording stopped unexpectedly. Please try again.");
        cleanupMedia();
      };

      recorder.start(250);
      setRecording(true);
      setSeconds(0);

      timerRef.current = window.setInterval(() => {
        setSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORDING_SECONDS) {
            stopRecording(false);
          }
          return next;
        });
      }, 1000);
    } catch {
      cleanupMedia();
      toast.error("Microphone access was denied. Please allow microphone permissions to record.");
    }
  };

  if (recording) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "inline-flex shrink-0 items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-2 text-xs font-medium text-destructive",
          className,
        )}
      >
        <span className="size-2 animate-pulse rounded-full bg-destructive" aria-hidden="true" />
        <span className="tabular-nums">{formatDuration(seconds)}</span>
        <button
          type="button"
          onClick={() => stopRecording(false)}
          aria-label="Stop and attach voice note"
          title="Stop and attach voice note"
          className="inline-flex size-6 items-center justify-center rounded bg-destructive text-destructive-foreground transition-colors hover:bg-destructive/90"
        >
          <Square className="size-3 fill-current" />
        </button>
        <button
          type="button"
          onClick={() => stopRecording(true)}
          aria-label="Cancel voice note"
          title="Cancel voice note"
          className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </div>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label="Record voice note"
      title="Record voice note"
      disabled={disabled}
      onClick={() => void startRecording()}
      className={cn("shrink-0", className)}
    >
      <Mic className="size-4" />
    </Button>
  );
}

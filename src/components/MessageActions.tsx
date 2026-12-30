import { Check, Copy, Pencil, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MAX_MESSAGE_LENGTH, type SupportMessage } from "@/lib/support-chat";

function getCopyableText(message: SupportMessage): string {
  const trimmed = message.body.trim();
  if (trimmed.length > 0) return trimmed;
  if (message.attachments && message.attachments.length > 0) {
    return message.attachments.map((att) => att.name).join(", ");
  }
  return "";
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea fallback below.
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function CopyMessageButton({ message }: { message: SupportMessage }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const text = getCopyableText(message);
    if (!text) return;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      toast.success("Message copied.");
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      toast.error("Could not copy message.");
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={copied ? "Message copied" : "Copy message"}
      title={copied ? "Copied" : "Copy message"}
      className="inline-flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
    </button>
  );
}

export function EditMessageButton({ onEdit }: { onEdit: () => void }) {
  return (
    <button
      type="button"
      onClick={onEdit}
      aria-label="Edit message"
      title="Edit message"
      className="inline-flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <Pencil className="size-3" />
    </button>
  );
}

export function InlineMessageEditor({
  initialBody,
  hasAttachments,
  saving,
  onSave,
  onCancel,
}: {
  initialBody: string;
  hasAttachments: boolean;
  saving: boolean;
  onSave: (nextBody: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initialBody);

  const submit = () => {
    if (saving) return;
    if (!draft.trim() && !hasAttachments) {
      toast.error("Message cannot be empty.");
      return;
    }
    void onSave(draft);
  };

  return (
    <div className="w-full min-w-[14rem] space-y-2">
      <Textarea
        aria-label="Edit message"
        value={draft}
        maxLength={MAX_MESSAGE_LENGTH}
        rows={2}
        autoFocus
        disabled={saving}
        className="min-h-16 resize-none bg-background text-sm text-foreground"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
      />
      <div className="flex items-center justify-end gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={onCancel}
          className="h-7 px-2 text-xs text-foreground"
        >
          <X className="size-3" />
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={saving || (!draft.trim() && !hasAttachments)}
          onClick={submit}
          className="h-7 bg-brass px-2.5 text-xs text-brass-foreground hover:bg-brass/90"
        >
          <Check className="size-3" />
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

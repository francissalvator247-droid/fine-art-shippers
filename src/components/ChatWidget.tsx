import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  type Timestamp,
} from "firebase/firestore";
import { MessageCircle, Paperclip, RotateCcw, Send, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { MessageAttachments, PendingAttachmentsBar } from "@/components/MessageAttachments";
import { VoiceNoteButton } from "@/components/VoiceNoteButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ATTACHMENT_ACCEPT,
  MAX_ATTACHMENTS_PER_MESSAGE,
  validatePendingFiles,
} from "@/lib/attachment-types";
import { db, handleFirestoreError, OperationType } from "@/lib/firebase";
import { OPEN_CHAT_EVENT } from "@/lib/site";
import {
  isValidConversationId,
  MAX_EMAIL_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  parseAttachments,
  sendVisitorMessage,
  startConversation,
  type SupportMessage,
} from "@/lib/support-chat";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "fas_chat_id";

function formatTime(ts: Timestamp | null): string {
  if (!ts) return "Just now";
  try {
    return ts.toDate().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [text, setText] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isValidConversationId(stored)) {
      setConversationId(stored);
    } else if (stored) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_CHAT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!open || !conversationId || !isValidConversationId(conversationId)) {
      return;
    }
    setLoadingMessages(true);
    const messagesPath = `conversations/${conversationId}/messages`;
    const q = query(collection(db, messagesPath), orderBy("createdAt", "asc"), limit(100));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const next: SupportMessage[] = snapshot.docs.map((d) => {
          const data = d.data() as {
            sender?: unknown;
            body?: unknown;
            attachments?: unknown;
            adminUid?: unknown;
            createdAt?: Timestamp | null;
          };
          const attachments = parseAttachments(data.attachments);
          const base: SupportMessage = {
            id: d.id,
            sender: data.sender === "admin" ? "admin" : "visitor",
            body: typeof data.body === "string" ? data.body : "",
            createdAt: data.createdAt ?? null,
          };
          if (attachments) {
            base.attachments = attachments;
          }
          if (typeof data.adminUid === "string") {
            base.adminUid = data.adminUid;
          }
          return base;
        });
        setMessages(next);
        setLoadingMessages(false);
      },
      (error) => {
        setLoadingMessages(false);
        console.error(error);
        toast.error("Could not load conversation history.");
        handleFirestoreError(error, OperationType.LIST, messagesPath);
      },
    );

    return unsubscribe;
  }, [open, conversationId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, open]);

  const handleReset = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    setConversationId(null);
    setMessages([]);
    setText("");
    setPendingFiles([]);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { files } = e.target;
    if (!files || files.length === 0) return;
    const { accepted, error } = validatePendingFiles(pendingFiles.length, files);
    if (error) toast.error(error);
    if (accepted.length > 0) {
      setPendingFiles((prev) => [...prev, ...accepted].slice(0, MAX_ATTACHMENTS_PER_MESSAGE));
    }
    e.target.value = "";
  };

  const removePendingFile = (index: number) => {
    setPendingFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleVoiceNoteRecorded = (file: File) => {
    const { accepted, error } = validatePendingFiles(pendingFiles.length, [file]);
    if (error) toast.error(error);
    if (accepted.length > 0) {
      setPendingFiles((prev) => [...prev, ...accepted].slice(0, MAX_ATTACHMENTS_PER_MESSAGE));
    }
  };

  const canSend =
    !sending &&
    (Boolean(text.trim()) || pendingFiles.length > 0) &&
    (Boolean(conversationId) || Boolean(name.trim()));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if ((!body && pendingFiles.length === 0) || sending) return;
    if (!conversationId && !name.trim()) return;

    setSending(true);
    try {
      if (conversationId) {
        await sendVisitorMessage(conversationId, body, pendingFiles);
        setText("");
        setPendingFiles([]);
      } else {
        const id = await startConversation({ name, email, body, files: pendingFiles });
        window.localStorage.setItem(STORAGE_KEY, id);
        setConversationId(id);
        setText("");
        setPendingFiles([]);
      }
    } catch (error) {
      const msg =
        error instanceof Error && !error.message.startsWith("{")
          ? error.message
          : "Your message could not be sent. Please try again.";
      toast.error(msg);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {open && (
        <section
          aria-label="Customer support chat"
          className="fixed inset-x-3 bottom-20 z-50 flex max-h-[min(34rem,calc(100dvh-7rem))] flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-lift sm:inset-x-auto sm:right-6 sm:w-96"
        >
          <header className="flex items-center justify-between gap-3 bg-ink px-4 py-3 text-ink-foreground">
            <div className="min-w-0">
              <h2 className="font-sans text-sm font-semibold">Customer support</h2>
              <p className="truncate text-xs text-ink-muted">
                We usually reply within a few minutes
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {conversationId && (
                <button
                  type="button"
                  aria-label="Start new conversation"
                  title="Start new conversation"
                  onClick={handleReset}
                  className="inline-flex size-8 items-center justify-center rounded-md text-ink-muted transition-colors hover:text-brass"
                >
                  <RotateCcw className="size-4" />
                </button>
              )}
              <button
                type="button"
                aria-label="Close chat"
                onClick={() => setOpen(false)}
                className="inline-flex size-8 items-center justify-center rounded-md text-ink-muted transition-colors hover:text-ink-foreground"
              >
                <X className="size-5" />
              </button>
            </div>
          </header>

          {conversationId ? (
            <div className="flex-1 space-y-2.5 overflow-y-auto bg-muted/40 p-4" aria-live="polite">
              {loadingMessages && messages.length === 0 ? (
                <p className="text-center text-xs text-muted-foreground">Loading messages…</p>
              ) : messages.length === 0 ? (
                <p className="text-center text-xs text-muted-foreground">
                  Your message has been sent. Our team will reply here shortly.
                </p>
              ) : (
                messages.map((m) => {
                  const isOwn = m.sender === "visitor";
                  return (
                    <div
                      key={m.id}
                      className={cn(
                        "flex flex-col gap-1",
                        isOwn ? "items-end" : "items-start",
                      )}
                    >
                      <div
                        className={cn(
                          "max-w-[88%] space-y-2 whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm",
                          isOwn
                            ? "bg-primary text-primary-foreground"
                            : "border bg-card text-card-foreground",
                        )}
                      >
                        <MessageAttachments attachments={m.attachments} isOwnMessage={isOwn} />
                        {m.body && <p>{m.body}</p>}
                      </div>
                      <span className="px-1 text-[11px] text-muted-foreground">
                        {isOwn ? "You" : "Support team"}
                        {m.createdAt ? ` · ${formatTime(m.createdAt)}` : ""}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>
          ) : (
            <div className="space-y-3 p-4">
              <p className="text-sm text-muted-foreground">
                Tell us who you are and how we can help. You can attach images, videos, or
                documents.
              </p>
              <Input
                aria-label="Your name"
                placeholder="Your name"
                value={name}
                maxLength={MAX_NAME_LENGTH}
                onChange={(e) => setName(e.target.value)}
              />
              <Input
                aria-label="Your email (optional)"
                type="email"
                placeholder="Your email (optional)"
                value={email}
                maxLength={MAX_EMAIL_LENGTH}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          )}

          <PendingAttachmentsBar
            files={pendingFiles}
            disabled={sending}
            onRemove={removePendingFile}
          />

          <form onSubmit={onSubmit} className="flex items-end gap-2 border-t p-3">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ATTACHMENT_ACCEPT}
              className="hidden"
              onChange={handleFileChange}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Attach files, images, or videos"
              title="Attach files, images, or videos"
              disabled={sending || pendingFiles.length >= MAX_ATTACHMENTS_PER_MESSAGE}
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip className="size-4" />
            </Button>
            <VoiceNoteButton
              disabled={sending || pendingFiles.length >= MAX_ATTACHMENTS_PER_MESSAGE}
              onRecorded={handleVoiceNoteRecorded}
            />
            <Textarea
              aria-label="Message"
              placeholder="Type your message"
              rows={conversationId ? 1 : 2}
              value={text}
              maxLength={MAX_MESSAGE_LENGTH}
              className="min-h-10 resize-none"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  void onSubmit(e);
                }
              }}
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Send message"
              disabled={!canSend}
            >
              <Send />
            </Button>
          </form>
        </section>
      )}
      <button
        type="button"
        aria-label={open ? "Close support chat" : "Open support chat"}
        onClick={() => setOpen((v) => !v)}
        className="fixed bottom-5 right-4 z-50 inline-flex size-14 items-center justify-center rounded-full bg-brass text-brass-foreground shadow-lift transition-transform hover:scale-105 sm:right-6"
      >
        {open ? <X className="size-6" /> : <MessageCircle className="size-6" />}
      </button>
    </>
  );
}

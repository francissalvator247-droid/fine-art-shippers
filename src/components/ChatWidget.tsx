import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  type Timestamp,
} from "firebase/firestore";
import { Bell, BellOff, CheckCheck, MessageCircle, Paperclip, RotateCcw, Send, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { toast } from "sonner";
import {
  CopyMessageButton,
  EditMessageButton,
  InlineMessageEditor,
} from "@/components/MessageActions";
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
import {
  isVisitorSoundEnabled,
  playLoudNotificationTone,
  registerNotificationServiceWorker,
  requestDeviceNotificationPermission,
  setVisitorSoundEnabled,
  showDeviceNotification,
  unlockNotificationAudio,
} from "@/lib/notification-sound";
import { OPEN_CHAT_EVENT } from "@/lib/site";
import {
  editChatMessage,
  isValidConversationId,
  markVisitorRead,
  MAX_EMAIL_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  parseAttachments,
  sendVisitorMessage,
  startConversation,
  updateVisitorPresence,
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

function makeAlertPreview(message: SupportMessage): string {
  const collapsed = message.body.replace(/\s+/g, " ").trim();
  if (collapsed.length > 0) {
    return collapsed.slice(0, 120);
  }
  const count = message.attachments?.length ?? 0;
  if (count === 1) {
    const first = message.attachments![0]!;
    if (first.kind === "image") return `Photo: ${first.name}`;
    if (first.kind === "video") return `Video: ${first.name}`;
    if (first.kind === "audio") return "Sent a voice note";
    return `File: ${first.name}`;
  }
  if (count > 1) {
    return `Sent ${count} attachments`;
  }
  return "You have a new reply from support.";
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
  const [unreadCount, setUnreadCount] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const [alertPulse, setAlertPulse] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [incomingAlert, setIncomingAlert] = useState<{
    id: string;
    preview: string;
    isNewCount: number;
  } | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const openRef = useRef(open);
  const soundOnRef = useRef(true);
  const lastMarkedReadMsRef = useRef(0);
  const latestAdminMessageMsRef = useRef(0);
  const initialMessagesLoadRef = useRef(true);
  const seenAdminIdsRef = useRef(new Set<string>());
  const alertPulseTimerRef = useRef<number | null>(null);
  const baseTitleRef = useRef<string | null>(null);

  useEffect(() => {
    openRef.current = open;
    if (open && !document.hidden) {
      setUnreadCount(0);
      setAlertPulse(false);
    }
  }, [open]);

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  useEffect(() => {
    const initialSound = isVisitorSoundEnabled();
    setSoundOn(initialSound);
    soundOnRef.current = initialSound;

    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isValidConversationId(stored)) {
      setConversationId(stored);
      void registerNotificationServiceWorker();
    } else if (stored) {
      window.localStorage.removeItem(STORAGE_KEY);
    }

    const onOpen = () => {
      unlockNotificationAudio();
      setOpen(true);
    };
    const unlock = () => unlockNotificationAudio();
    const onServiceWorkerMessage = (event: MessageEvent) => {
      const payload = event.data as { type?: unknown } | null;
      if (payload && payload.type === "fas-open-chat") {
        unlockNotificationAudio();
        setOpen(true);
      }
    };

    window.addEventListener(OPEN_CHAT_EVENT, onOpen);
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock, { passive: true });
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onServiceWorkerMessage);
    }

    return () => {
      window.removeEventListener(OPEN_CHAT_EVENT, onOpen);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", onServiceWorkerMessage);
      }
      if (alertPulseTimerRef.current !== null) {
        window.clearTimeout(alertPulseTimerRef.current);
      }
    };
  }, []);

  // Listen to conversation messages even when chatbox is closed so visitors receive instant alerts.
  useEffect(() => {
    initialMessagesLoadRef.current = true;
    seenAdminIdsRef.current.clear();
    setIncomingAlert(null);

    if (!conversationId || !isValidConversationId(conversationId)) {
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
            editedAt?: Timestamp | null;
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
          if (data.editedAt) {
            base.editedAt = data.editedAt;
          }
          return base;
        });

        if (initialMessagesLoadRef.current) {
          initialMessagesLoadRef.current = false;
          for (const m of next) {
            if (m.sender === "admin") {
              seenAdminIdsRef.current.add(m.id);
            }
          }
        } else {
          const newAdminMessages: SupportMessage[] = [];
          for (const m of next) {
            if (m.sender === "admin" && !seenAdminIdsRef.current.has(m.id)) {
              seenAdminIdsRef.current.add(m.id);
              newAdminMessages.push(m);
            }
          }
          if (newAdminMessages.length > 0) {
            const latest = newAdminMessages[newAdminMessages.length - 1]!;
            setIncomingAlert({
              id: latest.id,
              preview: makeAlertPreview(latest),
              isNewCount: newAdminMessages.length,
            });
          }
        }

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
  }, [conversationId]);

  // Fire loud chime, vibration, toast message, unread badge, and phone notification bar alert.
  useEffect(() => {
    if (!incomingAlert) return;

    if (soundOnRef.current) {
      playLoudNotificationTone();
      setAlertPulse(true);
      if (alertPulseTimerRef.current !== null) {
        window.clearTimeout(alertPulseTimerRef.current);
      }
      alertPulseTimerRef.current = window.setTimeout(() => setAlertPulse(false), 4500);
    }

    if (!openRef.current || document.hidden) {
      setUnreadCount((prev) => prev + incomingAlert.isNewCount);
    }

    toast.info("New message from Support team", {
      description: incomingAlert.preview,
      duration: 6000,
      action: {
        label: "Open chat",
        onClick: () => {
          unlockNotificationAudio();
          setOpen(true);
        },
      },
    });

    showDeviceNotification(
      "Fine Art Shippers Support",
      incomingAlert.preview,
      () => {
        unlockNotificationAudio();
        setOpen(true);
      },
      {
        tag: "fas-support-reply",
        url: window.location.pathname,
        requireInteraction: true,
      },
    );
  }, [incomingAlert]);

  // Show unread reply count in the browser tab title.
  useEffect(() => {
    if (unreadCount > 0) {
      if (baseTitleRef.current === null) {
        baseTitleRef.current = document.title;
      }
      document.title = `(${unreadCount}) New message · ${baseTitleRef.current}`;
    } else if (baseTitleRef.current !== null) {
      document.title = baseTitleRef.current;
      baseTitleRef.current = null;
    }
  }, [unreadCount]);

  useEffect(() => {
    return () => {
      if (baseTitleRef.current !== null) {
        document.title = baseTitleRef.current;
      }
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, open]);

  // Visitor presence heartbeat (45s while visible) and unload offline signal
  useEffect(() => {
    lastMarkedReadMsRef.current = 0;
    latestAdminMessageMsRef.current = 0;
    if (!conversationId || !isValidConversationId(conversationId)) {
      return;
    }

    const sendHeartbeat = (online: boolean) => {
      void updateVisitorPresence(conversationId, online);
    };

    sendHeartbeat(!document.hidden);

    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        sendHeartbeat(true);
      }
    }, 45_000);

    const onVisibilityChange = () => {
      const visible = !document.hidden;
      sendHeartbeat(visible);
      if (visible && openRef.current) {
        setUnreadCount(0);
        setAlertPulse(false);
        if (latestAdminMessageMsRef.current > lastMarkedReadMsRef.current) {
          lastMarkedReadMsRef.current = latestAdminMessageMsRef.current;
          void markVisitorRead(conversationId);
        }
      }
    };

    const onPageHide = () => {
      sendHeartbeat(false);
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [conversationId]);

  let latestAdminMessageMs = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m && m.sender === "admin" && m.createdAt) {
      try {
        latestAdminMessageMs = m.createdAt.toMillis();
      } catch {
        latestAdminMessageMs = 0;
      }
      break;
    }
  }

  // Mark admin messages as viewed only when chatbox is open and tab is visible
  useEffect(() => {
    latestAdminMessageMsRef.current = latestAdminMessageMs;
    if (
      !open ||
      !conversationId ||
      !isValidConversationId(conversationId) ||
      document.hidden ||
      latestAdminMessageMs <= 0 ||
      latestAdminMessageMs <= lastMarkedReadMsRef.current
    ) {
      return;
    }
    lastMarkedReadMsRef.current = latestAdminMessageMs;
    void markVisitorRead(conversationId);
  }, [open, conversationId, latestAdminMessageMs]);

  const handleToggleSound = async () => {
    const next = !soundOn;
    setSoundOn(next);
    setVisitorSoundEnabled(next);
    if (next) {
      unlockNotificationAudio();
      playLoudNotificationTone();
      setAlertPulse(true);
      if (alertPulseTimerRef.current !== null) {
        window.clearTimeout(alertPulseTimerRef.current);
      }
      alertPulseTimerRef.current = window.setTimeout(() => setAlertPulse(false), 1800);
      const granted = await requestDeviceNotificationPermission();
      toast.success(
        granted
          ? "Loud alert tone and phone notifications enabled."
          : "Loud chat alert tone enabled.",
      );
    } else {
      toast.info("Chat notification tone muted.");
    }
  };

  const handleSaveEdit = async (message: SupportMessage, nextBody: string) => {
    if (!conversationId) return;
    const trimmed = nextBody.trim();
    if (trimmed === message.body.trim()) {
      setEditingMessageId(null);
      return;
    }
    setSavingEdit(true);
    try {
      const lastMessage = messages[messages.length - 1];
      const payload: Parameters<typeof editChatMessage>[0] = {
        conversationId,
        messageId: message.id,
        rawBody: trimmed,
        updatePreview: lastMessage?.id === message.id,
      };
      if (message.attachments) {
        payload.attachments = message.attachments;
      }
      await editChatMessage(payload);
      setEditingMessageId(null);
      toast.success("Message updated.");
    } catch (error) {
      const msg =
        error instanceof Error && !error.message.startsWith("{")
          ? error.message
          : "Could not edit message. Please try again.";
      toast.error(msg);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleReset = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    lastMarkedReadMsRef.current = 0;
    latestAdminMessageMsRef.current = 0;
    initialMessagesLoadRef.current = true;
    seenAdminIdsRef.current.clear();
    setIncomingAlert(null);
    setUnreadCount(0);
    setAlertPulse(false);
    setEditingMessageId(null);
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

    unlockNotificationAudio();
    void registerNotificationServiceWorker();
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
      void requestDeviceNotificationPermission();
    }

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
              <button
                type="button"
                aria-label={soundOn ? "Mute reply notifications" : "Enable reply notifications"}
                title={
                  soundOn
                    ? "Reply alerts on — click to mute"
                    : "Reply alerts muted — click to enable"
                }
                onClick={() => void handleToggleSound()}
                className={cn(
                  "relative inline-flex size-8 items-center justify-center rounded-md transition-colors",
                  soundOn ? "text-brass hover:text-brass/80" : "text-ink-muted hover:text-ink-foreground",
                  alertPulse && "ring-2 ring-brass/60",
                )}
              >
                {soundOn ? (
                  <Bell className={cn("size-4", alertPulse && "animate-bounce")} />
                ) : (
                  <BellOff className="size-4" />
                )}
                {soundOn && (
                  <span
                    className={cn(
                      "absolute right-1.5 top-1.5 size-1.5 rounded-full bg-brass",
                      alertPulse && "animate-ping",
                    )}
                    aria-hidden="true"
                  />
                )}
              </button>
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
                  const isEditing = editingMessageId === m.id;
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
                        {isEditing ? (
                          <InlineMessageEditor
                            initialBody={m.body}
                            hasAttachments={(m.attachments?.length ?? 0) > 0}
                            saving={savingEdit}
                            onSave={(nextBody) => handleSaveEdit(m, nextBody)}
                            onCancel={() => setEditingMessageId(null)}
                          />
                        ) : (
                          m.body && <p>{m.body}</p>
                        )}
                      </div>
                      <div className="inline-flex flex-wrap items-center gap-1 px-1 text-[11px] text-muted-foreground">
                        <span>
                          {isOwn ? "You" : "Support team"}
                          {m.createdAt ? ` · ${formatTime(m.createdAt)}` : ""}
                          {m.editedAt ? " · edited" : ""}
                        </span>
                        {isOwn && (
                          <CheckCheck
                            className="size-3.5 text-muted-foreground"
                            aria-label="Sent"
                          />
                        )}
                        {!isEditing && <CopyMessageButton message={m} />}
                        {isOwn && !isEditing && (
                          <EditMessageButton onEdit={() => setEditingMessageId(m.id)} />
                        )}
                      </div>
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
        aria-label={
          open
            ? "Close support chat"
            : unreadCount > 0
              ? `Open support chat (${unreadCount} unread)`
              : "Open support chat"
        }
        onClick={() => {
          unlockNotificationAudio();
          void registerNotificationServiceWorker();
          setOpen((v) => !v);
        }}
        className={cn(
          "fixed bottom-5 right-4 z-50 inline-flex size-14 items-center justify-center rounded-full bg-brass text-brass-foreground shadow-lift transition-transform hover:scale-105 sm:right-6",
          alertPulse && !open && "ring-4 ring-brass/50 animate-pulse",
        )}
      >
        {open ? <X className="size-6" /> : <MessageCircle className="size-6" />}
        {!open && unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white shadow"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>
    </>
  );
}

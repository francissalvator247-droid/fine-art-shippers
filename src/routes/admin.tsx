import { createFileRoute, Link } from "@tanstack/react-router";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  type Timestamp,
} from "firebase/firestore";
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Inbox,
  LogOut,
  Mail,
  MessageCircle,
  Paperclip,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import {
  CopyMessageButton,
  EditMessageButton,
  InlineMessageEditor,
} from "@/components/MessageActions";
import { MessageAttachments, PendingAttachmentsBar } from "@/components/MessageAttachments";
import { ThemeToggle } from "@/components/ThemeToggle";
import { VoiceNoteButton } from "@/components/VoiceNoteButton";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  ATTACHMENT_ACCEPT,
  MAX_ATTACHMENTS_PER_MESSAGE,
  validatePendingFiles,
} from "@/lib/attachment-types";
import { auth, db, googleProvider, handleFirestoreError, OperationType } from "@/lib/firebase";
import {
  isSoundEnabled,
  playNotificationTone,
  requestDeviceNotificationPermission,
  setSoundEnabled,
  showDeviceNotification,
  unlockNotificationAudio,
} from "@/lib/notification-sound";
import {
  claimOrVerifyOwner,
  deleteConversation,
  editChatMessage,
  fetchConversationEmail,
  isVisitorCurrentlyOnline,
  markConversationRead,
  MAX_MESSAGE_LENGTH,
  parseAttachments,
  sendAdminReply,
  type SupportConversation,
  type SupportMessage,
} from "@/lib/support-chat";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [{ title: "Team dashboard | Fine Art Shippers" }, { name: "robots", content: "noindex" }],
  }),
  component: TeamDashboard,
});

function formatTimestamp(ts: Timestamp | null): string {
  if (!ts) return "Just now";
  try {
    const date = ts.toDate();
    const diffMs = Date.now() - date.getTime();
    if (diffMs < 60_000) return "Just now";
    if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}m ago`;
    if (diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)}h ago`;
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

function formatExactTime(ts: Timestamp | null): string {
  if (!ts) return "Just now";
  try {
    return ts.toDate().toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

type AccessState = "loading" | "signed-out" | "verifying" | "owner" | "denied" | "unverified";

function TeamDashboard() {
  const [user, setUser] = useState<User | null>(null);
  const [access, setAccess] = useState<AccessState>("loading");
  const [signingIn, setSigningIn] = useState(false);

  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [visitorEmail, setVisitorEmail] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [tonePulse, setTonePulse] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const initialInboxLoadRef = useRef(true);
  const seenMessageTimesRef = useRef(new Map<string, number>());
  const soundOnRef = useRef(true);
  const selectedIdRef = useRef<string | null>(null);
  const tonePulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const initial = isSoundEnabled();
    setSoundOn(initial);
    soundOnRef.current = initial;

    const unlock = () => unlockNotificationAudio();
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      if (tonePulseTimerRef.current !== null) {
        window.clearTimeout(tonePulseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  // Local clock tick so stale online indicators transition to offline with zero Firestore reads.
  useEffect(() => {
    if (access !== "owner") return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [access]);

  // Auth listener + automatic first-login owner claim
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setAccess("signed-out");
        setConversations([]);
        setSelectedId(null);
        setMessages([]);
        setPendingFiles([]);
        return;
      }

      setAccess("verifying");
      try {
        const result = await claimOrVerifyOwner(currentUser);
        if (result.status === "owner") {
          setAccess("owner");
          if (result.newlyClaimed) {
            toast.success("Your account is now registered as the dashboard owner.");
          }
        } else if (result.status === "unverified") {
          setAccess("unverified");
        } else {
          setAccess("denied");
        }
      } catch (error) {
        console.error(error);
        toast.error("Could not verify dashboard access.");
        setAccess("denied");
      }
    });
    return unsubscribe;
  }, []);

  // Live conversations list (only once verified as owner)
  useEffect(() => {
    if (access !== "owner") return;
    initialInboxLoadRef.current = true;
    seenMessageTimesRef.current.clear();

    const q = query(collection(db, "conversations"), orderBy("lastMessageAt", "desc"), limit(50));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: SupportConversation[] = snapshot.docs.map((d) => {
          const data = d.data() as {
            visitorName?: unknown;
            hasEmail?: unknown;
            adminUnread?: unknown;
            lastMessagePreview?: unknown;
            createdAt?: Timestamp | null;
            lastMessageAt?: Timestamp | null;
            visitorOnline?: unknown;
            visitorLastSeenAt?: Timestamp | null;
            visitorLastReadAt?: Timestamp | null;
          };
          return {
            id: d.id,
            visitorName: typeof data.visitorName === "string" ? data.visitorName : "Visitor",
            hasEmail: Boolean(data.hasEmail),
            adminUnread: Boolean(data.adminUnread),
            lastMessagePreview:
              typeof data.lastMessagePreview === "string" ? data.lastMessagePreview : "",
            createdAt: data.createdAt ?? null,
            lastMessageAt: data.lastMessageAt ?? null,
            visitorOnline: Boolean(data.visitorOnline),
            visitorLastSeenAt: data.visitorLastSeenAt ?? null,
            visitorLastReadAt: data.visitorLastReadAt ?? null,
          };
        });

        // Alert with tone + toast + device notification for new incoming visitor messages.
        if (initialInboxLoadRef.current) {
          initialInboxLoadRef.current = false;
          for (const c of list) {
            seenMessageTimesRef.current.set(c.id, c.lastMessageAt?.toMillis() ?? 0);
          }
        } else {
          let latestAlert: SupportConversation | null = null;
          for (const c of list) {
            const msgMs = c.lastMessageAt?.toMillis() ?? 0;
            const prevMs = seenMessageTimesRef.current.get(c.id);
            const isNewOrNewer = prevMs === undefined || (msgMs > 0 && msgMs > prevMs);
            if (isNewOrNewer) {
              seenMessageTimesRef.current.set(c.id, msgMs);
              if (c.adminUnread && (c.id !== selectedIdRef.current || document.hidden)) {
                latestAlert = c;
              }
            }
          }
          if (latestAlert) {
            const alertConv = latestAlert;
            if (soundOnRef.current) {
              playNotificationTone();
              setTonePulse(true);
              if (tonePulseTimerRef.current !== null) {
                window.clearTimeout(tonePulseTimerRef.current);
              }
              tonePulseTimerRef.current = window.setTimeout(() => setTonePulse(false), 3000);
            }
            toast.info(`New message from ${alertConv.visitorName}`, {
              description: alertConv.lastMessagePreview || "Open conversation to reply",
              action: {
                label: "Open",
                onClick: () => {
                  setSelectedId(alertConv.id);
                  setPendingFiles([]);
                },
              },
            });
            if (document.hidden && soundOnRef.current) {
              showDeviceNotification(
                `New message from ${alertConv.visitorName}`,
                alertConv.lastMessagePreview || "New customer support message",
                () => setSelectedId(alertConv.id),
              );
            }
          }
        }

        setConversations(list);
      },
      (error) => {
        toast.error("Could not load support conversations.");
        handleFirestoreError(error, OperationType.LIST, "conversations");
      },
    );
    return unsubscribe;
  }, [access]);

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId],
  );

  // Live messages for selected conversation
  useEffect(() => {
    if (access !== "owner" || !selectedId) {
      setMessages([]);
      setVisitorEmail(null);
      return;
    }

    const messagesPath = `conversations/${selectedId}/messages`;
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
        setMessages(next);
      },
      (error) => {
        toast.error("Could not load messages.");
        handleFirestoreError(error, OperationType.LIST, messagesPath);
      },
    );

    return unsubscribe;
  }, [access, selectedId]);

  const selectedConversationId = selectedConversation?.id ?? null;
  const selectedHasEmail = selectedConversation?.hasEmail ?? false;
  const selectedUnread = selectedConversation?.adminUnread ?? false;

  // Fetch private email when selecting a conversation that has one
  useEffect(() => {
    if (access !== "owner" || !selectedConversationId || !selectedHasEmail) {
      setVisitorEmail(null);
      return;
    }
    let active = true;
    fetchConversationEmail(selectedConversationId)
      .then((email) => {
        if (active) setVisitorEmail(email);
      })
      .catch(() => {
        if (active) setVisitorEmail(null);
      });
    return () => {
      active = false;
    };
  }, [access, selectedConversationId, selectedHasEmail]);

  // Mark thread read on open (only when currently unread)
  useEffect(() => {
    if (access !== "owner" || !selectedConversationId || !selectedUnread) return;
    markConversationRead(selectedConversationId).catch(() => {
      // Errors are logged by handleFirestoreError.
    });
  }, [access, selectedConversationId, selectedUnread]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, selectedId]);

  const unreadCount = useMemo(
    () => conversations.filter((c) => c.adminUnread).length,
    [conversations],
  );

  // Reflect unread message count in the browser tab title.
  useEffect(() => {
    if (access !== "owner") return;
    document.title =
      unreadCount > 0
        ? `(${unreadCount}) Team dashboard | Fine Art Shippers`
        : "Team dashboard | Fine Art Shippers";
    return () => {
      document.title = "Team dashboard | Fine Art Shippers";
    };
  }, [access, unreadCount]);

  const handleToggleSound = async () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) {
      unlockNotificationAudio();
      playNotificationTone();
      setTonePulse(true);
      if (tonePulseTimerRef.current !== null) {
        window.clearTimeout(tonePulseTimerRef.current);
      }
      tonePulseTimerRef.current = window.setTimeout(() => setTonePulse(false), 1800);
      await requestDeviceNotificationPermission();
      toast.success("Message notification tone enabled.");
    } else {
      toast.info("Message notification tone muted.");
    }
  };

  const visibleConversations = useMemo(
    () => (filter === "unread" ? conversations.filter((c) => c.adminUnread) : conversations),
    [conversations, filter],
  );

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error(error);
      toast.error("Sign-in could not be completed. Please try again.");
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setSelectedId(null);
    setPendingFiles([]);
    setConfirmDeleteId(null);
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

  const handleReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedId || !user || (!reply.trim() && pendingFiles.length === 0) || sending) return;
    setSending(true);
    try {
      await sendAdminReply(selectedId, reply, user.uid, pendingFiles);
      setReply("");
      setPendingFiles([]);
    } catch (error) {
      console.error(error);
      const msg =
        error instanceof Error && !error.message.startsWith("{")
          ? error.message
          : "Reply could not be sent. Please try again.";
      toast.error(msg);
    } finally {
      setSending(false);
    }
  };

  const handleSaveEdit = async (message: SupportMessage, nextBody: string) => {
    if (!selectedId) return;
    const trimmed = nextBody.trim();
    if (trimmed === message.body.trim()) {
      setEditingMessageId(null);
      return;
    }
    setSavingEdit(true);
    try {
      const lastMessage = messages[messages.length - 1];
      const payload: Parameters<typeof editChatMessage>[0] = {
        conversationId: selectedId,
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
      console.error(error);
      const msg =
        error instanceof Error && !error.message.startsWith("{")
          ? error.message
          : "Could not edit message. Please try again.";
      toast.error(msg);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeleting(true);
    try {
      await deleteConversation(id);
      if (selectedId === id) {
        setSelectedId(null);
        setPendingFiles([]);
        setEditingMessageId(null);
      }
      setConfirmDeleteId(null);
      toast.success("Conversation deleted.");
    } catch (error) {
      console.error(error);
      toast.error("Could not delete conversation.");
    } finally {
      setDeleting(false);
    }
  };

  if (access === "loading" || access === "verifying") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink px-4 text-ink-foreground">
        <div className="text-center">
          <Logo />
          <p className="mt-6 text-sm text-ink-muted">
            {access === "verifying" ? "Verifying dashboard access…" : "Loading dashboard…"}
          </p>
        </div>
      </div>
    );
  }

  if (access === "signed-out") {
    return (
      <div className="flex min-h-screen flex-col bg-ink text-ink-foreground">
        <div className="flex items-center justify-between px-4 py-4 sm:px-6">
          <Link to="/" aria-label="Back to Fine Art Shippers">
            <Logo />
          </Link>
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-16">
          <div className="w-full max-w-md rounded-xl border border-ink-foreground/15 bg-card p-8 text-center text-card-foreground shadow-lift">
            <span className="mx-auto inline-flex size-12 items-center justify-center rounded-md bg-primary text-brass">
              <ShieldCheck className="size-6" />
            </span>
            <h1 className="mt-5 text-2xl font-medium">Team dashboard</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Sign in with Google to open the support inbox. The first verified account that signs
              in is automatically saved as the dashboard owner.
            </p>
            <Button onClick={handleSignIn} disabled={signingIn} className="mt-6 w-full">
              {signingIn ? "Signing in…" : "Continue with Google"}
            </Button>
            <Link
              to="/"
              className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4" /> Back to the website
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (access === "denied" || access === "unverified") {
    return (
      <div className="flex min-h-screen flex-col bg-ink text-ink-foreground">
        <div className="flex items-center justify-between px-4 py-4 sm:px-6">
          <Link to="/" aria-label="Back to Fine Art Shippers">
            <Logo />
          </Link>
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-16">
          <div className="w-full max-w-md rounded-xl border border-ink-foreground/15 bg-card p-8 text-center text-card-foreground shadow-lift">
            <h1 className="text-2xl font-medium">Access restricted</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              {access === "unverified"
                ? "Please use a verified Google account to access this dashboard."
                : "This dashboard is already linked to another owner account."}
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <Button onClick={handleSignOut} variant="outline" className="w-full">
                Sign out
              </Button>
              <Link
                to="/"
                className="mt-2 inline-flex items-center justify-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="size-4" /> Back to the website
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const canSendReply = !sending && (Boolean(reply.trim()) || pendingFiles.length > 0);
  const isSelectedVisitorOnline = selectedConversation
    ? isVisitorCurrentlyOnline(selectedConversation, nowMs)
    : false;
  const selectedVisitorReadMs = (() => {
    if (!selectedConversation?.visitorLastReadAt) return 0;
    try {
      return selectedConversation.visitorLastReadAt.toMillis();
    } catch {
      return 0;
    }
  })();

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-ink-foreground/10 bg-ink px-4 text-ink-foreground sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <Link to="/" className="shrink-0" aria-label="Fine Art Shippers home">
            <Logo />
          </Link>
          <span className="hidden h-5 w-px bg-ink-foreground/15 sm:inline-block" />
          <div className="hidden items-center gap-2 text-sm sm:flex">
            <Inbox className="size-4 text-brass" />
            <span className="font-medium">Support inbox</span>
            {unreadCount > 0 && (
              <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-brass px-1.5 py-0.5 text-xs font-semibold text-brass-foreground">
                {unreadCount}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden max-w-[16rem] truncate text-xs text-ink-muted lg:inline">
            {user?.email}
          </span>
          <button
            type="button"
            onClick={() => void handleToggleSound()}
            aria-label={soundOn ? "Mute notification tone" : "Enable notification tone"}
            title={
              soundOn
                ? "Notification tone on — click to mute"
                : "Notification tone muted — click to enable"
            }
            className={cn(
              "relative inline-flex size-9 items-center justify-center rounded-md border border-ink-foreground/15 transition-colors",
              soundOn
                ? "text-brass hover:border-brass"
                : "text-ink-muted hover:border-ink-foreground/30 hover:text-ink-foreground",
              tonePulse && "border-brass ring-2 ring-brass/40",
            )}
          >
            {soundOn ? (
              <Bell className={cn("size-4", tonePulse && "animate-bounce")} />
            ) : (
              <BellOff className="size-4" />
            )}
            {soundOn && (
              <span
                className={cn(
                  "absolute right-1.5 top-1.5 size-1.5 rounded-full bg-brass",
                  tonePulse && "animate-ping",
                )}
                aria-hidden="true"
              />
            )}
          </button>
          <ThemeToggle />
          <Button
            variant="ghost"
            size="sm"
            onClick={handleSignOut}
            className="text-ink-muted hover:bg-ink-foreground/10 hover:text-ink-foreground"
          >
            <LogOut className="size-4" />
            <span className="hidden sm:inline">Sign out</span>
          </Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 md:grid-cols-[20rem_1fr] lg:grid-cols-[22rem_1fr]">
        {/* Conversation List */}
        <aside
          className={cn(
            "flex min-h-0 flex-col border-r bg-card",
            selectedId ? "hidden md:flex" : "flex",
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <h1 className="font-sans text-sm font-semibold">Conversations</h1>
            <div className="flex items-center gap-1 rounded-md bg-muted p-0.5">
              <button
                type="button"
                onClick={() => setFilter("all")}
                className={cn(
                  "rounded px-2.5 py-1 text-xs font-medium transition-colors",
                  filter === "all"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                All ({conversations.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter("unread")}
                className={cn(
                  "rounded px-2.5 py-1 text-xs font-medium transition-colors",
                  filter === "unread"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Unread ({unreadCount})
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {visibleConversations.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-center">
                <MessageCircle className="size-8 text-muted-foreground/50" />
                <p className="mt-3 text-sm font-medium">
                  {filter === "unread" ? "No unread messages" : "No conversations yet"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Messages sent from the website chatbox appear here live.
                </p>
              </div>
            ) : (
              <ul className="divide-y">
                {visibleConversations.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(c.id);
                        setPendingFiles([]);
                        setConfirmDeleteId(null);
                        setEditingMessageId(null);
                      }}
                      className={cn(
                        "flex w-full flex-col gap-1 px-4 py-3.5 text-left transition-colors hover:bg-muted/60",
                        selectedId === c.id && "bg-muted",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2">
                          {c.adminUnread && (
                            <span
                              className="size-2 shrink-0 rounded-full bg-brass"
                              aria-label="Unread"
                            />
                          )}
                          <span
                            className={cn(
                              "truncate text-sm",
                              c.adminUnread ? "font-semibold" : "font-medium",
                            )}
                          >
                            {c.visitorName}
                          </span>
                        </span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {formatTimestamp(c.lastMessageAt)}
                        </span>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {c.lastMessagePreview || "No messages yet"}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* Active Conversation Panel */}
        <section
          className={cn(
            "flex min-h-0 flex-col bg-background",
            selectedId ? "flex" : "hidden md:flex",
          )}
        >
          {selectedConversation ? (
            <>
              <div className="flex items-center justify-between gap-3 border-b bg-card px-4 py-3 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    aria-label="Back to conversations"
                    onClick={() => {
                      setSelectedId(null);
                      setPendingFiles([]);
                    }}
                    className="inline-flex size-8 items-center justify-center rounded-md border md:hidden"
                  >
                    <ArrowLeft className="size-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate font-sans text-base font-semibold">
                        {selectedConversation.visitorName}
                      </h2>
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted-foreground">
                        <span
                          className={cn(
                            "size-2 rounded-full",
                            isSelectedVisitorOnline ? "bg-emerald-500" : "bg-muted-foreground/50",
                          )}
                          aria-hidden="true"
                        />
                        {isSelectedVisitorOnline ? "Online" : "Offline"}
                      </span>
                    </div>
                    {visitorEmail ? (
                      <a
                        href={`mailto:${visitorEmail}`}
                        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                      >
                        <Mail className="size-3.5 text-brass" />
                        <span className="truncate">{visitorEmail}</span>
                      </a>
                    ) : (
                      <p className="text-xs text-muted-foreground">No email provided</p>
                    )}
                  </div>
                </div>

                {confirmDeleteId === selectedConversation.id ? (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={deleting}
                      onClick={() => void handleDelete(selectedConversation.id)}
                    >
                      {deleting ? "Deleting…" : "Confirm"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={deleting}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Delete conversation"
                    title="Delete conversation"
                    onClick={() => setConfirmDeleteId(selectedConversation.id)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-5 sm:px-6">
                {messages.map((m) => {
                  const isOwn = m.sender === "admin";
                  const isEditing = editingMessageId === m.id;
                  let msgMs: number | null = null;
                  if (isOwn && m.createdAt) {
                    try {
                      msgMs = m.createdAt.toMillis();
                    } catch {
                      msgMs = null;
                    }
                  }
                  const isViewed = isOwn && msgMs !== null && selectedVisitorReadMs >= msgMs;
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
                          "max-w-[82%] space-y-2 whitespace-pre-wrap break-words rounded-lg px-3.5 py-2.5 text-sm leading-relaxed",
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
                          {isOwn ? "You" : selectedConversation.visitorName}
                          {m.createdAt ? ` · ${formatExactTime(m.createdAt)}` : ""}
                          {m.editedAt ? " · edited" : ""}
                        </span>
                        {isOwn &&
                          (isViewed ? (
                            <span className="inline-flex items-center" title="Viewed">
                              <CheckCheck
                                className="size-3.5 text-emerald-500"
                                aria-label="Viewed"
                              />
                            </span>
                          ) : isSelectedVisitorOnline ? (
                            <span className="inline-flex items-center" title="Online, not viewed">
                              <CheckCheck
                                className="size-3.5 text-muted-foreground"
                                aria-label="Online, not viewed"
                              />
                            </span>
                          ) : (
                            <span className="inline-flex items-center" title="Offline">
                              <Check
                                className="size-3.5 text-muted-foreground"
                                aria-label="Offline"
                              />
                            </span>
                          ))}
                        {!isEditing && <CopyMessageButton message={m} />}
                        {isOwn && !isEditing && (
                          <EditMessageButton onEdit={() => setEditingMessageId(m.id)} />
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>

              <PendingAttachmentsBar
                files={pendingFiles}
                disabled={sending}
                onRemove={removePendingFile}
              />

              <form onSubmit={handleReply} className="flex items-end gap-2 border-t bg-card p-4">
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
                  className="h-12 w-12 shrink-0"
                >
                  <Paperclip className="size-4" />
                </Button>
                <VoiceNoteButton
                  disabled={sending || pendingFiles.length >= MAX_ATTACHMENTS_PER_MESSAGE}
                  onRecorded={handleVoiceNoteRecorded}
                  className="h-12 min-w-12"
                />
                <Textarea
                  aria-label="Reply to visitor"
                  placeholder="Write a reply…"
                  rows={2}
                  value={reply}
                  maxLength={MAX_MESSAGE_LENGTH}
                  className="min-h-12 resize-none"
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      void handleReply(e);
                    }
                  }}
                />
                <Button type="submit" disabled={!canSendReply} className="h-12 px-5">
                  <Send className="size-4" />
                  <span className="hidden sm:inline">Send</span>
                </Button>
              </form>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <span className="inline-flex size-12 items-center justify-center rounded-md bg-secondary text-brass">
                <MessageCircle className="size-6" />
              </span>
              <h2 className="mt-4 text-xl font-medium">Select a conversation</h2>
              <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
                Choose a thread on the left to read messages, preview attached files, and send
                replies back in real time.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

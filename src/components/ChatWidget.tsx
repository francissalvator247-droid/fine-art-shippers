import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, Send, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { OPEN_CHAT_EVENT } from "@/lib/site";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "fas_chat_id";

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    setConversationId(window.localStorage.getItem(STORAGE_KEY));
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_CHAT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, onOpen);
  }, []);

  const messages = useQuery({
    queryKey: ["chat", conversationId],
    enabled: open && conversationId !== null,
    refetchInterval: 4000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("chat_fetch", {
        _conversation_id: conversationId ?? "",
      });
      if (error) throw error;
      return data;
    },
  });

  const count = messages.data?.length ?? 0;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [count, open]);

  const send = useMutation({
    mutationFn: async (body: string) => {
      if (conversationId) {
        const { error } = await supabase.rpc("chat_send", {
          _conversation_id: conversationId,
          _body: body,
        });
        if (error) throw error;
        return conversationId;
      }
      const { data, error } = await supabase.rpc("chat_start", {
        _name: name,
        _email: email,
        _body: body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (id) => {
      window.localStorage.setItem(STORAGE_KEY, id);
      setConversationId(id);
      setText("");
      void queryClient.invalidateQueries({ queryKey: ["chat", id] });
    },
    onError: () => toast.error("Your message could not be sent. Please try again."),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || send.isPending) return;
    if (!conversationId && !name.trim()) return;
    send.mutate(body);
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
              <p className="truncate text-xs text-ink-muted">We usually reply within a few minutes</p>
            </div>
            <button type="button" aria-label="Close chat" onClick={() => setOpen(false)}>
              <X className="size-5" />
            </button>
          </header>

          {conversationId ? (
            <div className="flex-1 space-y-2 overflow-y-auto bg-muted/40 p-4" aria-live="polite">
              {(messages.data ?? []).map((m) => (
                <div
                  key={m.id}
                  className={cn(
                    "max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm",
                    m.sender === "visitor"
                      ? "ml-auto bg-primary text-primary-foreground"
                      : "border bg-card",
                  )}
                >
                  {m.body}
                </div>
              ))}
              <div ref={endRef} />
            </div>
          ) : (
            <div className="space-y-3 p-4">
              <p className="text-sm text-muted-foreground">
                Tell us who you are and how we can help. A member of our team will reply right here.
              </p>
              <Input
                aria-label="Your name"
                placeholder="Your name"
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
              />
              <Input
                aria-label="Your email (optional)"
                type="email"
                placeholder="Your email (optional)"
                value={email}
                maxLength={200}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          )}

          <form onSubmit={onSubmit} className="flex items-end gap-2 border-t p-3">
            <Textarea
              aria-label="Message"
              placeholder="Type your message"
              rows={conversationId ? 1 : 3}
              value={text}
              maxLength={2000}
              className="min-h-10 resize-none"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) onSubmit(e);
              }}
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Send message"
              disabled={send.isPending || !text.trim() || (!conversationId && !name.trim())}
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

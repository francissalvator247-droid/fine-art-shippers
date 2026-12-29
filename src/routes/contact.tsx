import { createFileRoute } from "@tanstack/react-router";
import { Mail, MapPin, MessageCircle } from "lucide-react";
import { PageHeader } from "@/components/SiteChrome";
import { openChat, seo, SUPPORT_EMAIL } from "@/lib/site";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: seo(
      "Contact",
      "Contact Fine Art Shippers by live chat or email for quotes and shipment support.",
    ),
  }),
  component: Contact,
});

function Contact() {
  return (
    <>
      <PageHeader
        eyebrow="Contact"
        title="Let's plan your shipment."
        lead="Ask for a quote, check on a delivery or get advice on the best route. Our support team is ready to help."
      />
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-20 sm:px-6 md:grid-cols-3">
        <div className="rounded-lg border bg-card p-7">
          <MessageCircle className="size-7 text-brass" />
          <h2 className="mt-4 text-xl font-medium">Live chat</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            The quickest way to reach us. Send a message and our team replies in the chat.
          </p>
          <button
            type="button"
            onClick={openChat}
            className="mt-5 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Start a chat
          </button>
        </div>
        <div className="rounded-lg border bg-card p-7">
          <Mail className="size-7 text-brass" />
          <h2 className="mt-4 text-xl font-medium">Email</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Send us the details of your shipment and we will get back to you.
          </p>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="mt-5 inline-block break-all text-sm font-semibold text-primary underline underline-offset-4"
          >
            {SUPPORT_EMAIL}
          </a>
        </div>
        <div className="rounded-lg border bg-card p-7">
          <MapPin className="size-7 text-brass" />
          <h2 className="mt-4 text-xl font-medium">Head office</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            New York, United States, with branches across the continent.
          </p>
        </div>
      </div>
    </>
  );
}

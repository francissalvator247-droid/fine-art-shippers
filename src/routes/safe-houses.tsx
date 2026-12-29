import { createFileRoute } from "@tanstack/react-router";
import { Cctv, ClipboardCheck, KeyRound, Thermometer } from "lucide-react";
import safehouseImg from "@/assets/safehouse.jpg";
import { PageHeader } from "@/components/SiteChrome";
import { openChat, seo } from "@/lib/site";

export const Route = createFileRoute("/safe-houses")({
  head: () => ({
    meta: seo(
      "Safe Houses",
      "Secure, monitored storage for personal and business goods between journeys, at Fine Art Shippers safe houses.",
    ),
  }),
  component: SafeHouses,
});

const FEATURES = [
  { icon: Cctv, title: "Monitored around the clock", text: "Facilities are under continuous surveillance, day and night." },
  { icon: KeyRound, title: "Controlled access", text: "Only authorised staff enter storage areas, and every visit is recorded." },
  { icon: Thermometer, title: "Stable conditions", text: "Temperature and humidity are kept steady for sensitive goods." },
  { icon: ClipboardCheck, title: "Logged in and out", text: "Every item is recorded on arrival and again on release." },
];

function SafeHouses() {
  return (
    <>
      <PageHeader
        eyebrow="Safe houses"
        title="A secure place for your goods to pause."
        lead="When a shipment cannot go straight to its destination, our safe houses hold it securely until you are ready."
      />
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="grid items-center gap-10 md:grid-cols-2">
          <img
            src={safehouseImg}
            alt="Crates on racking inside a secure storage facility"
            className="aspect-[4/3] w-full rounded-lg object-cover shadow-lift"
          />
          <div>
            <h2 className="text-3xl font-medium">Storage built around security.</h2>
            <p className="mt-4 leading-relaxed text-muted-foreground">
              Private clients use our safe houses during relocations and renovations. Businesses
              use them to keep stock and consignments close to their destination, ready for
              release at short notice.
            </p>
            <p className="mt-4 leading-relaxed text-muted-foreground">
              Short stays and long stays are both welcome, for a single item or a full shipment.
            </p>
          </div>
        </div>
        <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-lg border bg-card p-6">
              <f.icon className="size-7 text-brass" />
              <h3 className="mt-4 text-lg font-medium">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-16 rounded-lg bg-secondary px-6 py-10 text-center">
          <h2 className="text-2xl font-medium">Need storage for your shipment?</h2>
          <button
            type="button"
            onClick={openChat}
            className="mt-5 rounded-md bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Ask about availability
          </button>
        </div>
      </div>
    </>
  );
}

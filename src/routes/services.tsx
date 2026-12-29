import { createFileRoute } from "@tanstack/react-router";
import { Check, Plane, Ship, Truck } from "lucide-react";
import airImg from "@/assets/air.jpg";
import roadImg from "@/assets/road.jpg";
import seaImg from "@/assets/sea.jpg";
import { PageHeader } from "@/components/SiteChrome";
import { openChat, seo } from "@/lib/site";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/services")({
  head: () => ({
    meta: seo(
      "Services",
      "Air freight, sea freight and road transport for personal and business goods, planned and handled by one team.",
    ),
  }),
  component: Services,
});

const SERVICES = [
  {
    icon: Plane,
    title: "Air freight",
    img: airImg,
    alt: "Crates being loaded into a cargo aircraft",
    text: "When time matters most. Air freight keeps transit short and handling points few, which makes it the right choice for urgent, fragile and high-value shipments.",
    points: ["Fastest transit times", "Ideal for delicate and high-value items", "Airport-to-door or door-to-door"],
  },
  {
    icon: Ship,
    title: "Sea freight",
    img: seaImg,
    alt: "A container ship at sea",
    text: "The economical way to move large volumes. We arrange full and shared containers for household relocations, furniture and commercial cargo.",
    points: ["Full and shared container loads", "Best value for large shipments", "Port-to-door or door-to-door"],
  },
  {
    icon: Truck,
    title: "Road transport",
    img: roadImg,
    alt: "A delivery truck on an open highway",
    text: "Dedicated vehicles carry your goods between cities and across borders, and connect every air and sea shipment to its final address.",
    points: ["Door-to-door across the continent", "Dedicated or shared vehicles", "First and last leg of every journey"],
  },
];

function Services() {
  return (
    <>
      <PageHeader
        eyebrow="Services"
        title="Air, sea and road, for personal and business goods."
        lead="Whatever you are sending and wherever it is going, we choose the route that fits your deadline, your budget and the care your goods need."
      />
      <div className="mx-auto max-w-6xl space-y-20 px-4 py-20 sm:px-6">
        {SERVICES.map((s, i) => (
          <section key={s.title} className="grid items-center gap-10 md:grid-cols-2">
            <img
              src={s.img}
              alt={s.alt}
              loading={i === 0 ? "eager" : "lazy"}
              className={cn(
                "aspect-[4/3] w-full rounded-lg object-cover shadow-lift",
                i % 2 === 1 && "md:order-2",
              )}
            />
            <div>
              <span className="inline-flex size-12 items-center justify-center rounded-md bg-primary text-brass">
                <s.icon className="size-6" />
              </span>
              <h2 className="mt-5 text-3xl font-medium">{s.title}</h2>
              <p className="mt-4 leading-relaxed text-muted-foreground">{s.text}</p>
              <ul className="mt-5 space-y-2.5">
                {s.points.map((p) => (
                  <li key={p} className="flex items-start gap-2.5 text-sm">
                    <Check className="mt-0.5 size-4 shrink-0 text-brass" /> {p}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ))}
        <section className="rounded-lg bg-ink px-6 py-12 text-center text-ink-foreground md:px-12">
          <h2 className="text-3xl font-medium">Not sure which service you need?</h2>
          <p className="mx-auto mt-3 max-w-xl text-ink-muted">
            Tell our support team what you are sending and we will recommend the best route.
          </p>
          <button
            type="button"
            onClick={openChat}
            className="mt-6 rounded-md bg-brass px-6 py-3 text-sm font-semibold text-brass-foreground hover:bg-brass/90"
          >
            Chat with support
          </button>
        </section>
      </div>
    </>
  );
}

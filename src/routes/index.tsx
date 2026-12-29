import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Plane, ShieldCheck, Ship, Truck } from "lucide-react";
import heroImg from "@/assets/hero.jpg";
import safehouseImg from "@/assets/safehouse.jpg";
import { BRANCHES, openChat, seo } from "@/lib/site";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: seo(
      "Air, sea and road cargo",
      "Fine Art Shippers moves personal and business goods by air, sea and road, with secure safe-house storage. Head office in New York, branches across the continent.",
    ),
  }),
  component: Index,
});

const MODES = [
  {
    icon: Plane,
    title: "Air freight",
    text: "The fastest route for urgent, delicate and high-value consignments.",
  },
  {
    icon: Ship,
    title: "Sea freight",
    text: "Economical container shipping for large volumes and full relocations.",
  },
  {
    icon: Truck,
    title: "Road transport",
    text: "Door-to-door delivery across the continent in dedicated vehicles.",
  },
];

const STEPS = [
  { n: "01", title: "Tell us what is moving", text: "Share the items, the origin and the destination with our support team." },
  { n: "02", title: "We plan the route", text: "We combine air, sea and road to match your deadline and budget." },
  { n: "03", title: "Packed and collected", text: "Goods are packed with care and collected from your door." },
  { n: "04", title: "Delivered or stored", text: "We deliver to the destination or hold your goods in a safe house." },
];

function Index() {
  return (
    <>
      <section className="relative isolate overflow-hidden bg-ink text-ink-foreground">
        <img
          src={heroImg}
          alt="A container ship, cargo aircraft and truck at a freight port at dusk"
          fetchPriority="high"
          className="absolute inset-0 -z-10 size-full object-cover"
        />
        <div className="absolute inset-0 -z-10 bg-linear-to-r from-ink via-ink/85 to-ink/30" />
        <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6 md:py-36">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brass">
            Air · Sea · Road · Safe houses
          </p>
          <h1 className="mt-5 max-w-3xl text-5xl font-medium leading-[1.05] md:text-7xl">
            Your goods, carried with care across the continent.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-muted md:text-lg">
            Fine Art Shippers moves personal belongings and business cargo by air, sea and road,
            from our head office in New York and branches across the continent.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={openChat}
              className="inline-flex items-center gap-2 rounded-md bg-brass px-6 py-3 text-sm font-semibold text-brass-foreground transition-colors hover:bg-brass/90"
            >
              Talk to support <ArrowRight className="size-4" />
            </button>
            <Link
              to="/services"
              className="inline-flex items-center rounded-md border border-ink-foreground/30 px-6 py-3 text-sm font-semibold transition-colors hover:border-brass hover:text-brass"
            >
              Our services
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brass">What we do</p>
          <h2 className="mt-3 text-3xl font-medium md:text-4xl">
            Three ways to move, one team responsible.
          </h2>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {MODES.map((m) => (
            <Link
              key={m.title}
              to="/services"
              className="group rounded-lg border bg-card p-7 shadow-lift transition-colors hover:border-brass"
            >
              <span className="inline-flex size-12 items-center justify-center rounded-md bg-primary text-brass">
                <m.icon className="size-6" />
              </span>
              <h3 className="mt-5 text-xl font-medium">{m.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{m.text}</p>
              <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
                Learn more{" "}
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </div>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div className="rounded-lg bg-secondary p-7">
            <h3 className="text-xl font-medium">Personal goods</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Household moves, furniture, heirlooms, collections and single precious items.
            </p>
          </div>
          <div className="rounded-lg bg-secondary p-7">
            <h3 className="text-xl font-medium">Business goods</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Commercial cargo, stock, equipment and consignments for galleries, retailers and
              manufacturers.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-secondary">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-20 sm:px-6 md:grid-cols-2">
          <img
            src={safehouseImg}
            alt="Crates on racking inside a secure storage facility"
            loading="lazy"
            className="aspect-[4/3] w-full rounded-lg object-cover shadow-lift"
          />
          <div>
            <span className="inline-flex size-12 items-center justify-center rounded-md bg-primary text-brass">
              <ShieldCheck className="size-6" />
            </span>
            <h2 className="mt-5 text-3xl font-medium md:text-4xl">
              Safe houses for goods that need to wait.
            </h2>
            <p className="mt-4 leading-relaxed text-muted-foreground">
              Between collection and delivery, your goods can rest in one of our secure,
              monitored storage facilities for as long as you need.
            </p>
            <Link
              to="/safe-houses"
              className="mt-6 inline-flex items-center gap-2 rounded-md bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              About our safe houses <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brass">How it works</p>
        <h2 className="mt-3 text-3xl font-medium md:text-4xl">From first message to final delivery.</h2>
        <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s) => (
            <li key={s.n} className="border-t-2 border-brass pt-5">
              <span className="font-display text-3xl text-brass">{s.n}</span>
              <h3 className="mt-3 text-lg font-medium">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-ink text-ink-foreground">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <div className="grid gap-10 md:grid-cols-[1fr_1.2fr] md:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brass">
                Where we are
              </p>
              <h2 className="mt-3 text-3xl font-medium md:text-4xl">
                Headquartered in New York, present across the continent.
              </h2>
              <Link
                to="/locations"
                className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-brass"
              >
                See all locations <ArrowRight className="size-4" />
              </Link>
            </div>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
              {BRANCHES.map((b) => (
                <li key={b.city} className="border-b border-ink-foreground/15 pb-3">
                  <span className="block font-display text-lg">{b.city}</span>
                  <span className="text-xs text-ink-muted">{b.hq ? "Head office" : b.region}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}

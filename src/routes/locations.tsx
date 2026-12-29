import { createFileRoute } from "@tanstack/react-router";
import { Building2, MapPin } from "lucide-react";
import { PageHeader } from "@/components/SiteChrome";
import { BRANCHES, seo } from "@/lib/site";

export const Route = createFileRoute("/locations")({
  head: () => ({
    meta: seo(
      "Locations",
      "Fine Art Shippers is headquartered in New York with branches across the continent.",
    ),
  }),
  component: Locations,
});

function Locations() {
  const branches = BRANCHES.filter((b) => !b.hq);
  return (
    <>
      <PageHeader
        eyebrow="Locations"
        title="New York head office, branches across the continent."
        lead="Wherever your goods start or finish their journey, one of our teams is close by."
      />
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="rounded-lg bg-ink p-8 text-ink-foreground md:p-10">
          <Building2 className="size-8 text-brass" />
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.2em] text-brass">
            Head office
          </p>
          <h2 className="mt-2 text-4xl font-medium">New York</h2>
          <p className="mt-2 text-ink-muted">United States</p>
        </div>
        <h2 className="mt-14 text-2xl font-medium">Branches</h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {branches.map((b) => (
            <li key={b.city} className="flex items-start gap-3 rounded-lg border bg-card p-5">
              <MapPin className="mt-1 size-5 shrink-0 text-brass" />
              <div>
                <h3 className="text-lg font-medium">{b.city}</h3>
                <p className="text-sm text-muted-foreground">{b.region}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

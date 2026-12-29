import { Link } from "@tanstack/react-router";
import { LayoutDashboard, Mail, MapPin, Menu, X } from "lucide-react";
import { useState } from "react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NAV, SUPPORT_EMAIL } from "@/lib/site";

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-ink-foreground/10 bg-ink text-ink-foreground">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/" onClick={() => setOpen(false)} aria-label="Fine Art Shippers home">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-7 md:flex">
          {NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="text-sm font-medium text-ink-muted transition-colors hover:text-ink-foreground"
              activeProps={{ className: "text-brass" }}
            >
              {item.label}
            </Link>
          ))}
          <ThemeToggle />
          <Link
            to="/contact"
            className="rounded-md bg-brass px-4 py-2 text-sm font-semibold text-brass-foreground transition-colors hover:bg-brass/90"
          >
            Get a quote
          </Link>
        </nav>
        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            type="button"
            className="inline-flex size-10 items-center justify-center rounded-md"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="border-t border-ink-foreground/10 px-4 pb-4 md:hidden">
          {NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setOpen(false)}
              className="block border-b border-ink-foreground/10 py-3 text-base font-medium text-ink-muted"
              activeProps={{ className: "text-brass" }}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="bg-ink text-ink-foreground">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink-muted">
            Air, sea and road shipping for personal and business goods, with secure safe-house
            storage along the way.
          </p>
        </div>
        <div>
          <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.18em] text-brass">
            Explore
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            {NAV.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="text-ink-muted hover:text-ink-foreground">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.18em] text-brass">
            Reach us
          </h2>
          <ul className="mt-4 space-y-3 text-sm text-ink-muted">
            <li className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 size-4 shrink-0 text-brass" />
              Head office: New York, USA
            </li>
            <li className="flex items-start gap-2.5">
              <Mail className="mt-0.5 size-4 shrink-0 text-brass" />
              <a href={`mailto:${SUPPORT_EMAIL}`} className="break-all hover:text-ink-foreground">
                {SUPPORT_EMAIL}
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-ink-foreground/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-5 text-xs text-ink-muted sm:px-6">
          <span>© {new Date().getFullYear()} Fine Art Shippers. All rights reserved.</span>
          <Link
            to="/admin"
            aria-label="Team dashboard"
            title="Team dashboard"
            className="inline-flex size-8 items-center justify-center rounded-md border border-ink-foreground/15 text-ink-muted transition-colors hover:border-brass hover:text-brass"
          >
            <LayoutDashboard className="size-4" />
          </Link>
        </div>
      </div>
    </footer>
  );
}

export function PageHeader({ eyebrow, title, lead }: { eyebrow: string; title: string; lead: string }) {
  return (
    <section className="bg-ink text-ink-foreground">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brass">{eyebrow}</p>
        <h1 className="mt-4 max-w-3xl text-4xl font-medium leading-tight md:text-6xl">{title}</h1>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-muted md:text-lg">{lead}</p>
      </div>
    </section>
  );
}

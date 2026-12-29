import { cn } from "@/lib/utils";

/** The Fine Art Shippers mark, drawn in the current text colour. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 320.16 226" className={cn("h-8 w-auto", className)} aria-hidden="true">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="m115.47,181.51c2,1.92-48.31-37-48.31-37l-22.58.04,70.83,56.33L276.69,62.02h3.61L116.41,220.89S23.84,144.98,19.91,144.73c-.63-.04-8.44,0-8.67,0-4.16.11-3.25,2.12-3.33,3-8.5-3.83-12.71-15.84.75-17.71,2.31-.06,10.12-.25,10.12-.25l13.29-8.54h29.33l53.75,40.67,42.58-35h-47.33l-19.5-13.75L309.73,9.9s5.73,0,5.72,0"
      />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className="h-8 text-brass" />
      <span className="font-display text-base font-semibold uppercase leading-none tracking-[0.16em]">
        Fine Art <span className="text-brass">Shippers</span>
      </span>
    </span>
  );
}

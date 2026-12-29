import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/Logo";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [{ title: "Team dashboard | Fine Art Shippers" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminPlaceholder,
});

// Placeholder: the sign-in screen, chat inbox and blog editor are not built yet.
function AdminPlaceholder() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-4 text-ink-foreground">
      <div className="w-full max-w-sm text-center">
        <Logo />
        <h1 className="mt-8 text-2xl font-medium">Team dashboard</h1>
        <p className="mt-3 text-sm text-ink-muted">This area is still being set up.</p>
        <Link to="/" className="mt-6 inline-block text-sm font-semibold text-brass">
          Back to the website
        </Link>
      </div>
    </div>
  );
}

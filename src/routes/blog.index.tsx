import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/SiteChrome";
import { formatDate, postsQuery } from "@/lib/blog-queries";
import { seo } from "@/lib/site";

export const Route = createFileRoute("/blog/")({
  head: () => ({
    meta: seo("Blog", "Shipping guides, packing advice and news from the Fine Art Shippers team."),
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(postsQuery),
  component: Blog,
  errorComponent: ({ error }: ErrorComponentProps) => (
    <p className="mx-auto max-w-6xl px-4 py-20 text-muted-foreground">
      {error instanceof Error ? error.message : "Could not load articles"}
    </p>
  ),
  notFoundComponent: () => <p className="mx-auto max-w-6xl px-4 py-20">No articles found.</p>,
});

function Blog() {
  const { data: posts } = useSuspenseQuery(postsQuery);
  return (
    <>
      <PageHeader
        eyebrow="Blog"
        title="Notes from the road, the sea and the sky."
        lead="Guides and advice from our team on moving goods safely."
      />
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        {posts.length === 0 ? (
          <p className="text-muted-foreground">No articles yet. Check back soon.</p>
        ) : (
          <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {posts.map((p) => (
              <li key={p.id}>
                <Link
                  to="/blog/$slug"
                  params={{ slug: p.slug }}
                  className="group flex h-full flex-col rounded-lg border bg-card p-7 transition-colors hover:border-brass"
                >
                  <span className="text-xs font-semibold uppercase tracking-[0.18em] text-brass">
                    {p.category}
                  </span>
                  <h2 className="mt-3 text-2xl font-medium leading-snug">{p.title}</h2>
                  <p className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">
                    {p.excerpt}
                  </p>
                  <span className="mt-6 flex items-center justify-between text-xs text-muted-foreground">
                    {formatDate(p.published_at)}
                    <ArrowRight className="size-4 text-primary transition-transform group-hover:translate-x-1" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { formatDate, postQuery } from "@/lib/blog-queries";
import { seo } from "@/lib/site";

export const Route = createFileRoute("/blog/$slug")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(postQuery(params.slug)),
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [
          ...seo(loaderData.title, loaderData.excerpt).filter(
            (m) => m.property !== "og:type",
          ),
          { property: "og:type", content: "article" },
        ]
      : [{ title: "Article | Fine Art Shippers" }, { name: "robots", content: "noindex" }],
  }),
  component: Post,
  errorComponent: ({ error }: ErrorComponentProps) => (
    <p className="mx-auto max-w-3xl px-4 py-20 text-muted-foreground">
      {error instanceof Error ? error.message : "Could not load article"}
    </p>
  ),
  notFoundComponent: () => (
    <div className="mx-auto max-w-3xl px-4 py-24 text-center">
      <h1 className="text-3xl font-medium">Article not found</h1>
      <Link to="/blog" className="mt-4 inline-block text-sm font-semibold text-primary underline">
        Back to the blog
      </Link>
    </div>
  ),
});

function Post() {
  const { slug } = Route.useParams();
  const { data: post } = useSuspenseQuery(postQuery(slug));
  return (
    <article>
      <header className="bg-ink text-ink-foreground">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 md:py-20">
          <Link to="/blog" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brass">
            <ArrowLeft className="size-4" /> All articles
          </Link>
          <p className="mt-8 text-xs font-semibold uppercase tracking-[0.2em] text-brass">
            {post.category} · {formatDate(post.published_at)}
          </p>
          <h1 className="mt-4 text-4xl font-medium leading-tight md:text-5xl">{post.title}</h1>
        </div>
      </header>
      <div className="mx-auto max-w-3xl space-y-5 px-4 py-14 text-lg leading-relaxed sm:px-6">
        {post.content.split(/\n\s*\n/).map((para, i) => (
          <p key={i} className="whitespace-pre-line">
            {para}
          </p>
        ))}
      </div>
    </article>
  );
}

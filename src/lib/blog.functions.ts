import { createServerFn } from "@tanstack/react-start";
import { isServerSupabaseConfigured, SEEDED_BLOG_POSTS } from "./mock-data";
import { createPublicClient } from "./supabase-public.server";

let warnedMissingSupabase = false;
function warnMissingSupabase() {
  if (!warnedMissingSupabase) {
    warnedMissingSupabase = true;
    console.warn("[AI Studio] Supabase not configured — serving seeded blog posts");
  }
}

export const listPosts = createServerFn({ method: "GET" }).handler(async () => {
  if (!isServerSupabaseConfigured()) {
    warnMissingSupabase();
    return SEEDED_BLOG_POSTS.map(({ id, slug, title, excerpt, category, published_at }) => ({
      id,
      slug,
      title,
      excerpt,
      category,
      published_at,
    }));
  }
  const { data, error } = await createPublicClient()
    .from("blog_posts")
    .select("id, slug, title, excerpt, category, published_at")
    .eq("published", true)
    .order("published_at", { ascending: false })
    .limit(100);
  if (error) throw new Error("Could not load articles");
  return data;
});

export const getPost = createServerFn({ method: "GET" })
  .inputValidator((d: { slug: string }) => ({ slug: String(d.slug).slice(0, 200) }))
  .handler(async ({ data }) => {
    if (!isServerSupabaseConfigured()) {
      warnMissingSupabase();
      const post = SEEDED_BLOG_POSTS.find((p) => p.slug === data.slug);
      if (!post) return null;
      const { id, slug, title, excerpt, category, content, published_at } = post;
      return { id, slug, title, excerpt, category, content, published_at };
    }
    const { data: post, error } = await createPublicClient()
      .from("blog_posts")
      .select("id, slug, title, excerpt, category, content, published_at")
      .eq("published", true)
      .eq("slug", data.slug)
      .maybeSingle();
    if (error) throw new Error("Could not load article");
    return post;
  });

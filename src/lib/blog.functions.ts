import { createServerFn } from "@tanstack/react-start";
import { createPublicClient } from "./supabase-public.server";

export const listPosts = createServerFn({ method: "GET" }).handler(async () => {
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
    const { data: post, error } = await createPublicClient()
      .from("blog_posts")
      .select("id, slug, title, excerpt, category, content, published_at")
      .eq("published", true)
      .eq("slug", data.slug)
      .maybeSingle();
    if (error) throw new Error("Could not load article");
    return post;
  });

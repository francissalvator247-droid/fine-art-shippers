import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";
import { getPost, listPosts } from "./blog.functions";

export const postsQuery = queryOptions({
  queryKey: ["blog-posts"],
  queryFn: () => listPosts(),
});

export const postQuery = (slug: string) =>
  queryOptions({
    queryKey: ["blog-post", slug],
    queryFn: async () => {
      const post = await getPost({ data: { slug } });
      if (!post) throw notFound();
      return post;
    },
  });

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

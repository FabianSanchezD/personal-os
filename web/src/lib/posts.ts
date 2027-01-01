import { useEffect, useState } from "react";
import { api } from "./api";
import { ymd } from "./dates";
import { tx } from "./i18n";
import type { Content, Item } from "./os";

export interface Post {
  id: string;
  platform: string;
  title: string;
  url: string;
  publishedAt: string;
}

interface Posts {
  connected: boolean;
  failed: boolean;
  items: Post[];
}

/** Kept between visits to the section, so the posts don't blink. */
let last: Posts = { connected: false, failed: false, items: [] };

/** The posts the server gets from the social accounts. Empty when none is connected. */
export function usePosts(): Posts {
  const [posts, setPosts] = useState(last);
  useEffect(() => {
    let on = true;
    api<Posts>("/api/posts").then(
      (p) => {
        last = p;
        if (on) setPosts(p);
      },
      () => {}, // offline: the ones written by hand are still there
    );
    return () => {
      on = false;
    };
  }, []);
  return posts;
}

/** Instagram gives the same post as /p/x, /reel/x or /user/reel/x, with or without "www" and parameters. */
export function postKey(url: string) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "instagram.com") return `${host}/${u.pathname.split("/").filter(Boolean).pop() ?? ""}`;
    return host + u.pathname.replace(/\/+$/, "") + (host === "youtube.com" ? (u.searchParams.get("v") ?? "") : "");
  } catch {
    return url;
  }
}

/** The day a known post was published. */
export function dayOf(posts: Post[], url: string | undefined) {
  const post = url && posts.find((p) => postKey(p.url) === postKey(url));
  return post ? ymd(new Date(post.publishedAt)) : undefined;
}

/** The posts that no published piece links to yet, as if they were pieces. They aren't saved. */
export function unlinked(posts: Post[], pieces: Content[]): Item<"content">[] {
  const linked = new Set(pieces.flatMap((c) => (c.stage === "post" && c.postUrl ? [postKey(c.postUrl)] : [])));
  return posts
    .filter((p) => !linked.has(postKey(p.url)))
    .map((p) => ({
      id: p.id,
      title: p.title || `${tx("Publicación")} (${p.platform})`,
      stage: "post",
      postUrl: p.url,
      posted: ymd(new Date(p.publishedAt)),
      created: p.publishedAt,
    }));
}

import { NewsView, useNews } from "@/components/News";

export function NewsPage() {
  return <NewsView state={useNews()} />;
}

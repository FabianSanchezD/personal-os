/** A typed address as a link, or undefined. Only web links: it is rendered as an href. */
export function webLink(text: string) {
  const link = text.trim();
  return link ? (/^https?:\/\//i.test(link) ? link : `https://${link}`) : undefined;
}

/** "uniqlo.com" for a link, or the link itself when it can't be read. */
export function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const PRICE = /(?:^|\s)\(?(?:\$\s?(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s?\$)\)?(?=\s|$)/;

/** Reads "AIRism shirts https://... $20": the link and the price can be anywhere, the rest is the name. */
export function parseWish(text: string): { name: string; url?: string; price?: number } {
  const url = /https?:\/\/\S+/i.exec(text)?.[0];
  let name = url ? text.replace(url, " ") : text;
  const m = PRICE.exec(name);
  if (m) name = name.replace(m[0], " ");
  name = name.replace(/\s+/g, " ").trim();
  return { name: name || (url ? hostOf(url) : ""), url, price: m ? Number((m[1] ?? m[2]).replaceAll(",", "")) : undefined };
}

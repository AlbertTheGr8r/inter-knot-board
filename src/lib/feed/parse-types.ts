export interface ParsedItem {
  id?: string;
  title: string;
  link?: string;
  publishedAt?: string;
  author?: string;
  /** Explicit author image when the feed provides one. */
  authorAvatar?: string;
  html?: string;
  text?: string;
  image?: string;
  imageAspect?: number;
  categories: string[];
}

export interface ParsedFeed {
  title: string;
  siteUrl?: string;
  description?: string;
  format: "rss" | "atom" | "rdf" | "json";
  /** Feed-level image candidates, most avatar-like first. */
  icons?: string[];
  items: ParsedItem[];
}

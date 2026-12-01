export type Tag =
  | "Post"
  | "Commission"
  | "Help"
  | "Urgent"
  | "Important"
  | "Intel"
  | "Notice"
  | "Info"
  | "Release";

export interface Comment {
  id: string;
  author: string;
  color: string;
  text: string;
  likes: number;
}

export interface QuotedPost {
  feedTitle: string;
  tag: Tag;
  title: string;
  excerpt: string;
}

export interface Article {
  id: string;
  feedId: string;
  feedTitle: string;
  feedColor: string;
  author: string;
  authorColor: string;
  /** True when the author was derived from the feed title, not declared. */
  authorIsFallback?: boolean;
  /** Explicit per-author avatar when the feed declares one (JSON Feed). */
  authorAvatar?: string;
  title: string;
  excerpt: string;
  content: string[];
  /** Sanitized feed HTML. Preferred over content when present. */
  contentHtml?: string;
  tag: Tag;
  publishedAt: string;
  unread: boolean;
  starred: boolean;
  picked?: boolean;
  pinned?: boolean;
  aspect: number;
  /** Aspect ratio of the lead image when the feed declares one. */
  imageAspect?: number;
  image?: string;
  minutes: number;
  likes?: number;
  systemNote?: string;
  quoted?: QuotedPost;
  comments?: Comment[];
  link?: string;
}

export type FeedErrorCode =
  | "cors"
  | "network"
  | "timeout"
  | "http"
  | "unsupported"
  | "too-large"
  | "parse"
  | "empty"
  | "invalid-url";

export interface FeedError {
  code: FeedErrorCode;
  message: string;
  at: string;
  status?: number;
}

export interface Feed {
  /** Stable hash of the normalized feed URL. */
  id: string;
  url: string;
  title: string;
  /** Local display name chosen by the reader; falls back to title. */
  customTitle?: string;
  siteUrl?: string;
  color: string;
  /** Validated icon discovered from the feed or its site. */
  icon?: string;
  /** Rules version that produced the stored icon. */
  iconVersion?: number;
  /** Local override chosen by the reader; wins over the discovered icon. */
  customIcon?: string;
  /** Increments on every avatar choice so reset can detect a newer one. */
  avatarRevision?: number;
  /** Preserved from OPML imports; folders are not shown yet. */
  folder?: string;
  addedAt: string;
  lastFetchedAt?: string;
  lastCheckedAt?: string;
  lastError?: FeedError;
}

export interface JournalEntry {
  id: string;
  articleId: string;
  body: string;
  createdAt: string;
  /** Snapshots keep the journal readable after the article cache prunes. */
  articleTitle: string;
  feedTitle: string;
  articleLink?: string;
  articlePublishedAt: string;
}

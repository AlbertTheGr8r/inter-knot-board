import type { Article } from "../data/types";

export type Scope = "all" | "unread" | "read" | "journal";
export type SavedFilter = "all" | "starred" | "journal";

export function matchesScope(
  article: Pick<Article, "id" | "unread">,
  scope: Scope,
  journalIds?: ReadonlySet<string>,
): boolean {
  if (scope === "unread") return article.unread;
  if (scope === "read") return !article.unread;
  if (scope === "journal") return journalIds?.has(article.id) ?? false;
  return true;
}

export function matchesSavedFilter(
  article: Pick<Article, "id" | "starred">,
  filter: SavedFilter,
  journalIds?: ReadonlySet<string>,
): boolean {
  if (filter === "starred") return article.starred;
  if (filter === "journal") return journalIds?.has(article.id) ?? false;
  return article.starred || (journalIds?.has(article.id) ?? false);
}

export function filterArticles(
  articles: Article[],
  scope: Scope,
  sourceId: string | null,
  journalIds?: ReadonlySet<string>,
  graceId?: string | null,
): Article[] {
  return articles.filter((article) => {
    if (sourceId && article.feedId !== sourceId) return false;
    if (graceId && article.id === graceId) return true;
    return matchesScope(article, scope, journalIds);
  });
}

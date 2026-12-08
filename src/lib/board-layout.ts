import type { Article } from "../data/types";

/**
 * Column count from the available card area, matching the board reference:
 * target a ~310px card, never let a column exceed ~370px or fall below
 * ~285px, and allow up to eight columns on very wide displays.
 */
export interface ColumnOptions {
  idealCard?: number;
  maxCard?: number;
  minCard?: number;
  maxColumns?: number;
}

export function columnCountForWidth(
  width: number,
  gap: number,
  {
    idealCard = 310,
    maxCard = 370,
    minCard = 285,
    maxColumns = 8,
  }: ColumnOptions = {},
): number {
  const safeWidth = Math.max(0, width);
  const safeGap = Math.max(0, gap);

  let columns = Math.round((safeWidth + safeGap) / (idealCard + safeGap));
  columns = Math.max(1, Math.min(maxColumns, columns));

  while (
    columns < maxColumns &&
    (safeWidth - (columns - 1) * safeGap) / columns > maxCard
  ) {
    columns += 1;
  }

  while (
    columns > 1 &&
    (safeWidth - (columns - 1) * safeGap) / columns < minCard
  ) {
    columns -= 1;
  }

  return columns;
}

/**
 * Whether two article lists contain the same objects in the same order.
 * Compare references, not IDs: a changed unread or starred flag replaces the
 * article object and the board must pick up the new one.
 */
export function sameArticleSequence(
  previous: readonly Article[],
  next: readonly Article[],
): boolean {
  return (
    previous.length === next.length &&
    previous.every((article, index) => article === next[index])
  );
}

/**
 * Whether two column assignments put the same article objects in the same
 * positions.
 */
export function sameArticleLayout(
  previous: Article[][],
  next: Article[][],
): boolean {
  if (previous.length !== next.length) return false;

  return previous.every((column, index) =>
    sameArticleSequence(column, next[index]!),
  );
}

/**
 * The board only needs a new batch size when its usable width moves enough to
 * change the card width. Sub-pixel churn from a resize drag is ignored.
 */
export function contentWidthChanged(
  previous: number | null,
  next: number,
  tolerance = 0.5,
): boolean {
  if (previous === null) return true;
  return Math.abs(previous - next) > tolerance;
}

export interface CardEstimateOptions {
  compact?: boolean;
}

/**
 * Rough card height used for masonry balancing and intrinsic sizing. Compact
 * mode hides the excerpt, so the estimate must not reserve space for it.
 */
export function estimateCardHeight(
  article: Pick<Article, "aspect" | "title">,
  cardWidth: number,
  { compact = false }: CardEstimateOptions = {},
): number {
  const mediaHeight = cardWidth / Math.max(0.6, article.aspect);
  const infoHeight = cardWidth * 0.11;
  const titleLines = Math.min(4, Math.ceil(article.title.length / 28));
  const titleHeight = titleLines * cardWidth * 0.086;
  const excerptHeight = compact ? 0 : cardWidth * 0.068;
  const bodyPadding = cardWidth * 0.064;
  return mediaHeight + infoHeight + titleHeight + excerptHeight + bodyPadding;
}

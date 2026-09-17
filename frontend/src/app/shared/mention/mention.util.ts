export interface MentionMatch {
  /** Index of the "@" character within the text. */
  start: number;
  /** Characters typed after "@", used to filter candidates. */
  query: string;
}

// Requires "@" to be preceded by the start of the string or whitespace, so an email-like
// "name@domain" doesn't trigger it, and stops at the next whitespace or "@".
const MENTION_PATTERN = /(?:^|\s)@([^\s@]*)$/;

/** Finds the "@query" mention token the caret currently sits inside, if any. */
export function findActiveMention(text: string, caret: number): MentionMatch | null {
  const match = MENTION_PATTERN.exec(text.slice(0, caret));
  if (!match) return null;

  const start = match.index + match[0].indexOf('@');
  return { start, query: match[1] };
}

/** Replaces the "@query" token with "@userId " and returns the resulting text and caret index. */
export function applyMention(
  text: string,
  match: MentionMatch,
  caret: number,
  userId: string
): { text: string; caret: number } {
  const before = text.slice(0, match.start);
  const after = text.slice(caret);
  const inserted = `@${userId} `;
  return { text: before + inserted + after, caret: before.length + inserted.length };
}

/** Ranks candidates that start with the query above ones that merely contain it. */
export function filterMentionCandidates(candidates: string[], query: string, limit = 20): string[] {
  if (!query) return candidates.slice(0, limit);

  const lowerQuery = query.toLowerCase();
  return candidates
    .map(id => ({ id, index: id.toLowerCase().indexOf(lowerQuery) }))
    .filter(candidate => candidate.index !== -1)
    .sort((a, b) => a.index - b.index || a.id.localeCompare(b.id))
    .slice(0, limit)
    .map(candidate => candidate.id);
}

/** Escapes text for safe use as HTML content or as a double-quoted attribute value. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Many user IDs are emails (e.g. "tom@storylines.com"), so a stored mention reads
// "@tom@storylines.com" - matches that shape so display can shorten it to "@tom" with the
// full ID as a title tooltip. Not anchored to a boundary before the leading "@": mentions are
// frequently the first token of a markdown paragraph/list item, right after a ">" from the
// wrapping tag, not whitespace.
const MENTION_DISPLAY_PATTERN = /@([^\s@<>]+)@([^\s@<>]+\.[^\s@<>]+)/g;

/**
 * Shortens "@localPart@domain" mentions in already-HTML-safe text to "@localPart", keeping
 * the full ID as a `title` tooltip. The raw stored text is never modified - this only affects
 * how it's rendered. `html` must already be HTML-escaped (e.g. markdown-rendered, or passed
 * through `escapeHtml`); the matched fragments are reused as-is, so it isn't escaped again.
 */
export function highlightMentions(html: string): string {
  return html.replace(MENTION_DISPLAY_PATTERN, (_match, localPart, domain) => {
    const fullId = `${localPart}@${domain}`;
    return `<span class="mention" title="${fullId}">@${localPart}</span>`;
  });
}

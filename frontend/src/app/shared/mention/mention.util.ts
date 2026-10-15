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

// Stored mentions read "@userId", and many user IDs are emails (e.g. "foo@bar.com"), so
// this matches "@localPart" with an optional "@domain.tld" that display shortens away (keeping
// the full ID as a title tooltip). The "@" must follow the start of the text, whitespace, "(" or
// a ">" - mentions are often the first token of a markdown paragraph/list item, right after the
// wrapping tag - so the domain half of a plain email ("bob@x.com") isn't taken for a mention.
// "&" is excluded so escaped entities ("@foo&#39;s") stay out of the ID, and trailing
// punctuation ("@foo, ...") is left outside the match.
const MENTION_DISPLAY_PATTERN =
  /(?<=^|[\s>(])@([^\s@<>&]*[^\s@<>&.,;:!?)])(?:@([^\s@<>&]+\.[^\s@<>&]*[^\s@<>&.,;:!?)]))?/g;

// Same "localPart@domain.tld" shape as MENTION_DISPLAY_PATTERN, for a single bare user ID.
const EMAIL_USER_ID_PATTERN = /^([^\s@<>]+)@[^\s@<>]+\.[^\s@<>]+$/;

/** Short display form of a user ID, e.g. "foo@storylines.com" -> "foo". Non-email IDs are kept. */
export function mentionDisplayName(userId: string): string {
  return EMAIL_USER_ID_PATTERN.exec(userId)?.[1] ?? userId;
}

/**
 * Wraps "@userId" mentions in already-HTML-safe text in a `.mention` span, shortening
 * "@localPart@domain" to "@localPart" with the full ID as a `title` tooltip. The raw stored text is never modified - this only affects
 * how it's rendered. `html` must already be HTML-escaped (e.g. markdown-rendered, or passed
 * through `escapeHtml`); the matched fragments are reused as-is, so it isn't escaped again.
 */
export function highlightMentions(html: string): string {
  return html.replace(MENTION_DISPLAY_PATTERN, (_match, localPart: string, domain?: string) => {
    if (!domain) return `<span class="mention">@${localPart}</span>`;
    const fullId = `${localPart}@${domain}`;
    return `<span class="mention" title="${fullId}">@${localPart}</span>`;
  });
}

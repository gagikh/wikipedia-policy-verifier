/**
 * Unit tests for Wikipedia Policy Verifier extension.
 * Functions are extracted here so they can be tested without a browser context.
 * escapeHtml/wikiLink come from the shared utils.js module and the provider helpers
 * from providers.js (both also loaded by the extension's pages), so there's a single
 * source of truth for those. The rest mirror popup.js / report.js / background.js —
 * if you change that logic, update here too.
 */

const { escapeHtml, wikiLink } = require('../utils.js');
const { normalizeProviderOrder, PROVIDERS } = require('../providers.js');

// Default provider order is the registry order; derive it so these tests don't
// need editing every time a provider is added.
const DEFAULT_ORDER = [...PROVIDERS];

// ─── Functions under test (mirrors popup.js / report.js / background.js) ────

function parseWikipediaUrl(url) {
  try {
    const u = new URL(url);
    const hostMatch = u.hostname.match(/^([a-z-]+)\.wikipedia\.org$/);
    if (!hostMatch) return null;
    const pathMatch = u.pathname.match(/^\/wiki\/(.+)$/);
    if (!pathMatch) return null;
    return { title: decodeURIComponent(pathMatch[1].replace(/_/g, ' ')), lang: hostMatch[1] };
  } catch { return null; }
}

function scoreColor(s) {
  return s < 5 ? '#e53e3e' : s < 8 ? '#d69e2e' : '#38a169';
}

function grade(s) {
  if (s >= 9) return 'A+ — Excellent';
  if (s >= 8) return 'A — Very Good';
  if (s >= 7) return 'B — Good';
  if (s >= 6) return 'C — Satisfactory';
  if (s >= 5) return 'D — Poor';
  return 'F — Failing';
}

function calcOverallScore(policyResults) {
  const scores = Object.values(policyResults).map(r => r.score ?? 0);
  return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
}

function truncateText(text, limit = 5000) {
  return text.length > limit ? text.slice(0, limit) + '\n\n... (article truncated)' : text;
}

// ─── escapeHtml ──────────────────────────────────────────────────────────────

describe('escapeHtml', () => {
  test('escapes <script> tags', () => {
    expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
  test('escapes ampersands', () => {
    expect(escapeHtml('cats & dogs')).toBe('cats &amp; dogs');
  });
  test('escapes double quotes', () => {
    expect(escapeHtml('"hello"')).toBe('&quot;hello&quot;');
  });
  test('handles null without throwing', () => {
    expect(escapeHtml(null)).toBe('');
  });
  test('handles undefined without throwing', () => {
    expect(escapeHtml(undefined)).toBe('');
  });
  test('leaves safe text unchanged', () => {
    expect(escapeHtml('Aram Asatryan')).toBe('Aram Asatryan');
  });
  test('handles XSS attribute injection attempt', () => {
    const result = escapeHtml('" onmouseover="alert(1)"');
    expect(result).not.toContain('"');
    expect(result).toContain('&quot;');
  });
});

// ─── parseWikipediaUrl ───────────────────────────────────────────────────────

describe('parseWikipediaUrl', () => {
  test('parses a standard English article', () => {
    expect(parseWikipediaUrl('https://en.wikipedia.org/wiki/Albert_Einstein'))
      .toEqual({ title: 'Albert Einstein', lang: 'en' });
  });
  test('parses Armenian Wikipedia URL', () => {
    const result = parseWikipediaUrl('https://hy.wikipedia.org/wiki/%D5%8E%D5%A1%D6%80%D5%A4%D5%A1%D5%B6_%D5%8D%D6%80%D5%B4%D5%A1%D6%84%D5%A5%D5%B7');
    expect(result).not.toBeNull();
    expect(result.lang).toBe('hy');
  });
  test('parses French Wikipedia URL', () => {
    expect(parseWikipediaUrl('https://fr.wikipedia.org/wiki/Paris'))
      .toEqual({ title: 'Paris', lang: 'fr' });
  });
  test('converts underscores to spaces in title', () => {
    const result = parseWikipediaUrl('https://en.wikipedia.org/wiki/Artificial_intelligence');
    expect(result.title).toBe('Artificial intelligence');
  });
  test('returns null for non-Wikipedia site', () => {
    expect(parseWikipediaUrl('https://google.com/wiki/Python')).toBeNull();
  });
  test('returns null for Wikipedia homepage', () => {
    expect(parseWikipediaUrl('https://en.wikipedia.org/')).toBeNull();
  });
  test('returns null for wiktionary', () => {
    expect(parseWikipediaUrl('https://en.wiktionary.org/wiki/hello')).toBeNull();
  });
  test('returns null for invalid URL', () => {
    expect(parseWikipediaUrl('not-a-url')).toBeNull();
  });
  test('correctly extracts multi-word title with encoded chars', () => {
    const result = parseWikipediaUrl('https://en.wikipedia.org/wiki/World_War_II');
    expect(result.title).toBe('World War II');
  });
});

// ─── scoreColor ──────────────────────────────────────────────────────────────

describe('scoreColor', () => {
  test('red for 0', ()  => expect(scoreColor(0)).toBe('#e53e3e'));
  test('red for 4.9',   () => expect(scoreColor(4.9)).toBe('#e53e3e'));
  test('yellow for 5',  () => expect(scoreColor(5)).toBe('#d69e2e'));
  test('yellow for 7.9',() => expect(scoreColor(7.9)).toBe('#d69e2e'));
  test('green for 8',   () => expect(scoreColor(8)).toBe('#38a169'));
  test('green for 10',  () => expect(scoreColor(10)).toBe('#38a169'));
});

// ─── grade ───────────────────────────────────────────────────────────────────

describe('grade', () => {
  test.each([
    [10,  'A+ — Excellent'],
    [9,   'A+ — Excellent'],
    [8.5, 'A — Very Good'],
    [8,   'A — Very Good'],
    [7,   'B — Good'],
    [6,   'C — Satisfactory'],
    [5,   'D — Poor'],
    [4.9, 'F — Failing'],
    [0,   'F — Failing'],
  ])('score %f -> %s', (score, expected) => {
    expect(grade(score)).toBe(expected);
  });
});

// ─── calcOverallScore ────────────────────────────────────────────────────────

describe('calcOverallScore', () => {
  test('includes zero scores in average (not filtered out)', () => {
    // Bug we fixed: previously 0s were filtered, making 9.7 instead of 5.8
    const results = {
      copyright:  { score: 10 },
      npov:       { score: 0  },
      nor:        { score: 10 },
      notability: { score: 9  },
      verif:      { score: 0  },
    };
    expect(calcOverallScore(results)).toBeCloseTo(5.8);
  });
  test('returns 0 for empty results', () => {
    expect(calcOverallScore({})).toBe(0);
  });
  test('handles perfect score', () => {
    const results = { a: { score: 10 }, b: { score: 10 }, c: { score: 10 } };
    expect(calcOverallScore(results)).toBe(10);
  });
  test('treats missing score as 0', () => {
    expect(calcOverallScore({ a: { score: 6 }, b: {} })).toBeCloseTo(3);
  });
  test('treats null score as 0', () => {
    expect(calcOverallScore({ a: { score: 8 }, b: { score: null } })).toBeCloseTo(4);
  });
  test('single policy result returns that score', () => {
    expect(calcOverallScore({ a: { score: 7 } })).toBe(7);
  });
});

// ─── truncateText ────────────────────────────────────────────────────────────

describe('truncateText', () => {
  test('leaves short text unchanged', () => {
    const text = 'Short article.';
    expect(truncateText(text)).toBe(text);
  });
  test('truncates text over 5000 chars', () => {
    const text = 'a'.repeat(6000);
    const result = truncateText(text);
    expect(result).toContain('(article truncated)');
    expect(result.startsWith('a'.repeat(5000))).toBe(true);
  });
  test('text exactly 5000 chars is not truncated', () => {
    const text = 'b'.repeat(5000);
    expect(truncateText(text)).toBe(text);
  });
  test('truncation marker appears at the end', () => {
    const result = truncateText('x'.repeat(6000));
    expect(result.endsWith('(article truncated)')).toBe(true);
  });
});

// ─── wikiLink ────────────────────────────────────────────────────────────────

describe('wikiLink', () => {
  test('replaces spaces with underscores', () => {
    expect(wikiLink('Albert Einstein')).toBe('https://en.wikipedia.org/wiki/Albert_Einstein');
  });
  test('encodes special characters', () => {
    const url = wikiLink('C++ (programming language)');
    expect(url).not.toContain(' ');
    expect(url).toContain('wikipedia.org/wiki/');
  });
});

// ─── normalizeProviderOrder ───────────────────────────────────────────────────

describe('normalizeProviderOrder', () => {
  test('returns default order when given undefined', () => {
    expect(normalizeProviderOrder(undefined)).toEqual(DEFAULT_ORDER);
  });
  test('returns default order when given a non-array', () => {
    expect(normalizeProviderOrder('gemini')).toEqual(DEFAULT_ORDER);
    expect(normalizeProviderOrder(null)).toEqual(DEFAULT_ORDER);
  });
  test('preserves a valid custom order, appending any missing providers', () => {
    // A user who saved order before newer providers existed keeps their choice,
    // with the new ones tacked on the end.
    expect(normalizeProviderOrder(['groq', 'gemini'])).toEqual(
      ['groq', 'gemini', ...DEFAULT_ORDER.filter(p => p !== 'groq' && p !== 'gemini')]
    );
  });
  test('drops unknown provider names', () => {
    expect(normalizeProviderOrder(['groq', 'cohere', 'gemini'])).toEqual(
      ['groq', 'gemini', ...DEFAULT_ORDER.filter(p => p !== 'groq' && p !== 'gemini')]
    );
  });
  test('dedupes repeated entries', () => {
    expect(normalizeProviderOrder(['gemini', 'gemini', 'groq'])).toEqual(
      ['gemini', 'groq', ...DEFAULT_ORDER.filter(p => p !== 'gemini' && p !== 'groq')]
    );
  });
  test('fills in any missing provider at the end', () => {
    expect(normalizeProviderOrder([])).toEqual(DEFAULT_ORDER);
    const fromGroq = normalizeProviderOrder(['groq']);
    expect(fromGroq[0]).toBe('groq');
    expect(new Set(fromGroq)).toEqual(new Set(DEFAULT_ORDER));
  });
});

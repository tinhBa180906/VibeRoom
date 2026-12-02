export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface LyricsCandidateOption {
  id: number;
  mode: 'synced' | 'plain';
  trackName: string;
  artistName: string;
  durationSec: number | null;
  lines: LyricLine[];
  plainLines: string[];
}

export interface LyricsLookupResult {
  mode: 'synced' | 'plain' | 'none';
  lines: LyricLine[];
  plainLines: string[];
  trackName: string | null;
  artistName: string | null;
  matchedQuery: string | null;
  candidates?: LyricsCandidateOption[];
}

interface LrclibSearchItem {
  id?: number;
  name?: string;
  trackName?: string;
  artistName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

interface CacheEntry {
  value: LyricsLookupResult;
  expiresAt: number;
}

export interface ParsedTrackQuery {
  cleanTitle: string;
  parsedArtist: string | null;
  altSwappedTitle: string | null;
  altSwappedArtist: string | null;
  featuredArtists: string[];
  cleanInputArtist: string | null;
  effectiveArtist: string | null;
  isGenericArtist: boolean;
  searchQueries: string[];
}

const LRCLIB_GET_URL = 'https://lrclib.net/api/get';
const LRCLIB_SEARCH_URL = 'https://lrclib.net/api/search';
const LRCLIB_TIMEOUT_MS = 4500;
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 300;
const MAX_RETURNED_CANDIDATES = 5;

const BRACKET_GROUP_REGEX = /(\([^)]*\)|\[[^\]]*\]|【[^】]*】|（[^）]*）)/g;

const BRACKET_NOISE_KEYWORDS =
  /(official|music\s*video|lyric|lyrics|audio|visualizer|mv|m\/v|hd|4k|hq|live|karaoke|vietsub|engsub|sub|ver\.?|version|special|アニメ|スペシャル|ost|soundtrack|full|pv|teaser|trailer|prod\.?\s*by|produced\s*by|performance|acoustic\s+session|remaster(?:ed)?)/i;

const INLINE_NOISE_REGEX =
  /\b(?:official\s+music\s+video|official\s+lyric(?:s)?(?:\s+video)?|official\s+video|official\s+audio|official\s+visualizer|official\s+mv|music\s+video|lyric(?:s)?\s+video|anime\s+special\s+ver\.?|special\s+ver\.?|full\s+ver\.?|short\s+ver\.?|tv\s+size|m\/v|mv|4k\s*hd|4k|1080p|hd|vietsub|engsub)(?=\s|$|[.,!?;:])/gi;

const PROD_BY_INLINE_REGEX =
  /\b(?:prod\.?\s*by|produced\s*by)\s+[^|()[\]【】]+$/gi;

const FEAT_EXTRACT_REGEX =
  /\b(?:ft\.?|feat\.?|featuring)\s+([^|()[\]【】–—-]+)/gi;

const GENERIC_CHANNEL_REGEX =
  /^(?:youtube|soundcloud|various(?:\s+artists?)?|lyrics?|music|audio|chill|lofi|lo-fi|vibe|topic|unknown|ost|nhac\s+chill|am\s+nhac)$/i;

/**
 * Folds Vietnamese and Latin diacritics (including `đ`/`Đ`) into base characters for resilient matching.
 */
export function foldDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

function normalizeComparable(input: string, stripDiacritics: boolean): string {
  const base = stripDiacritics ? foldDiacritics(input) : input.normalize('NFC');
  return base
    .toLowerCase()
    .replace(/['’`´"“”「」『』]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+-\s+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function tokenizeComparable(input: string, stripDiacritics = true): string[] {
  const norm = normalizeComparable(input, stripDiacritics);
  if (!norm) return [];
  return norm.split(/\s+/).filter((t) => t.length > 0);
}

/**
 * Cleans YouTube / SoundCloud channel names (e.g. `"Hoàng Dũng - Topic"`, `"keshiVEVO"`, `"Sơn Tùng M-TP Official"`).
 */
export function cleanArtistName(rawArtist?: string | null): string | null {
  if (!rawArtist || typeof rawArtist !== 'string') return null;

  const cleaned = rawArtist
    .replace(/\s*[-–—]\s*topic$/i, '')
    .replace(/([a-z0-9])vevo$/i, '$1')
    .replace(/\bvevo$/i, '')
    .replace(/\b(?:official\s+youtube\s+channel|official\s+channel|official\s+music|official)$/i, '')
    .replace(/\b(?:youtube\s+channel|channel)$/i, '')
    .replace(/[|｜]/g, ' ')
    .replace(/^[.,;:!?-\s]+|[.,;:!?-\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return cleaned.length >= 1 ? cleaned : null;
}

function extractFeaturedFromRaw(raw: string): string[] {
  const found: string[] = [];
  for (const match of raw.matchAll(FEAT_EXTRACT_REGEX)) {
    const chunk = match[1]?.trim();
    if (!chunk) continue;
    const parts = chunk
      .split(/\s*(?:,|&|\bx\b|\band\b)\s*/i)
      .map((s) => cleanArtistName(s))
      .filter((s): s is string => Boolean(s && s.length >= 2));
    for (const p of parts) {
      if (!found.some((existing) => existing.toLowerCase() === p.toLowerCase())) {
        found.push(p);
      }
    }
  }
  return found;
}

function stripTitleNoiseKeepCore(raw: string): string {
  const withoutBrackets = raw.replace(BRACKET_GROUP_REGEX, (match) => {
    if (FEAT_EXTRACT_REGEX.test(match)) {
      FEAT_EXTRACT_REGEX.lastIndex = 0;
      return ' ';
    }
    FEAT_EXTRACT_REGEX.lastIndex = 0;
    return BRACKET_NOISE_KEYWORDS.test(match) ? ' ' : match;
  });

  return withoutBrackets
    .replace(PROD_BY_INLINE_REGEX, ' ')
    .replace(FEAT_EXTRACT_REGEX, ' ')
    .replace(/[「」『』"“”]/g, ' ')
    .replace(INLINE_NOISE_REGEX, ' ')
    .replace(/[_~]+/g, ' ')
    .replace(/\s+[.,;:!?]+(?=\s|$)/g, ' ')
    .replace(/^[.,;:!?-\s]+|[.,;:!?-\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function cleanSegment(raw: string): string {
  return stripTitleNoiseKeepCore(raw)
    .replace(/\s*[/／]\s*/g, ' ')
    .replace(/\s+[-–—]\s+/g, ' ')
    .replace(/^[.,;:!?-\s]+|[.,;:!?-\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function hasLatinLetters(text: string): boolean {
  return /[A-Za-z]/.test(text);
}

function artistLooselyMatches(a: string, b: string): boolean {
  const fa = normalizeComparable(a, true);
  const fb = normalizeComparable(b, true);
  if (!fa || !fb) return false;
  return fa === fb || fa.includes(fb) || fb.includes(fa);
}

/**
 * Parses messy YouTube / SoundCloud metadata into structured `cleanTitle`, `effectiveArtist`,
 * featured artists, and prioritized LRCLIB search queries.
 */
export function parseTrackQuery(rawTitle: string, rawArtist?: string | null): ParsedTrackQuery {
  const safeTitle = typeof rawTitle === 'string' ? rawTitle.trim() : '';
  const cleanInputArtist = cleanArtistName(rawArtist);
  const inputIsGeneric = Boolean(
    cleanInputArtist && GENERIC_CHANNEL_REGEX.test(foldDiacritics(cleanInputArtist)),
  );
  const reliableInputArtist = cleanInputArtist && !inputIsGeneric ? cleanInputArtist : null;

  const featuredArtists = extractFeaturedFromRaw(safeTitle);

  if (!safeTitle) {
    return {
      cleanTitle: '',
      parsedArtist: null,
      altSwappedTitle: null,
      altSwappedArtist: null,
      featuredArtists,
      cleanInputArtist,
      effectiveArtist: reliableInputArtist,
      isGenericArtist: inputIsGeneric,
      searchQueries: [],
    };
  }

  const rawPipeSegments = safeTitle
    .split(/[|｜]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const cleanedPipeSegments = rawPipeSegments
    .map((s) => stripTitleNoiseKeepCore(s))
    .filter((s) => s.length >= 2);

  const looksLikeParallelTranslations =
    rawPipeSegments.length >= 2 &&
    rawPipeSegments.some((s) => /[/／「」"“”]/.test(s) && s.length >= 6);

  let cleanTitle: string;
  let parsedArtist: string | null = null;
  let altSwappedTitle: string | null = null;
  let altSwappedArtist: string | null = null;

  if (looksLikeParallelTranslations && cleanedPipeSegments.length >= 2) {
    const preferredSegment =
      [...cleanedPipeSegments].sort(
        (a, b) => Number(hasLatinLetters(b)) - Number(hasLatinLetters(a)),
      )[0] ?? cleanedPipeSegments[0];

    const subParts = preferredSegment
      .split(/\s*(?:[-–—]|[/／])\s*/)
      .map((p) => cleanSegment(p))
      .filter((p) => p.length >= 2);

    if (subParts.length >= 2) {
      parsedArtist = subParts[0];
      cleanTitle = subParts.slice(1).join(' ');
    } else {
      cleanTitle = cleanSegment(preferredSegment);
    }
  } else {
    // Take primary pipe segment (ignoring trailing noise segments like `| Official MV`)
    const primaryBase = cleanedPipeSegments[0] ?? stripTitleNoiseKeepCore(safeTitle);
    const secondPipe = cleanedPipeSegments.length >= 2 ? cleanedPipeSegments[1] : null;

    const dashParts = primaryBase
      .split(/\s+[-–—]\s+/)
      .map((p) => cleanSegment(p))
      .filter((p) => p.length >= 2);

    if (dashParts.length >= 2) {
      const left = dashParts[0];
      const right = dashParts.slice(1).join(' ');

      if (reliableInputArtist && artistLooselyMatches(right, reliableInputArtist)) {
        // `Song Title - Artist` pattern (very common on Vietnamese YouTube)
        cleanTitle = left;
        parsedArtist = right;
      } else if (reliableInputArtist && artistLooselyMatches(left, reliableInputArtist)) {
        // `Artist - Song Title` pattern
        parsedArtist = left;
        cleanTitle = right;
      } else {
        parsedArtist = left;
        cleanTitle = right;
        altSwappedTitle = left;
        altSwappedArtist = right;
      }
    } else if (secondPipe && !BRACKET_NOISE_KEYWORDS.test(secondPipe)) {
      // `Artist | Song Title` or `Song Title | Artist`
      const left = cleanSegment(primaryBase);
      const right = cleanSegment(secondPipe);
      if (reliableInputArtist && artistLooselyMatches(left, reliableInputArtist)) {
        parsedArtist = left;
        cleanTitle = right;
      } else if (reliableInputArtist && artistLooselyMatches(right, reliableInputArtist)) {
        cleanTitle = left;
        parsedArtist = right;
      } else {
        parsedArtist = left;
        cleanTitle = right;
        altSwappedTitle = left;
        altSwappedArtist = right;
      }
    } else {
      cleanTitle = cleanSegment(primaryBase);
    }
  }

  // Strip redundant artist prefix if cleanTitle still starts with reliableInputArtist
  if (reliableInputArtist && cleanTitle) {
    const foldedTitle = normalizeComparable(cleanTitle, true);
    const foldedArtist = normalizeComparable(reliableInputArtist, true);
    if (foldedArtist && foldedTitle === foldedArtist && altSwappedTitle) {
      cleanTitle = altSwappedTitle;
    }
  }

  const parsedIsGeneric = Boolean(
    parsedArtist && GENERIC_CHANNEL_REGEX.test(foldDiacritics(parsedArtist)),
  );
  const validParsedArtist = parsedArtist && !parsedIsGeneric ? parsedArtist : null;
  const effectiveArtist = validParsedArtist ?? reliableInputArtist ?? null;

  const searchQueries: string[] = [];
  const pushQuery = (q: string) => {
    const normalized = q.replace(/\s{2,}/g, ' ').trim();
    if (normalized.length < 2) return;
    if (!searchQueries.some((item) => item.toLowerCase() === normalized.toLowerCase())) {
      searchQueries.push(normalized);
    }
  };

  if (looksLikeParallelTranslations && cleanedPipeSegments.length >= 2) {
    const latinFirst = [...cleanedPipeSegments]
      .map((s) => cleanSegment(s))
      .sort((a, b) => Number(hasLatinLetters(b)) - Number(hasLatinLetters(a)));
    for (const seg of latinFirst) {
      pushQuery(seg);
    }
  } else {
    if (effectiveArtist && cleanTitle) {
      pushQuery(`${effectiveArtist} ${cleanTitle}`);
    }
    const fullCleaned = cleanSegment(cleanedPipeSegments.slice(0, 2).join(' '));
    pushQuery(fullCleaned);
    if (cleanTitle) {
      pushQuery(cleanTitle);
    }
    if (altSwappedTitle) {
      pushQuery(altSwappedTitle);
    }
  }

  return {
    cleanTitle: cleanTitle || cleanSegment(safeTitle),
    parsedArtist: validParsedArtist,
    altSwappedTitle,
    altSwappedArtist,
    featuredArtists,
    cleanInputArtist,
    effectiveArtist,
    isGenericArtist: inputIsGeneric && !validParsedArtist,
    searchQueries: searchQueries.slice(0, 3),
  };
}

/**
 * Backward-compatible helper returning 1–3 prioritized normalized search queries.
 */
export function normalizeTrackQuery(rawTitle: string, rawArtist?: string | null): string[] {
  if (!rawTitle || typeof rawTitle !== 'string') return [];
  return parseTrackQuery(rawTitle, rawArtist).searchQueries;
}

/**
 * Parses LRC formatted synced lyrics (`[mm:ss.xx] text`) into ascending time-sorted lines.
 */
export function parseLrcLyrics(lrcText: string): LyricLine[] {
  if (!lrcText || typeof lrcText !== 'string') return [];

  const lines: LyricLine[] = [];
  const rawRows = lrcText.split(/\r?\n/);
  const timeTagGlobal = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

  for (const row of rawRows) {
    const matches = [...row.matchAll(timeTagGlobal)];
    if (matches.length === 0) continue;

    const lyricText = row.replace(timeTagGlobal, '').trim();
    if (!lyricText) continue;

    for (const match of matches) {
      const minutes = Number.parseInt(match[1], 10);
      const seconds = Number.parseInt(match[2], 10);
      const fractionRaw = match[3];
      let fractionSec = 0;

      if (fractionRaw) {
        const divisor = Math.pow(10, fractionRaw.length);
        fractionSec = Number.parseInt(fractionRaw, 10) / divisor;
      }

      const totalSec = Number((minutes * 60 + seconds + fractionSec).toFixed(3));
      if (Number.isFinite(totalSec) && totalSec >= 0) {
        lines.push({ timeSec: totalSec, text: lyricText });
      }
    }
  }

  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

export function parsePlainLyrics(plainText: string): string[] {
  if (!plainText || typeof plainText !== 'string') return [];
  return plainText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function computeBigrams(str: string): string[] {
  const compact = str.replace(/\s+/g, '');
  if (compact.length < 2) return compact ? [compact] : [];
  const out: string[] = [];
  for (let i = 0; i < compact.length - 1; i++) {
    out.push(compact.slice(i, i + 2));
  }
  return out;
}

function computeDiceCoefficient(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const bigramsA = computeBigrams(a);
  const bigramsB = computeBigrams(b);
  if (bigramsA.length === 0 || bigramsB.length === 0) return 0;

  const counts = new Map<string, number>();
  for (const bg of bigramsA) {
    counts.set(bg, (counts.get(bg) ?? 0) + 1);
  }

  let intersection = 0;
  for (const bg of bigramsB) {
    const c = counts.get(bg) ?? 0;
    if (c > 0) {
      intersection++;
      counts.set(bg, c - 1);
    }
  }

  return (2 * intersection) / (bigramsA.length + bigramsB.length);
}

function computeTitleSimilarity(expectedTitle: string, candidateTrackName: string): {
  ratio: number;
  exactDiacritic: boolean;
} {
  const cleanCandidateCore = cleanSegment(candidateTrackName) || candidateTrackName;
  const exactExpected = normalizeComparable(expectedTitle, false);
  const exactCandidate = normalizeComparable(cleanCandidateCore, false);

  if (!exactExpected || !exactCandidate) {
    return { ratio: 0, exactDiacritic: false };
  }

  if (exactExpected === exactCandidate) {
    return { ratio: 1, exactDiacritic: true };
  }

  const foldedExpected = normalizeComparable(expectedTitle, true);
  const foldedCandidate = normalizeComparable(cleanCandidateCore, true);

  if (foldedExpected && foldedExpected === foldedCandidate) {
    return { ratio: 0.96, exactDiacritic: false };
  }

  const expTokens = tokenizeComparable(expectedTitle, true);
  const candTokens = tokenizeComparable(cleanCandidateCore, true);
  if (expTokens.length === 0 || candTokens.length === 0) {
    return { ratio: 0, exactDiacritic: false };
  }

  const candSet = new Set(candTokens);
  let shared = 0;
  for (const t of expTokens) {
    if (candSet.has(t)) shared++;
  }

  const tokenDice = (2 * shared) / (expTokens.length + candTokens.length);
  const tokenCoverage = shared / expTokens.length;
  const bigramDice = computeDiceCoefficient(foldedExpected, foldedCandidate);

  let containmentRatio = 0;
  if (foldedExpected.includes(foldedCandidate) || foldedCandidate.includes(foldedExpected)) {
    const shorter = Math.min(foldedExpected.length, foldedCandidate.length);
    const longer = Math.max(foldedExpected.length, foldedCandidate.length);
    containmentRatio = shorter / Math.max(1, longer);
  }

  const combined = Math.max(
    tokenDice * 0.7 + bigramDice * 0.3,
    tokenCoverage * 0.65 + bigramDice * 0.35,
    containmentRatio * 0.92,
  );

  return {
    ratio: Math.min(0.95, combined),
    exactDiacritic: exactExpected.includes(exactCandidate) || exactCandidate.includes(exactExpected),
  };
}

function computeArtistMatchScore(
  candidateArtistRaw: string | undefined,
  expectedArtist: string | null,
  featuredArtists: string[],
  rawFullTitle: string,
): number {
  const candidateArtist = cleanArtistName(candidateArtistRaw) ?? '';
  if (!candidateArtist) return 0;

  const candFolded = normalizeComparable(candidateArtist, true);
  const candExact = normalizeComparable(candidateArtist, false);
  if (!candFolded) return 0;

  const knownArtists = [
    ...(expectedArtist ? [expectedArtist] : []),
    ...featuredArtists,
  ];

  let bestBoost = 0;
  for (const target of knownArtists) {
    const targetFolded = normalizeComparable(target, true);
    const targetExact = normalizeComparable(target, false);
    if (!targetFolded) continue;

    if (candExact === targetExact) {
      bestBoost = Math.max(bestBoost, 280);
    } else if (candFolded === targetFolded) {
      bestBoost = Math.max(bestBoost, 250);
    } else if (candFolded.includes(targetFolded) || targetFolded.includes(candFolded)) {
      bestBoost = Math.max(bestBoost, 210);
    } else {
      const tA = tokenizeComparable(target, true);
      const tB = tokenizeComparable(candidateArtist, true);
      const setB = new Set(tB);
      const common = tA.filter((tok) => setB.has(tok)).length;
      if (tA.length > 0 && common / tA.length >= 0.5) {
        bestBoost = Math.max(bestBoost, 150);
      }
    }
  }

  if (bestBoost > 0) return bestBoost;

  // Check if candidate artist appears inside the original raw title (e.g. bilingual or collaboration title)
  const rawFolded = normalizeComparable(rawFullTitle, true);
  if (candFolded.length >= 3 && rawFolded.includes(candFolded)) {
    return 180;
  }

  // If we know a specific non-generic artist and candidate artist is completely unrelated -> strong penalty
  if (expectedArtist && !GENERIC_CHANNEL_REGEX.test(foldDiacritics(expectedArtist))) {
    return -260;
  }

  return 0;
}

/**
 * Multi-criteria scorer evaluating title similarity, artist match, duration proximity, and synced LRC quality.
 * Returns a negative score if the candidate fails minimum title relevance or overall confidence gates.
 */
export function scoreLyricsCandidate(
  item: LrclibSearchItem,
  parsed: ParsedTrackQuery,
  rawFullTitle: string,
  targetDurationSec?: number,
): number {
  if (item.instrumental) return -1000;

  const syncedLines =
    typeof item.syncedLyrics === 'string' ? parseLrcLyrics(item.syncedLyrics) : [];
  const plainLines =
    typeof item.plainLyrics === 'string' ? parsePlainLyrics(item.plainLyrics) : [];

  const hasSynced = syncedLines.length > 0;
  const hasPlain = plainLines.length > 0;
  if (!hasSynced && !hasPlain) return -1000;

  const candidateTitle = (item.trackName ?? item.name ?? '').trim();
  if (!candidateTitle) return -1000;

  // Evaluate primary `(cleanTitle, effectiveArtist)` and optional swapped `(altSwappedTitle, altSwappedArtist)`
  const hypotheses: Array<{ title: string; artist: string | null }> = [
    { title: parsed.cleanTitle, artist: parsed.effectiveArtist },
  ];
  if (parsed.altSwappedTitle) {
    hypotheses.push({
      title: parsed.altSwappedTitle,
      artist: parsed.cleanInputArtist && !parsed.isGenericArtist
        ? parsed.cleanInputArtist
        : parsed.altSwappedArtist,
    });
  }
  // Also allow matching against bilingual pipe segments when present
  for (const q of parsed.searchQueries) {
    if (q !== parsed.cleanTitle && q !== parsed.altSwappedTitle) {
      hypotheses.push({ title: q, artist: parsed.effectiveArtist });
    }
  }

  let bestPairScore = -1000;
  let passedTitleGate = false;

  for (const hyp of hypotheses) {
    const titleSim = computeTitleSimilarity(hyp.title, candidateTitle);
    if (titleSim.ratio < 0.48) {
      continue;
    }
    passedTitleGate = true;

    let pairScore = titleSim.ratio * 560 + (titleSim.exactDiacritic ? 40 : 0);
    pairScore += computeArtistMatchScore(
      item.artistName,
      hyp.artist,
      parsed.featuredArtists,
      rawFullTitle,
    );

    if (pairScore > bestPairScore) {
      bestPairScore = pairScore;
    }
  }

  if (!passedTitleGate) {
    return -1000;
  }

  let totalScore = bestPairScore;

  // Duration proximity scoring
  if (
    targetDurationSec &&
    targetDurationSec > 0 &&
    typeof item.duration === 'number' &&
    Number.isFinite(item.duration) &&
    item.duration > 0
  ) {
    const diff = Math.abs(item.duration - targetDurationSec);
    if (diff <= 3) {
      totalScore += 180;
    } else if (diff <= 5) {
      totalScore += 150;
    } else if (diff <= 15) {
      totalScore += 75;
    } else if (diff <= 30) {
      totalScore -= 20;
    } else {
      totalScore -= Math.min(300, Math.round((diff - 25) * 5.5));
    }
  }

  // Quality preference: synced LRC over plain lyrics
  totalScore += hasSynced ? 150 : 35;

  // Reject weak / mismatched candidates below confidence floor
  if (totalScore < 380) {
    return -1000;
  }

  return Math.round(totalScore);
}

function toCandidateOption(
  item: LrclibSearchItem,
  fallbackId: number,
): LyricsCandidateOption | null {
  const trackName = (item.trackName ?? item.name ?? '').trim();
  if (!trackName) return null;
  const artistName = (item.artistName ?? 'Unknown Artist').trim();
  const durationSec =
    typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 0
      ? Math.round(item.duration)
      : null;

  if (typeof item.syncedLyrics === 'string') {
    const syncedLines = parseLrcLyrics(item.syncedLyrics);
    if (syncedLines.length > 0) {
      return {
        id: typeof item.id === 'number' ? item.id : fallbackId,
        mode: 'synced',
        trackName,
        artistName,
        durationSec,
        lines: syncedLines,
        plainLines: syncedLines.map((l) => l.text),
      };
    }
  }

  if (typeof item.plainLyrics === 'string') {
    const plainLines = parsePlainLyrics(item.plainLyrics);
    if (plainLines.length > 0) {
      return {
        id: typeof item.id === 'number' ? item.id : fallbackId,
        mode: 'plain',
        trackName,
        artistName,
        durationSec,
        lines: plainLines.map((text) => ({ timeSec: 0, text })),
        plainLines,
      };
    }
  }

  return null;
}

export class LyricsService {
  private readonly cache = new Map<string, CacheEntry>();

  clearCache(): void {
    this.cache.clear();
  }

  private getCached(key: string): LyricsLookupResult | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }

  private setCached(key: string, value: LyricsLookupResult): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  async getLyrics(params: {
    title: string;
    artist?: string | null;
    durationSec?: number;
    customQuery?: string;
  }): Promise<LyricsLookupResult> {
    const manualQuery = params.customQuery?.trim();
    const parsed = manualQuery
      ? parseTrackQuery(manualQuery, undefined)
      : parseTrackQuery(params.title, params.artist);

    const searchQueries = manualQuery
      ? [cleanSegment(manualQuery) || manualQuery]
      : parsed.searchQueries;

    if (searchQueries.length === 0) {
      return {
        mode: 'none',
        lines: [],
        plainLines: [],
        trackName: null,
        artistName: null,
        matchedQuery: null,
        candidates: [],
      };
    }

    const durationBucket =
      params.durationSec && params.durationSec > 0
        ? Math.round(params.durationSec / 5) * 5
        : 0;
    const artistKey = (parsed.cleanInputArtist ?? '').toLowerCase();
    const cacheKey = `${searchQueries.join('||').toLowerCase()}::${artistKey}::${durationBucket}`;

    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    let hadSuccessfulHttpResponse = false;
    const collectedPool = new Map<string, { item: LrclibSearchItem; query: string }>();

    const addItemsToPool = (items: LrclibSearchItem[], queryUsed: string) => {
      for (const it of items) {
        const dedupeKey =
          typeof it.id === 'number'
            ? `id:${it.id}`
            : `${(it.trackName ?? it.name ?? '').toLowerCase()}::${(it.artistName ?? '').toLowerCase()}::${Math.round(it.duration ?? 0)}`;
        if (!collectedPool.has(dedupeKey)) {
          collectedPool.set(dedupeKey, { item: it, query: queryUsed });
        }
      }
    };

    // Optional Tier 0: Exact `/api/get` when explicit `artist` + `cleanTitle` + `durationSec` are all known
    if (
      !manualQuery &&
      parsed.cleanInputArtist &&
      !parsed.isGenericArtist &&
      parsed.cleanTitle &&
      params.durationSec &&
      params.durationSec > 0
    ) {
      const exactOutcome = await this.queryLrclibExact({
        trackName: parsed.cleanTitle,
        artistName: parsed.cleanInputArtist,
        durationSec: params.durationSec,
      });
      if (exactOutcome.ok) {
        hadSuccessfulHttpResponse = true;
        addItemsToPool(exactOutcome.items, `${parsed.cleanInputArtist} ${parsed.cleanTitle}`);
      }
    }

    // Search `/api/search` across prioritized normalized queries until confident candidates are found
    for (const query of searchQueries) {
      // Skip extra network queries if we already found a high-confidence synced match (>= 780 pts)
      const existingBest = [...collectedPool.values()].reduce((best, entry) => {
        const s = scoreLyricsCandidate(
          entry.item,
          parsed,
          manualQuery ?? params.title,
          params.durationSec,
        );
        const isSynced =
          typeof entry.item.syncedLyrics === 'string' &&
          parseLrcLyrics(entry.item.syncedLyrics).length > 0;
        return isSynced && s > best ? s : best;
      }, -1000);

      if (existingBest >= 780) {
        break;
      }

      const fetchOutcome = await this.queryLrclibSearch(query);
      if (!fetchOutcome.ok) {
        continue;
      }
      hadSuccessfulHttpResponse = true;
      addItemsToPool(fetchOutcome.items, query);
    }

    const rankedEntries = [...collectedPool.values()]
      .map((entry, idx) => ({
        ...entry,
        score: scoreLyricsCandidate(
          entry.item,
          parsed,
          manualQuery ?? params.title,
          params.durationSec,
        ),
        idx,
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.idx - b.idx);

    const candidateOptions: LyricsCandidateOption[] = [];
    for (let i = 0; i < rankedEntries.length && candidateOptions.length < MAX_RETURNED_CANDIDATES; i++) {
      const opt = toCandidateOption(rankedEntries[i].item, i + 1);
      if (opt) {
        candidateOptions.push(opt);
      }
    }

    if (candidateOptions.length > 0) {
      const winner = candidateOptions[0];
      const winningQuery = rankedEntries[0].query;
      const result: LyricsLookupResult = {
        mode: winner.mode,
        lines: winner.lines,
        plainLines: winner.plainLines,
        trackName: winner.trackName,
        artistName: winner.artistName,
        matchedQuery: winningQuery,
        candidates: candidateOptions,
      };
      this.setCached(cacheKey, result);
      return result;
    }

    const noneResult: LyricsLookupResult = {
      mode: 'none',
      lines: [],
      plainLines: [],
      trackName: null,
      artistName: null,
      matchedQuery: null,
      candidates: [],
    };

    if (hadSuccessfulHttpResponse) {
      this.setCached(cacheKey, noneResult);
    }

    return noneResult;
  }

  private async queryLrclibExact(params: {
    trackName: string;
    artistName: string;
    durationSec: number;
  }): Promise<{ ok: true; items: LrclibSearchItem[] } | { ok: false }> {
    try {
      const qs = new URLSearchParams({
        track_name: params.trackName,
        artist_name: params.artistName,
        duration: String(Math.round(params.durationSec)),
      });
      const res = await fetch(`${LRCLIB_GET_URL}?${qs.toString()}`, {
        method: 'GET',
        headers: {
          'User-Agent': 'VibeRoom/1.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(LRCLIB_TIMEOUT_MS),
      });

      if (res.status === 404) {
        return { ok: true, items: [] };
      }
      if (!res.ok) return { ok: false };

      const data: unknown = await res.json();
      if (Array.isArray(data)) {
        return { ok: true, items: data as LrclibSearchItem[] };
      }
      if (data && typeof data === 'object') {
        const single = data as LrclibSearchItem;
        if (
          typeof single.duration === 'number' &&
          Math.abs(single.duration - params.durationSec) > 12
        ) {
          return { ok: true, items: [] };
        }
        return { ok: true, items: [single] };
      }
      return { ok: false };
    } catch {
      return { ok: false };
    }
  }

  private async queryLrclibSearch(
    query: string,
  ): Promise<{ ok: true; items: LrclibSearchItem[] } | { ok: false }> {
    try {
      const url = `${LRCLIB_SEARCH_URL}?q=${encodeURIComponent(query)}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'VibeRoom/1.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(LRCLIB_TIMEOUT_MS),
      });

      if (!res.ok) return { ok: false };
      const data: unknown = await res.json();
      if (!Array.isArray(data)) return { ok: false };
      return { ok: true, items: data as LrclibSearchItem[] };
    } catch {
      return { ok: false };
    }
  }
}

export const lyricsService = new LyricsService();

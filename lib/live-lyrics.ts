import type { GenreId, LiveMode, LyricsFollowSpeed, LyricLine } from './types';
import { getWordTipForGenre } from '@/constants/genres';

const WORD_RE = /[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu;

type WordPosition = {
  lineIndex: number;
  wordIndex: number;
  text: string;
};

type ParsedLyrics = {
  lyrics: string;
  lines: string[];
  wordsByLine: string[][];
  positions: WordPosition[];
  expectedTokens: string[];
};

const LYRICS_CACHE_MAX = 6;
const lyricsCache: ParsedLyrics[] = [];

export type LiveLyricProgress = {
  activeFlatIndex: number;
  activeLineIndex: number;
  activeWordIndex: number;
  confirmedIndices: Set<number>;
  totalWords: number;
};

function tokenizeWords(text: string): string[] {
  return text.normalize('NFC').toLowerCase().replace(/’/g, "'").match(WORD_RE) || [];
}

function parseLyrics(lyrics: string): ParsedLyrics {
  const cached = lyricsCache.find((entry) => entry.lyrics === lyrics);
  if (cached) {
    return cached;
  }

  const lines = lyrics.split('\n').filter((line) => line.trim().length > 0);
  const wordsByLine = lines.map((line) =>
    line.trim().split(/\s+/)
  );
  const positions: WordPosition[] = [];

  const expectedTokens: string[] = [];
  wordsByLine.forEach((words, lineIndex) => {
    if (/^\[.+\]$/.test(lines[lineIndex].trim())) return;
    words.forEach((word, wordIndex) => {
      for (const token of tokenizeWords(word)) {
        positions.push({ lineIndex, wordIndex, text: word });
        expectedTokens.push(token);
      }
    });
  });

  const parsed: ParsedLyrics = {
    lyrics,
    lines,
    wordsByLine,
    positions,
    expectedTokens,
  };

  lyricsCache.unshift(parsed);
  if (lyricsCache.length > LYRICS_CACHE_MAX) {
    lyricsCache.pop();
  }

  return parsed;
}

function lowerBound(sorted: number[], target: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (sorted[mid] < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function alignWords(expected: string[], spoken: string[]): Set<number> {
  const indicesByToken = new Map<string, number[]>();
  expected.forEach((token, index) => {
    if (!token) {
      return;
    }
    const existing = indicesByToken.get(token);
    if (existing) {
      existing.push(index);
    } else {
      indicesByToken.set(token, [index]);
    }
  });

  const matchedIndices = new Set<number>();
  let expectedCursor = 0;
  for (const token of spoken) {
    const positions = indicesByToken.get(token);
    if (!positions) {
      continue;
    }
    const posIndex = lowerBound(positions, expectedCursor);
    if (posIndex >= positions.length) {
      continue;
    }
    const matched = positions[posIndex];
    matchedIndices.add(matched);
    expectedCursor = matched + 1;
  }

  return matchedIndices;
}

function contiguousPrefixMatches(matchedIndices: Set<number>, totalWords: number): Set<number> {
  const contiguous = new Set<number>();
  for (let index = 0; index < totalWords; index += 1) {
    if (!matchedIndices.has(index)) {
      break;
    }
    contiguous.add(index);
  }
  return contiguous;
}

function toLineWordPosition(flatIndex: number, positions: WordPosition[]): {
  lineIndex: number;
  wordIndex: number;
} {
  if (flatIndex < 0) {
    return { lineIndex: -1, wordIndex: -1 };
  }
  if (positions.length === 0) {
    return { lineIndex: 0, wordIndex: 0 };
  }

  const clamped = Math.max(0, Math.min(flatIndex, positions.length - 1));
  const position = positions[clamped];
  return { lineIndex: position.lineIndex, wordIndex: position.wordIndex };
}

export function getLiveLyricProgress(
  lyrics: string,
  transcript: string,
  liveMode: LiveMode,
  followSpeed: LyricsFollowSpeed = 'normal'
): LiveLyricProgress {
  const parsed = parseLyrics(lyrics);
  const positions = parsed.positions;
  const expectedTokens = parsed.expectedTokens;
  if (expectedTokens.length === 0) {
    return {
      activeFlatIndex: -1,
      activeLineIndex: -1,
      activeWordIndex: -1,
      confirmedIndices: new Set<number>(),
      totalWords: 0,
    };
  }
  const spokenTokens = tokenizeWords(transcript);
  if (spokenTokens.length === 0) {
    return {
      activeFlatIndex: -1,
      activeLineIndex: -1,
      activeWordIndex: -1,
      confirmedIndices: new Set<number>(),
      totalWords: expectedTokens.length,
    };
  }
  const allMatched = alignWords(expectedTokens, spokenTokens);

  const confirmedIndices =
    liveMode === 'stability'
      ? contiguousPrefixMatches(allMatched, expectedTokens.length)
      : allMatched;

  let activeFlatIndex = 0;
  while (activeFlatIndex < expectedTokens.length && confirmedIndices.has(activeFlatIndex)) {
    activeFlatIndex += 1;
  }

  if (liveMode === 'speed' && followSpeed !== 'slow' && allMatched.size >= 2) {
    let furthestMatched = -1;
    for (const index of allMatched) {
      if (index > furthestMatched) {
        furthestMatched = index;
      }
    }

    if (furthestMatched > activeFlatIndex) {
      const jumpTo = Math.min(furthestMatched + 1, expectedTokens.length - 1);
      if (followSpeed === 'fast') {
        activeFlatIndex = jumpTo;
      } else {
        let missingCount = 0;
        for (let index = activeFlatIndex; index <= furthestMatched; index += 1) {
          if (!allMatched.has(index)) {
            missingCount += 1;
          }
        }
        // Skip ahead only when recognition is mostly continuous.
        if (missingCount <= 3) {
          activeFlatIndex = jumpTo;
        }
      }
    }
  }

  if (activeFlatIndex >= expectedTokens.length) {
    activeFlatIndex = expectedTokens.length - 1;
  }

  const activePosition = toLineWordPosition(activeFlatIndex, positions);

  return {
    activeFlatIndex,
    activeLineIndex: activePosition.lineIndex,
    activeWordIndex: activePosition.wordIndex,
    confirmedIndices,
    totalWords: expectedTokens.length,
  };
}

export function buildLiveLyricLines(params: {
  lyrics: string;
  activeFlatIndex: number;
  confirmedIndices: Set<number>;
  genre?: GenreId;
}): LyricLine[] {
  const { lyrics, activeFlatIndex, confirmedIndices, genre } = params;
  const parsed = parseLyrics(lyrics);
  const lines = parsed.lines;
  let flatIndex = 0;

  return lines.map((line, lineIndex) => {
    const words = parsed.wordsByLine[lineIndex] ??
      line.trim().split(/\s+/);
    return {
      id: `line-${lineIndex}`,
      words: words.map((word, wordIndex) => {
        let state: LyricLine['words'][number]['state'] = 'upcoming';
        const first = flatIndex;
        while (parsed.positions[flatIndex]?.lineIndex === lineIndex &&
               parsed.positions[flatIndex]?.wordIndex === wordIndex) flatIndex++;
        if (flatIndex > first) {
          if (activeFlatIndex >= first && activeFlatIndex < flatIndex &&
              !confirmedIndices.has(activeFlatIndex)) state = 'active';
          else if (Array.from({length: flatIndex - first}, (_, i) => first + i).every(i => confirmedIndices.has(i))) state = 'confirmed';
          else if (activeFlatIndex >= flatIndex) state = 'unclear';
        }

        let hint: string | undefined;
        if (state === 'active') {
          hint = genre ? getWordTipForGenre(word, genre) || undefined : undefined;
        }

        const entry = {
          id: `word-${lineIndex}-${wordIndex}`,
          text: word,
          state,
          hint,
        } satisfies LyricLine['words'][number];

        return entry;
      }),
    };
  });
}

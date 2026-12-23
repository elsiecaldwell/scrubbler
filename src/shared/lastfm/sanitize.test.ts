import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SanitizeRule, SanitizeSettings, TrackNames } from '../types';
import { buildSanitizer, compilePattern, DEFAULT_SETTINGS, isTimeout, previewRule, unsanitized } from './sanitize';

let nextId = 1;
function makeRule(overrides: Partial<SanitizeRule>): SanitizeRule {
  return {
    id: String(nextId++),
    field: 'both',
    pattern: 'x',
    isRegex: false,
    matchCase: false,
    replacement: '',
    enabled: true,
    albumName: null,
    albumArtist: null,
    ...overrides,
  };
}

function names(track: string, album = 'Album', artists = ['Artist']): TrackNames {
  return { track, album, artists };
}

function withRules(...rules: Array<Partial<SanitizeRule>>) {
  return buildSanitizer({ markerChoices: [], rules: rules.map(makeRule) });
}

// Backtracks exponentially on a run of "a" that doesn't end the string
const RUNAWAY = { pattern: '(a+)+$', isRegex: true };
const RUNAWAY_INPUT = `${'a'.repeat(60)}!`;

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

describe('built-in markers', () => {
  it('strips by default, keeping live on albums only', () => {
    expect(buildSanitizer(DEFAULT_SETTINGS)(names('Song (Live) - 2011 Remaster', 'Album (Live) [Deluxe Edition]')))
      .toEqual({ track: 'Song', album: 'Album (Live)' });
  });

  it('switches one marker off for one field without affecting the rest', () => {
    const sanitize = buildSanitizer({
      markerChoices: [{ marker: 'remaster', field: 'track', enabled: false }],
      rules: [],
    });
    expect(sanitize(names('Song (Remastered) [Mono]', 'Album (Remastered)')))
      .toEqual({ track: 'Song (Remastered)', album: 'Album' });
  });

  it('switches on a marker that is off by default', () => {
    const sanitize = buildSanitizer({ markerChoices: [{ marker: 'live', field: 'album', enabled: true }], rules: [] });
    expect(sanitize(names('Song', 'Album (Live)')).album).toBe('Album');
  });

  it('strips nothing when every marker is off', () => {
    const markerChoices = ['remaster', 'mix', 'edition', 'bonus', 'single', 'live']
      .map((marker) => ({ marker, field: 'track' as const, enabled: false }));
    expect(buildSanitizer({ markerChoices, rules: [] })(names('Song (feat. X) - Live')).track)
      .toBe('Song (feat. X) - Live');
  });

  it('keeps a name that is nothing but a marker', () => {
    expect(buildSanitizer(DEFAULT_SETTINGS)(names('(Live)')).track).toBe('(Live)');
  });
});

describe('custom rules', () => {
  it('treats a plain string literally, in both pattern and replacement', () => {
    expect(withRules({ pattern: 'A.B*', replacement: '$&' })(names('A.B* AxBB')).track).toBe('$& AxBB');
  });

  it('expands capture groups for a regex', () => {
    expect(withRules({ pattern: '^(\\w+) Pt\\. (\\d+)$', isRegex: true, replacement: '$1, Part $2' })(names('Song Pt. 2')).track)
      .toBe('Song, Part 2');
  });

  it('replaces every occurrence, ignoring case unless asked not to', () => {
    expect(withRules({ pattern: 'foo', replacement: 'bar' })(names('Foo foo')).track).toBe('bar bar');
    expect(withRules({ pattern: 'foo', replacement: 'bar', matchCase: true })(names('Foo foo')).track).toBe('Foo bar');
  });

  it('only touches the field it is for', () => {
    const input = names('RVG', 'RVG');
    expect(withRules({ pattern: 'RVG', replacement: 'X', field: 'track' })(input)).toEqual({ track: 'X', album: 'RVG' });
    expect(withRules({ pattern: 'RVG', replacement: 'X', field: 'album' })(input)).toEqual({ track: 'RVG', album: 'X' });
  });

  it('clears up brackets, separators and spaces left by a removal', () => {
    const sanitize = withRules({ pattern: 'RVG Edition' });
    expect(sanitize(names('Song (RVG Edition)')).track).toBe('Song');
    expect(sanitize(names('Song [RVG Edition] Reprise')).track).toBe('Song Reprise');
    expect(sanitize(names('Song - RVG Edition')).track).toBe('Song');
  });

  it('leaves names it does not match exactly as they were', () => {
    expect(withRules({ pattern: 'zzz' })(names('Untitled', '( )')).album).toBe('( )');
  });

  it('is ignored for a name it would empty', () => {
    expect(withRules({ pattern: 'Intro' })(names('Intro')).track).toBe('Intro');
  });

  it('runs after the built-in markers, so it can restore what they strip', () => {
    expect(withRules({ pattern: '^1989$', isRegex: true, replacement: '1989 (Deluxe)' })(names('Song', '1989 (Deluxe Edition)')).album)
      .toBe('1989 (Deluxe)');
  });

  it('does nothing while disabled', () => {
    expect(withRules({ pattern: 'Song', replacement: 'X', enabled: false })(names('Song')).track).toBe('Song');
  });
});

describe('album rules', () => {
  const scoped = { pattern: 'Song', replacement: 'X', albumName: 'Album (Remastered)', albumArtist: 'Artist' };

  it('match on the name Spotify gives the album, not the sanitized one', () => {
    expect(withRules(scoped)(names('Song', 'Album (Remastered)')).track).toBe('X');
    expect(withRules(scoped)(names('Song', 'Album')).track).toBe('Song');
  });

  it('leave another artist\'s album of the same name alone', () => {
    expect(withRules(scoped)(names('Song', 'Album (Remastered)', ['Someone Else'])).track).toBe('Song');
  });

  it('match any credited artist, not just the first', () => {
    expect(withRules(scoped)(names('Song', 'Album (Remastered)', ['Guest', 'Artist'])).track).toBe('X');
  });

  it('match every artist when none is given', () => {
    expect(withRules({ ...scoped, albumArtist: null })(names('Song', 'Album (Remastered)', ['Anyone'])).track).toBe('X');
  });

  it('run after general rules even when added first', () => {
    const sanitize = withRules(
      { pattern: 'B', replacement: 'C', albumName: 'Album' },
      { pattern: 'A', replacement: 'B' },
    );
    expect(sanitize(names('A', 'Album')).track).toBe('C');
  });
});

describe('rules that cannot run', () => {
  it('drops an invalid regex and keeps the others', () => {
    expect(withRules({ pattern: '(', isRegex: true }, { pattern: 'Song', replacement: 'X' })(names('Song')).track).toBe('X');
  });

  it('drops a runaway regex and keeps the others', () => {
    const sanitize = withRules(RUNAWAY, { pattern: '!', replacement: '?' });
    expect(sanitize(names(RUNAWAY_INPUT)).track).toBe(`${'a'.repeat(60)}?`);
    expect(console.warn).toHaveBeenCalledTimes(1);
    sanitize(names(RUNAWAY_INPUT));
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it('reports an invalid regex when compiled directly', () => {
    expect(() => compilePattern(makeRule({ pattern: '(', isRegex: true }))).toThrow(SyntaxError);
  });
});

describe('previewRule', () => {
  const existing = makeRule({ pattern: 'One', replacement: 'Two' });
  const settings: SanitizeSettings = { markerChoices: [], rules: [existing] };

  it('lists only the tracks a new rule changes, on top of the saved rules', () => {
    const effects = previewRule([names('One'), names('Other')], settings, makeRule({ pattern: 'Two', replacement: 'Three' }));
    expect(effects.map((e) => [e.before.track, e.after.track])).toEqual([['Two', 'Three']]);
  });

  it('compares an edited rule against not having it', () => {
    const effects = previewRule([names('One')], settings, { ...existing, replacement: 'Four' });
    expect(effects.map((e) => [e.before.track, e.after.track])).toEqual([['One', 'Four']]);
  });

  it('previews a disabled rule as if it were on', () => {
    expect(previewRule([names('One')], settings, { ...existing, enabled: false })).toHaveLength(1);
  });

  it('throws a recognisable timeout for a runaway regex', () => {
    let caught: unknown;
    try { previewRule([names(RUNAWAY_INPUT)], settings, makeRule(RUNAWAY)); } catch (err) { caught = err; }
    expect(isTimeout(caught)).toBe(true);
  });
});

describe('unsanitized', () => {
  it('passes names through', () => {
    expect(unsanitized(names('Song (Remastered)', 'Album (Deluxe)'))).toEqual({ track: 'Song (Remastered)', album: 'Album (Deluxe)' });
  });
});

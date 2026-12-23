import vm from 'vm';
import type { SanitizeField, SanitizeRule, SanitizeRuleInput, SanitizeSettings, TrackNames } from '../types';
import { cleaner, MARKERS } from './clean';

export interface SanitizedNames {
  track: string;
  album: string;
}

export type Sanitizer = (names: TrackNames) => SanitizedNames;

/** Passes names through untouched, for when sanitizing is switched off. */
export const unsanitized: Sanitizer = ({ track, album }) => ({ track, album });

export const DEFAULT_SETTINGS: SanitizeSettings = { markerChoices: [], rules: [] };

const RULE_TIMEOUT_MS = 100;
const PREVIEW_TIMEOUT_MS = 2000;

const boundedCall = new vm.Script('fn()');

/** A user's regex can backtrack forever, and a vm timeout is the only thing that interrupts one. */
function runBounded<T>(fn: () => T, timeoutMs: number): T {
  return boundedCall.runInNewContext({ fn }, { timeout: timeoutMs }) as T;
}

export function isTimeout(err: unknown): boolean {
  return (err as { code?: string }).code === 'ERR_SCRIPT_EXECUTION_TIMEOUT';
}

/** The built-in markers, each with whether this user has it on for tracks and albums. */
export function resolveMarkers(settings: SanitizeSettings) {
  const isOn = (key: string, field: SanitizeField, fallback: boolean) =>
    settings.markerChoices.find((c) => c.marker === key && c.field === field)?.enabled ?? fallback;
  return MARKERS.map((marker) => ({
    ...marker,
    track: isOn(marker.key, 'track', marker.defaults.track),
    album: isOn(marker.key, 'album', marker.defaults.album),
  }));
}

/** Throws a SyntaxError when the rule's regex is invalid. */
export function compilePattern(rule: SanitizeRuleInput): RegExp {
  const source = rule.isRegex ? rule.pattern : rule.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(source, rule.matchCase ? 'g' : 'gi');
}

/** Clear up what removing text from the middle of a name leaves behind. */
function tidy(s: string): string {
  return s
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^\s*[-–]\s+|\s+[-–]\s*$/g, '')
    .trim();
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function appliesTo(rule: SanitizeRule, names: TrackNames): boolean {
  if (rule.albumName === null) return true;
  if (!sameName(rule.albumName, names.album)) return false;
  const { albumArtist } = rule;
  return albumArtist === null || names.artists.some((artist) => sameName(artist, albumArtist));
}

function compileRule(rule: SanitizeRule): (names: SanitizedNames) => SanitizedNames {
  const regex = compilePattern(rule);
  const replace = (s: string) => {
    const replaced = rule.isRegex
      ? s.replace(regex, rule.replacement)
      : s.replace(regex, () => rule.replacement); // keeps a "$" literal
    // Last.fm rejects an empty name, so a rule that would leave one is ignored
    return replaced === s ? s : tidy(replaced) || s;
  };
  return ({ track, album }) => ({
    track: rule.field === 'album' ? track : replace(track),
    album: rule.field === 'track' ? album : replace(album),
  });
}

/**
 * Build a sanitizer from a user's settings: built-in markers first, then their
 * general rules, then rules for the album, so the most specific has the last word.
 *
 * It never throws. A play is only auto-scrobbled once, so a rule that is invalid
 * or too slow is dropped rather than losing the scrobble.
 */
export function buildSanitizer(settings: SanitizeSettings, { bounded = true } = {}): Sanitizer {
  const markers = resolveMarkers(settings);
  const cleanTrack = cleaner(markers.filter((m) => m.track));
  const cleanAlbum = cleaner(markers.filter((m) => m.album));

  const enabled = settings.rules.filter((r) => r.enabled);
  const ordered = [
    ...enabled.filter((r) => r.albumName === null),
    ...enabled.filter((r) => r.albumName !== null),
  ];

  const active = new Map<SanitizeRule, (names: SanitizedNames) => SanitizedNames>();
  for (const rule of ordered) {
    try {
      active.set(rule, compileRule(rule));
    } catch (err) {
      console.warn(`[sanitize] Ignoring rule ${rule.id}: ${(err as Error).message}`);
    }
  }

  return (names) => {
    let result: SanitizedNames = {
      track: cleanTrack(names.track) || names.track,
      album: cleanAlbum(names.album) || names.album,
    };
    for (const [rule, apply] of active) {
      if (!appliesTo(rule, names)) continue;
      const current = result;
      if (!bounded) {
        result = apply(current);
        continue;
      }
      try {
        result = runBounded(() => apply(current), RULE_TIMEOUT_MS);
      } catch (err) {
        active.delete(rule);
        console.warn(`[sanitize] Ignoring rule ${rule.id}: ${(err as Error).message}`);
      }
    }
    return result;
  };
}

export interface RuleEffect {
  names: TrackNames;
  before: SanitizedNames;
  after: SanitizedNames;
}

/**
 * The tracks whose sanitized names a new or edited rule would change. Throws when
 * the regex is invalid, or (see isTimeout) when it is too slow. The whole run is
 * bounded at once, since a separate timeout per track adds up over a long history.
 */
export function previewRule(tracks: TrackNames[], settings: SanitizeSettings, draft: SanitizeRule): RuleEffect[] {
  compilePattern(draft);
  const rule = { ...draft, enabled: true };
  const isEdit = settings.rules.some((r) => r.id === rule.id);
  const others = settings.rules.filter((r) => r.id !== rule.id);
  const withRule = isEdit ? settings.rules.map((r) => (r.id === rule.id ? rule : r)) : [...others, rule];

  const without = buildSanitizer({ ...settings, rules: others }, { bounded: false });
  const using = buildSanitizer({ ...settings, rules: withRule }, { bounded: false });
  return runBounded(
    () => tracks
      .map((names) => ({ names, before: without(names), after: using(names) }))
      .filter(({ before, after }) => before.track !== after.track || before.album !== after.album),
    PREVIEW_TIMEOUT_MS,
  );
}

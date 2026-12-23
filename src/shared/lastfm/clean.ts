import type { SanitizeField } from '../types';

export interface Marker {
  key: string;
  label: string;
  example: string;
  pattern: string;
  defaults: Record<SanitizeField, boolean>;
}

const EVERYWHERE = { track: true, album: true };

export const MARKERS: Marker[] = [
  {
    key: 'remaster',
    label: 'Remasters',
    example: 'Song - 2011 Remaster',
    pattern: 'remaster(?:ed|ing)?',
    defaults: EVERYWHERE,
  },
  {
    key: 'mix',
    label: 'Stereo and mono mixes',
    example: 'Song (Stereo Mix)',
    pattern: 'stereo(?:\\s+(?:mix|version))?|mono(?:\\s+mix)?',
    defaults: EVERYWHERE,
  },
  {
    key: 'edition',
    label: 'Deluxe, special, expanded and anniversary editions',
    example: 'Album (Deluxe Edition)',
    pattern: 'deluxe(?:\\s+edition)?|special\\s+edition|anniversary(?:\\s+edition)?|expanded(?:\\s+edition)?',
    defaults: EVERYWHERE,
  },
  {
    key: 'bonus',
    label: 'Bonus tracks',
    example: 'Song (Bonus Track)',
    pattern: 'bonus\\s+track(?:\\s+version)?',
    defaults: EVERYWHERE,
  },
  {
    key: 'single',
    label: 'Single and radio versions',
    example: 'Song - Radio Edit',
    pattern: 'radio\\s+edit|single\\s+(?:version|edit|mix)',
    defaults: EVERYWHERE,
  },
  {
    key: 'live',
    label: 'Live recordings',
    example: 'Song (Live at Wembley)',
    pattern: 'live',
    // A live track is the same song, but a live album is a different release from the studio one
    defaults: { track: true, album: false },
  },
];

// Words in a metadata segment may be joined by list punctuation as well as spaces, as in "Remastered 1999/RVG Edition"
const JOINER = '(?:\\s*[/&,+]\\s*|\\s+)';

/** Build a function that strips the given markers from a name. */
export function cleaner(markers: Marker[]): (s: string) => string {
  // An empty alternation would match everything
  if (markers.length === 0) return (s) => s.trim();
  const keywords = markers.map((m) => m.pattern).join('|');
  const paren = new RegExp(`\\s*\\([^)]*\\b(?:${keywords})\\b[^)]*\\)`, 'gi');
  const bracket = new RegExp(`\\s*\\[[^\\]]*\\b(?:${keywords})\\b[^\\]]*\\]`, 'gi');
  const metadataSegment = new RegExp(`^(?:.*${JOINER})?(?:${keywords})(?:${JOINER}(?:\\d{4}|\\w+))*\\s*$`, 'i');

  return (s) => {
    let out = s.replace(paren, '').replace(bracket, '');
    // A trailing segment can be a real subtitle, so stop at the first that isn't metadata.
    for (let sep = lastSeparator(out); sep !== null; sep = lastSeparator(out)) {
      if (!metadataSegment.test(out.slice(sep.end))) break;
      out = out.slice(0, sep.start);
    }
    return out.trim();
  };
}

/** Strip release metadata from a track title, using the default markers whatever the user has chosen. */
export const cleanName = cleaner(MARKERS.filter((m) => m.defaults.track));

function lastSeparator(s: string): { start: number; end: number } | null {
  const separator = /\s+[-–]\s+/g;
  let last: { start: number; end: number } | null = null;
  for (let m = separator.exec(s); m !== null; m = separator.exec(s)) {
    last = { start: m.index, end: m.index + m[0].length };
  }
  return last;
}

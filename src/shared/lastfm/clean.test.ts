import { describe, expect, it } from 'vitest';
import { cleaner, cleanName, MARKERS } from './clean';

const cleanAlbumName = cleaner(MARKERS.filter((m) => m.defaults.album));

describe('cleanName', () => {
  describe('pass-throughs', () => {
    it('returns a plain title unchanged', () => {
      expect(cleanName('Song')).toBe('Song');
    });

    it('returns an empty string unchanged', () => {
      expect(cleanName('')).toBe('');
    });

    it('preserves internal hyphens in a single word', () => {
      expect(cleanName('Self-Aware')).toBe('Self-Aware');
    });

    it('preserves hyphenated words inside a longer title', () => {
      expect(cleanName('Happy-Go-Lucky Anthem')).toBe('Happy-Go-Lucky Anthem');
    });

    it('leaves a hyphen with no surrounding whitespace alone', () => {
      expect(cleanName('Merry-Go-Round')).toBe('Merry-Go-Round');
    });
  });

  describe('parenthetical metadata', () => {
    it('strips (Remastered)', () => {
      expect(cleanName('Song (Remastered)')).toBe('Song');
    });

    it('strips (Remastered 2009)', () => {
      expect(cleanName('Song (Remastered 2009)')).toBe('Song');
    });

    it('strips (2007 Remastered Version)', () => {
      expect(cleanName('Song (2007 Remastered Version)')).toBe('Song');
    });

    it('strips (Live at Wembley)', () => {
      expect(cleanName('Song (Live at Wembley)')).toBe('Song');
    });

    it('strips (Bonus Track Version)', () => {
      expect(cleanName('Song (Bonus Track Version)')).toBe('Song');
    });

    it('strips (Deluxe Edition) from an album', () => {
      expect(cleanName('The Album (Deluxe Edition)')).toBe('The Album');
    });
  });

  describe('bracketed metadata', () => {
    it('strips [Live]', () => {
      expect(cleanName('Song [Live]')).toBe('Song');
    });

    it('strips [Deluxe Edition]', () => {
      expect(cleanName('The Album [Deluxe Edition]')).toBe('The Album');
    });
  });

  describe('trailing dash metadata', () => {
    it('strips " - Live"', () => {
      expect(cleanName('Song - Live')).toBe('Song');
    });

    it('strips " - 2007 Remastered Version"', () => {
      expect(cleanName('Song - 2007 Remastered Version')).toBe('Song');
    });

    it('strips " - Single Version"', () => {
      expect(cleanName('Song - Single Version')).toBe('Song');
    });

    it('strips an en-dash separator', () => {
      expect(cleanName('Song – Remastered')).toBe('Song');
    });

    it('strips a segment whose words are joined by a slash', () => {
      expect(cleanName('Hub-Tones - Remastered 1999/Rudy Van Gelder Edition')).toBe('Hub-Tones');
      expect(cleanName('Song - Rudy Van Gelder Edition/Remastered 1999')).toBe('Song');
    });

    it('strips a segment whose words are joined by an ampersand or comma', () => {
      expect(cleanName('Song - 2015 Remaster & Expanded')).toBe('Song');
      expect(cleanName('Song - Remastered 2009, Mono')).toBe('Song');
    });

    it('keeps a slashed subtitle with no metadata keyword', () => {
      expect(cleanName('Song - Either/Or')).toBe('Song - Either/Or');
    });
  });

  describe('regression: commit 0325656 — preserve internal hyphens', () => {
    it('does not strip after a hyphenated word', () => {
      expect(cleanName('Self-Aware Song')).toBe('Self-Aware Song');
    });

    it('does not strip after an X-Ray style word', () => {
      expect(cleanName('X-Ray Eyes')).toBe('X-Ray Eyes');
    });

    it('still strips trailing metadata on a title containing a hyphenated word', () => {
      expect(cleanName('Self-Aware Song - Remastered')).toBe('Self-Aware Song');
    });

    it('does not swallow a hyphenated word when a trailing keyword follows a dash', () => {
      expect(cleanName('X-Ray - Live')).toBe('X-Ray');
    });
  });

  describe('subtitles before trailing metadata', () => {
    it('strips only the metadata segment, keeping the subtitle', () => {
      expect(cleanName('A Love Supreme, Pt. I – Acknowledgement - Live')).toBe(
        'A Love Supreme, Pt. I – Acknowledgement',
      );
    });

    it('keeps a subtitle that is not metadata', () => {
      expect(cleanName('Song - Acknowledgement')).toBe('Song - Acknowledgement');
    });

    it('strips consecutive metadata segments back to the subtitle', () => {
      expect(cleanName('Song - Acknowledgement - Live - Remastered 2011')).toBe(
        'Song - Acknowledgement',
      );
    });

    it('stops at the first non-metadata segment from the end', () => {
      expect(cleanName('Song - Live - Acknowledgement')).toBe('Song - Live - Acknowledgement');
    });
  });

  describe('multiple metadata markers', () => {
    it('strips both parenthetical and bracketed metadata', () => {
      expect(cleanName('Song (Remastered) [Bonus Track]')).toBe('Song');
    });
  });

  describe('case insensitivity', () => {
    it('strips (REMASTERED)', () => {
      expect(cleanName('Song (REMASTERED)')).toBe('Song');
    });

    it('strips " - LIVE"', () => {
      expect(cleanName('Song - LIVE')).toBe('Song');
    });
  });

  describe('whitespace handling', () => {
    it('trims trailing whitespace after removing metadata', () => {
      expect(cleanName('Song (Remastered)   ')).toBe('Song');
    });
  });
});

describe('default album markers', () => {
  it('keeps a live marker, since a live album is a distinct release', () => {
    expect(cleanAlbumName('Vespertine (Live)')).toBe('Vespertine (Live)');
    expect(cleanAlbumName('Homogenic - Live')).toBe('Homogenic - Live');
    expect(cleanAlbumName('Debut [Live at Royal Albert Hall]')).toBe('Debut [Live at Royal Albert Hall]');
  });

  it('strips edition markers', () => {
    expect(cleanAlbumName('Homogenic (Remastered)')).toBe('Homogenic');
    expect(cleanAlbumName('Post (Deluxe Edition)')).toBe('Post');
    expect(cleanAlbumName('Debut - 30th Anniversary Edition')).toBe('Debut');
    expect(cleanAlbumName('Hub-Tones - Remastered 1999/Rudy Van Gelder Edition')).toBe('Hub-Tones');
  });

  it('strips an edition marker from a live album without touching the live one', () => {
    expect(cleanAlbumName('Vespertine (Live) [Remastered]')).toBe('Vespertine (Live)');
  });

  it('still lets the track cleaner strip live', () => {
    expect(cleanName('Pluto - Live')).toBe('Pluto');
    expect(cleanName('Vespertine (Live)')).toBe('Vespertine');
  });
});

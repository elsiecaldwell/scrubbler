-- How a user has customised tag sanitizing. Keyed by Spotify user rather than
-- stored on lastfm_sessions, whose rows are deleted on disconnect.

-- Built-in markers the user has switched on or off. Anything absent uses the
-- default in code, so a marker added later starts at its default for everyone.
CREATE TABLE IF NOT EXISTS sanitize_marker_choices (
  spotify_user_id TEXT    NOT NULL,
  marker          TEXT    NOT NULL,
  field           TEXT    NOT NULL CHECK (field IN ('track', 'album')),
  enabled         BOOLEAN NOT NULL,
  PRIMARY KEY (spotify_user_id, marker, field)
);

-- The user's own replacements, applied in id order.
CREATE TABLE IF NOT EXISTS sanitize_rules (
  id              BIGSERIAL   PRIMARY KEY,
  spotify_user_id TEXT        NOT NULL,
  field           TEXT        NOT NULL CHECK (field IN ('track', 'album', 'both')),
  pattern         TEXT        NOT NULL CHECK (pattern <> ''),
  is_regex        BOOLEAN     NOT NULL DEFAULT FALSE,
  match_case      BOOLEAN     NOT NULL DEFAULT FALSE,
  replacement     TEXT        NOT NULL DEFAULT '',
  enabled         BOOLEAN     NOT NULL DEFAULT TRUE,

  -- NULL album_name applies everywhere; NULL album_artist means any artist.
  -- Names rather than a Spotify album ID: that is how Last.fm identifies an
  -- album, and one album can have several Spotify IDs.
  album_name      TEXT,
  album_artist    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT sanitize_rules_artist_needs_album
    CHECK (album_artist IS NULL OR album_name IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS sanitize_rules_user_idx
  ON sanitize_rules (spotify_user_id);

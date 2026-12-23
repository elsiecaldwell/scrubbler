import { getPool } from '../db';
import type { MarkerChoice, SanitizeRule, SanitizeRuleInput, SanitizeSettings } from '../types';

function rowToRule(row: Record<string, unknown>): SanitizeRule {
  return {
    id: String(row.id),
    field: row.field as SanitizeRule['field'],
    pattern: row.pattern as string,
    isRegex: row.is_regex as boolean,
    matchCase: row.match_case as boolean,
    replacement: row.replacement as string,
    enabled: row.enabled as boolean,
    albumName: row.album_name as string | null,
    albumArtist: row.album_artist as string | null,
  };
}

function ruleValues(rule: SanitizeRuleInput): unknown[] {
  return [
    rule.field,
    rule.pattern,
    rule.isRegex,
    rule.matchCase,
    rule.replacement,
    rule.enabled,
    rule.albumName,
    rule.albumArtist,
  ];
}

export async function getSettings(spotifyUserId: string): Promise<SanitizeSettings> {
  const pool = getPool();
  const [choices, rules] = await Promise.all([
    pool.query(
      'SELECT marker, field, enabled FROM sanitize_marker_choices WHERE spotify_user_id = $1',
      [spotifyUserId],
    ),
    pool.query('SELECT * FROM sanitize_rules WHERE spotify_user_id = $1 ORDER BY id', [spotifyUserId]),
  ]);
  return {
    markerChoices: choices.rows as MarkerChoice[],
    rules: rules.rows.map(rowToRule),
  };
}

export async function setMarkerChoice(spotifyUserId: string, choice: MarkerChoice): Promise<void> {
  const pool = getPool();
  await pool.query(
    `INSERT INTO sanitize_marker_choices (spotify_user_id, marker, field, enabled)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (spotify_user_id, marker, field) DO UPDATE SET enabled = EXCLUDED.enabled`,
    [spotifyUserId, choice.marker, choice.field, choice.enabled],
  );
}

export async function createRule(spotifyUserId: string, rule: SanitizeRuleInput): Promise<SanitizeRule> {
  const pool = getPool();
  const result = await pool.query(
    `INSERT INTO sanitize_rules
       (spotify_user_id, field, pattern, is_regex, match_case, replacement, enabled, album_name, album_artist)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [spotifyUserId, ...ruleValues(rule)],
  );
  return rowToRule(result.rows[0]);
}

/** Returns null when the user has no rule with that id. */
export async function updateRule(
  spotifyUserId: string,
  id: string,
  rule: SanitizeRuleInput,
): Promise<SanitizeRule | null> {
  const pool = getPool();
  const result = await pool.query(
    `UPDATE sanitize_rules SET
       field = $3, pattern = $4, is_regex = $5, match_case = $6,
       replacement = $7, enabled = $8, album_name = $9, album_artist = $10
     WHERE spotify_user_id = $1 AND id = $2
     RETURNING *`,
    [spotifyUserId, id, ...ruleValues(rule)],
  );
  return result.rows.length > 0 ? rowToRule(result.rows[0]) : null;
}

export async function deleteRule(spotifyUserId: string, id: string): Promise<boolean> {
  const pool = getPool();
  const result = await pool.query(
    'DELETE FROM sanitize_rules WHERE spotify_user_id = $1 AND id = $2',
    [spotifyUserId, id],
  );
  return (result.rowCount ?? 0) > 0;
}

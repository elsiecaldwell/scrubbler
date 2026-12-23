import { Router } from 'express';
import * as historyRepo from '../../shared/repositories/historyRepo';
import * as sanitizeRepo from '../../shared/repositories/sanitizeRepo';
import { MARKERS } from '../../shared/lastfm/clean';
import { compilePattern, isTimeout, previewRule, resolveMarkers } from '../../shared/lastfm/sanitize';
import type { SanitizeRuleInput } from '../../shared/types';

export const sanitizeRouter = Router();

const MAX_TEXT_LENGTH = 500;
const MAX_SAMPLES = 20;
const MAX_ALBUM_SUGGESTIONS = 20;

/** Read a rule from a request body, or return why it can't be used. */
function parseRule(body: unknown): SanitizeRuleInput | string {
  const raw = (body ?? {}) as Record<string, unknown>;
  const { field, pattern, replacement = '', albumName, albumArtist } = raw;

  if (field !== 'track' && field !== 'album' && field !== 'both') return 'field must be track, album or both';
  // Not trimmed: spaces around a pattern or replacement can be deliberate
  if (typeof pattern !== 'string' || pattern === '') return 'Enter some text to find';
  if (typeof replacement !== 'string') return 'replacement must be a string';
  if ([pattern, replacement, albumName, albumArtist].some((v) => typeof v === 'string' && v.length > MAX_TEXT_LENGTH)) {
    return `Rules are limited to ${MAX_TEXT_LENGTH} characters per field`;
  }

  const album = typeof albumName === 'string' ? albumName.trim() : '';
  const artist = typeof albumArtist === 'string' ? albumArtist.trim() : '';
  const rule: SanitizeRuleInput = {
    field,
    pattern,
    isRegex: raw.isRegex === true,
    matchCase: raw.matchCase === true,
    replacement,
    enabled: raw.enabled !== false,
    albumName: album || null,
    albumArtist: (album && artist) || null,
  };

  try {
    compilePattern(rule);
  } catch (err) {
    return (err as Error).message;
  }
  return rule;
}

const isRuleId = (id: unknown): id is string => typeof id === 'string' && /^\d{1,18}$/.test(id);

sanitizeRouter.get('/', async (req, res, next) => {
  try {
    const settings = await sanitizeRepo.getSettings(req.user!.spotifyUserId);
    res.json({
      markers: resolveMarkers(settings).map(({ key, label, example, track, album }) => ({
        key, label, example, track, album,
      })),
      rules: settings.rules,
    });
  } catch (err) { next(err); }
});

sanitizeRouter.post('/markers', async (req, res, next) => {
  try {
    const { marker, field, enabled } = req.body as Record<string, unknown>;
    if (
      !MARKERS.some((m) => m.key === marker)
      || (field !== 'track' && field !== 'album')
      || typeof enabled !== 'boolean'
    ) {
      res.status(400).json({ error: 'Expected a known marker, a field of track or album, and enabled' });
      return;
    }
    await sanitizeRepo.setMarkerChoice(req.user!.spotifyUserId, { marker: marker as string, field, enabled });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

sanitizeRouter.get('/albums', async (req, res, next) => {
  try {
    const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const items = await historyRepo.searchPlayedAlbums(req.user!.spotifyUserId, search, MAX_ALBUM_SUGGESTIONS);
    res.json({ items });
  } catch (err) { next(err); }
});

// Shows what a rule would change across the user's history, without saving it
sanitizeRouter.post('/test', async (req, res, next) => {
  try {
    const rule = parseRule(req.body);
    if (typeof rule === 'string') {
      res.status(400).json({ error: rule });
      return;
    }
    const { spotifyUserId } = req.user!;
    const { id } = req.body as { id?: unknown };
    const [settings, tracks] = await Promise.all([
      sanitizeRepo.getSettings(spotifyUserId),
      historyRepo.getPlayedTrackNames(spotifyUserId),
    ]);
    const effects = previewRule(tracks, settings, { ...rule, id: isRuleId(id) ? id : 'draft' });
    res.json({
      changed: effects.length,
      samples: effects.slice(0, MAX_SAMPLES).map(({ names, before, after }) => ({
        artist: names.artists.join(', '), before, after,
      })),
    });
  } catch (err) {
    if (isTimeout(err)) {
      res.status(400).json({ error: 'This takes too long to run. Try a simpler regex.' });
      return;
    }
    next(err);
  }
});

sanitizeRouter.post('/rules', async (req, res, next) => {
  try {
    const rule = parseRule(req.body);
    if (typeof rule === 'string') {
      res.status(400).json({ error: rule });
      return;
    }
    res.status(201).json({ rule: await sanitizeRepo.createRule(req.user!.spotifyUserId, rule) });
  } catch (err) { next(err); }
});

sanitizeRouter.put('/rules/:id', async (req, res, next) => {
  try {
    const rule = parseRule(req.body);
    if (typeof rule === 'string') {
      res.status(400).json({ error: rule });
      return;
    }
    const updated = isRuleId(req.params.id)
      ? await sanitizeRepo.updateRule(req.user!.spotifyUserId, req.params.id, rule)
      : null;
    if (!updated) {
      res.status(404).json({ error: 'That rule no longer exists' });
      return;
    }
    res.json({ rule: updated });
  } catch (err) { next(err); }
});

sanitizeRouter.delete('/rules/:id', async (req, res, next) => {
  try {
    if (isRuleId(req.params.id)) await sanitizeRepo.deleteRule(req.user!.spotifyUserId, req.params.id);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

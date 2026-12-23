import { Router } from 'express';
import * as tokenRepo from '../../shared/repositories/tokenRepo';
import * as lastfmRepo from '../../shared/repositories/lastfmRepo';
import * as sanitizeRepo from '../../shared/repositories/sanitizeRepo';
import * as lastfmClient from '../../shared/lastfm/client';
import { fetchCurrentlyPlaying } from '../../shared/spotify/client';
import { buildSanitizer, unsanitized } from '../../shared/lastfm/sanitize';
import { buildNowPlayingPayload, spotifyNames } from '../../shared/lastfm/scrobble';

export const nowPlayingRouter = Router();

nowPlayingRouter.get('/', async (req, res, next) => {
  try {
    const { spotifyUserId } = req.user!;
    const [token, session, settings] = await Promise.all([
      tokenRepo.getBySpotifyUserId(spotifyUserId),
      lastfmRepo.getSession(spotifyUserId),
      sanitizeRepo.getSettings(spotifyUserId),
    ]);
    if (!token) { res.json({ isPlaying: false, track: null }); return; }
    const data = await fetchCurrentlyPlaying(token);
    if (!data?.is_playing || !data.item) { res.json({ isPlaying: false, track: null }); return; }
    const t = data.item;
    const cleaned = buildSanitizer(settings)(spotifyNames(t));
    res.json({
      isPlaying: true,
      sanitizeNowPlaying: session?.sanitizeNowPlaying ?? true,
      track: {
        name: t.name,
        artistName: t.artists.map(a => a.name).join(', '),
        albumName: t.album.name,
        cleanedName: cleaned.track,
        cleanedAlbumName: cleaned.album,
        durationMs: t.duration_ms,
        imageUrl: t.album.images[0]?.url ?? null,
        externalUrl: t.external_urls.spotify,
      },
    });
  } catch (err) {
    next(err);
  }
});

nowPlayingRouter.post('/push', async (req, res, next) => {
  try {
    const { spotifyUserId } = req.user!;
    const [token, session, settings] = await Promise.all([
      tokenRepo.getBySpotifyUserId(spotifyUserId),
      lastfmRepo.getSession(spotifyUserId),
      sanitizeRepo.getSettings(spotifyUserId),
    ]);
    if (!token || !session?.nowPlayingEnabled) { res.json({ ok: false }); return; }
    const data = await fetchCurrentlyPlaying(token);
    if (!data?.is_playing || !data.item) { res.json({ ok: false }); return; }
    await lastfmClient.updateNowPlaying(
      buildNowPlayingPayload(data.item, session.sanitizeNowPlaying ? buildSanitizer(settings) : unsanitized),
      session.sessionKey,
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

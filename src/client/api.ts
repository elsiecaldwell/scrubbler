import type { AuthStatus, PollState, LastfmStatus, ToggleState, HistoryItem, NowPlayingData, PreviewItem, LikedSyncStatus, LikedSyncItem, SanitizeSettings, SanitizeRule, SanitizeRuleInput, SanitizeTestResult } from './types';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function checkResponse(res: Response): Promise<void> {
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body.error) message = body.error;
    } catch { /* ignore parse failure */ }
    throw new ApiError(res.status, message);
  }
}

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url);
  await checkResponse(res);
  return res.json();
}

async function send<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    ...(body !== undefined ? {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    } : {}),
  });
  await checkResponse(res);
  const text = await res.text();
  return text ? JSON.parse(text) : (undefined as T);
}

function post<T = void>(url: string, body?: unknown): Promise<T> {
  return send('POST', url, body);
}

export async function getAuthStatus(): Promise<AuthStatus> {
  return get('/auth/status');
}

export async function logout(): Promise<void> {
  await post('/auth/logout');
}

export async function getPollState(): Promise<PollState> {
  return get('/poll');
}

export async function togglePoll(action: 'start' | 'stop'): Promise<void> {
  await post('/poll/' + action);
}

export async function getLastfmStatus(): Promise<LastfmStatus> {
  return get('/lastfm/status');
}

export async function getAutoScrobble(): Promise<ToggleState> {
  return get('/lastfm/auto-scrobble');
}

export async function setAutoScrobble(enabled: boolean): Promise<void> {
  await post('/lastfm/auto-scrobble', { enabled });
}

export async function getSanitizeScrobble(): Promise<ToggleState> {
  return get('/lastfm/sanitize-scrobble');
}

export async function setSanitizeScrobble(enabled: boolean): Promise<void> {
  await post('/lastfm/sanitize-scrobble', { enabled });
}

export async function getNowPlayingEnabled(): Promise<ToggleState> {
  return get('/lastfm/now-playing-enabled');
}

export async function setNowPlayingEnabled(enabled: boolean): Promise<void> {
  await post('/lastfm/now-playing-enabled', { enabled });
}

export async function getSanitizeNowPlaying(): Promise<ToggleState> {
  return get('/lastfm/sanitize-now-playing');
}

export async function setSanitizeNowPlaying(enabled: boolean): Promise<void> {
  await post('/lastfm/sanitize-now-playing', { enabled });
}

export async function disconnectLastfm(): Promise<void> {
  await post('/lastfm/disconnect');
}

export async function getNowPlaying(): Promise<NowPlayingData> {
  return get('/now-playing');
}

export async function pushNowPlaying(): Promise<void> {
  await post('/now-playing/push');
}

export async function getHistory(limit: number, offset: number): Promise<{ items: HistoryItem[] }> {
  return get(`/history?limit=${limit}&offset=${offset}`);
}

export async function getScrobblePreview(ids: string[]): Promise<{ items: PreviewItem[]; error?: string }> {
  return post('/lastfm/preview', { ids });
}

export interface IgnoredScrobble {
  id: string;
  artist: string;
  track: string;
  reason: string | null;
}

/** A play the server declined to send, which force resubmits. */
export interface SkippedScrobble {
  id: string;
  artist: string;
  track: string;
  reason: string;
}

export async function submitScrobble(
  ids: string[],
  overrides: Record<string, { track: string; album: string }>,
  force = false,
): Promise<{
  ok: boolean;
  scrobbled?: number;
  /** Ids Last.fm accepted — authoritative, unlike the requested ids */
  scrobbledIds?: string[];
  ignored?: IgnoredScrobble[];
  skipped?: SkippedScrobble[];
  error?: string;
}> {
  return post('/lastfm/scrobble', { ids, overrides, force });
}

export async function getLikedSyncStatus(): Promise<LikedSyncStatus> {
  return get('/liked-sync/status');
}

export async function getLikedSyncPending(limit: number, offset: number): Promise<{ items: LikedSyncItem[] }> {
  return get(`/liked-sync/pending?limit=${limit}&offset=${offset}`);
}

export async function scanLovedTracks(limit: number, retryUnmatched = false): Promise<{
  ok: boolean;
  lovedFetched: number;
  lovedNew: number;
  searched: number;
  items: LikedSyncItem[];
  remaining: number;
}> {
  return post('/liked-sync/scan', { limit, retryUnmatched });
}

export async function findMoreCandidates(id: string): Promise<{ item: LikedSyncItem; added: number }> {
  return post('/liked-sync/more', { id });
}

export async function applyLikedSync(
  confirm: Array<{ id: string; spotifyTrackId?: string }>,
  reject: string[],
): Promise<{ ok: boolean; liked: number; rejected: number; failed: Array<{ id: string; reason: string }> }> {
  return post('/liked-sync/apply', { confirm, reject });
}

export async function getSanitizeSettings(): Promise<SanitizeSettings> {
  return get('/sanitize');
}

export async function setSanitizeMarker(marker: string, field: 'track' | 'album', enabled: boolean): Promise<void> {
  await post('/sanitize/markers', { marker, field, enabled });
}

/** Creates the rule, or updates it when it already has an id. */
export async function saveSanitizeRule(rule: SanitizeRuleInput & { id?: string }): Promise<{ rule: SanitizeRule }> {
  return rule.id
    ? send('PUT', `/sanitize/rules/${rule.id}`, rule)
    : post('/sanitize/rules', rule);
}

export async function deleteSanitizeRule(id: string): Promise<void> {
  await send('DELETE', `/sanitize/rules/${id}`);
}

export async function testSanitizeRule(rule: SanitizeRuleInput & { id?: string }): Promise<SanitizeTestResult> {
  return post('/sanitize/test', rule);
}

export async function searchAlbums(search: string): Promise<{ items: Array<{ album: string; artist: string }> }> {
  return get('/sanitize/albums?q=' + encodeURIComponent(search));
}

export async function proxySpotifyRequest(endpoint: string, query?: string): Promise<{ status: number; data: unknown }> {
  const params = new URLSearchParams(query || '');
  params.set('endpoint', endpoint);
  return get('/explorer/proxy?' + params.toString());
}

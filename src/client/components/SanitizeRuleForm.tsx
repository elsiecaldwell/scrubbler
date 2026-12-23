import { useState, useEffect } from 'preact/hooks';
import * as api from '../api';
import type { SanitizeRule, SanitizeRuleInput, SanitizeTestResult } from '../types';

interface SanitizeRuleFormProps {
  /** The rule being edited, or null to add one. */
  rule: SanitizeRule | null;
  onSaved: () => Promise<void>;
  onCancel: () => void;
}

const EMPTY: SanitizeRuleInput = {
  field: 'both',
  pattern: '',
  isRegex: false,
  matchCase: false,
  replacement: '',
  enabled: true,
  albumName: null,
  albumArtist: null,
};

const TYPING_DELAY_MS = 300;

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function SanitizeRuleForm({ rule, onSaved, onCancel }: SanitizeRuleFormProps) {
  const [draft, setDraft] = useState<SanitizeRuleInput & { id?: string }>(rule ?? EMPTY);
  const [oneAlbum, setOneAlbum] = useState(rule?.albumName != null);
  const [suggestions, setSuggestions] = useState<Array<{ album: string; artist: string }>>([]);
  const [albumFocused, setAlbumFocused] = useState(false);
  const [test, setTest] = useState<SanitizeTestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const effective = {
    ...draft,
    enabled: rule?.enabled ?? true, // can be toggled in the table while this form is open
    ...(oneAlbum ? {} : { albumName: null, albumArtist: null }),
  };
  const missingAlbum = oneAlbum && !draft.albumName?.trim();
  const ready = draft.pattern !== '' && !missingAlbum;

  function update(changes: Partial<SanitizeRuleInput>) {
    setDraft((prev) => ({ ...prev, ...changes }));
    setSaveError(null);
  }

  useEffect(() => {
    setTest(null);
    setTestError(null);
    if (!ready) return;
    let stale = false;
    const timer = setTimeout(() => {
      api.testSanitizeRule(effective)
        .then((result) => { if (!stale) setTest(result); })
        .catch((err) => { if (!stale) setTestError(message(err)); });
    }, TYPING_DELAY_MS);
    return () => { stale = true; clearTimeout(timer); };
  }, [JSON.stringify(effective), ready]);

  useEffect(() => {
    if (!oneAlbum || !albumFocused) return;
    let stale = false;
    const timer = setTimeout(() => {
      api.searchAlbums(draft.albumName ?? '')
        .then(({ items }) => { if (!stale) setSuggestions(items); })
        .catch(() => { if (!stale) setSuggestions([]); });
    }, TYPING_DELAY_MS);
    return () => { stale = true; clearTimeout(timer); };
  }, [oneAlbum, albumFocused, draft.albumName]);

  async function save(e: Event) {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    try {
      await api.saveSanitizeRule(effective);
    } catch (err) {
      setSaveError(message(err));
      setSaving(false);
      return;
    }
    await onSaved();
  }

  // Leaving the album field for one of its suggestions keeps the list open
  function onAlbumFocusOut(e: FocusEvent) {
    const wrapper = e.currentTarget as HTMLElement;
    if (!wrapper.contains(e.relatedTarget as Node | null)) setAlbumFocused(false);
  }

  return (
    <form class="rule-form" onSubmit={save}>
      <div class="rule-fields">
        <div class="rule-field">
          <label for="rule-pattern">Find</label>
          <input
            id="rule-pattern"
            type="text"
            class="mono"
            value={draft.pattern}
            autocomplete="off"
            spellcheck={false}
            onInput={(e) => update({ pattern: e.currentTarget.value })}
          />
          <div class="rule-options">
            <label class="sanitize-check">
              <input
                type="checkbox"
                checked={draft.isRegex}
                onChange={(e) => update({ isRegex: e.currentTarget.checked })}
              />
              Regex
            </label>
            <label class="sanitize-check">
              <input
                type="checkbox"
                checked={draft.matchCase}
                onChange={(e) => update({ matchCase: e.currentTarget.checked })}
              />
              Match case
            </label>
          </div>
        </div>

        <div class="rule-field">
          <label for="rule-replacement">Replace with</label>
          <input
            id="rule-replacement"
            type="text"
            class="mono"
            value={draft.replacement}
            placeholder="Leave empty to remove it"
            autocomplete="off"
            spellcheck={false}
            onInput={(e) => update({ replacement: e.currentTarget.value })}
          />
          {draft.isRegex && <div class="rule-options">Use $1, $2 for captured groups.</div>}
        </div>

        <div class="rule-field">
          <label for="rule-field">In</label>
          <select
            id="rule-field"
            value={draft.field}
            onChange={(e) => update({ field: e.currentTarget.value as SanitizeRuleInput['field'] })}
          >
            <option value="both">Track and album names</option>
            <option value="track">Track names</option>
            <option value="album">Album names</option>
          </select>
        </div>

        <div class="rule-field">
          <label for="rule-scope">On</label>
          <select
            id="rule-scope"
            value={oneAlbum ? 'one' : 'all'}
            onChange={(e) => setOneAlbum(e.currentTarget.value === 'one')}
          >
            <option value="all">All albums</option>
            <option value="one">One album</option>
          </select>
        </div>

        {oneAlbum && (
          <>
            <div class="rule-field" onFocusIn={() => setAlbumFocused(true)} onFocusOut={onAlbumFocusOut}>
              <label for="rule-album">Album, as named in your history</label>
              <input
                id="rule-album"
                type="text"
                value={draft.albumName ?? ''}
                placeholder="Search your history"
                autocomplete="off"
                onInput={(e) => update({ albumName: e.currentTarget.value })}
              />
              {albumFocused && suggestions.length > 0 && (
                // Safari doesn't focus a clicked button, so without this the list closes before the click lands
                <ul class="album-suggestions" onMouseDown={(e) => e.preventDefault()}>
                  {suggestions.map((s) => (
                    <li key={`${s.album}\n${s.artist}`}>
                      <button
                        type="button"
                        onClick={() => {
                          update({ albumName: s.album, albumArtist: s.artist });
                          setAlbumFocused(false);
                        }}
                      >
                        {s.album} <span>{s.artist}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div class="rule-field">
              <label for="rule-artist">Artist</label>
              <input
                id="rule-artist"
                type="text"
                value={draft.albumArtist ?? ''}
                placeholder="Any artist"
                autocomplete="off"
                onInput={(e) => update({ albumArtist: e.currentTarget.value })}
              />
            </div>
          </>
        )}
      </div>

      <div class="rule-preview" aria-live="polite">
        {testError ? (
          <span class="sanitize-error">{testError}</span>
        ) : !ready ? (
          missingAlbum && draft.pattern !== '' ? 'Choose an album to see what this changes.' : 'Enter some text to see what it changes.'
        ) : !test ? (
          'Checking your history…'
        ) : test.changed === 0 ? (
          'Changes nothing in your history so far.'
        ) : (
          <>
            Changes {test.changed} track{test.changed === 1 ? '' : 's'} in your history
            {test.samples.length < test.changed ? `, including the ${test.samples.length} most recent:` : ':'}
            <ul>
              {test.samples.map((s, i) => (
                <li key={i}>
                  <div class="preview-artist">{s.artist}</div>
                  {(['track', 'album'] as const).filter((f) => s.before[f] !== s.after[f]).map((f) => (
                    <div key={f}>
                      {f === 'track' ? 'Track' : 'Album'}: <del>{s.before[f]}</del> → <ins>{s.after[f]}</ins>
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div class="rule-form-actions">
        <button id="save-rule-btn" type="submit" disabled={!ready || saving || testError !== null}>
          {rule ? 'Save changes' : 'Add rule'}
        </button>
        <button type="button" onClick={onCancel}>Cancel</button>
        {saveError && <span class="sanitize-error">{saveError}</span>}
      </div>
    </form>
  );
}

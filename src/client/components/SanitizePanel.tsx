import { useState } from 'preact/hooks';
import * as api from '../api';
import type { SanitizeRule, SanitizeSettings } from '../types';
import { SanitizeRuleForm } from './SanitizeRuleForm';

interface SanitizePanelProps {
  settings: SanitizeSettings | null;
  onChanged: () => Promise<void>;
}

const FIELD_LABELS = { both: 'Tracks and albums', track: 'Tracks', album: 'Albums' };

export function SanitizePanel({ settings, onChanged }: SanitizePanelProps) {
  // A rule id, 'new', or null when no form is open
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      setError(null);
    } catch (err) {
      setError('Could not save: ' + (err instanceof Error ? err.message : String(err)));
    }
    // Also after a failure, so a checkbox goes back to what is stored
    await onChanged();
  }

  function remove(rule: SanitizeRule) {
    if (!window.confirm(`Delete the rule for "${rule.pattern}"?`)) return;
    if (editing === rule.id) setEditing(null);
    run(() => api.deleteSanitizeRule(rule.id));
  }

  async function onSaved() {
    setEditing(null);
    setError(null);
    await onChanged();
  }

  if (!settings) return <p class="sanitize-hint">Loading…</p>;

  // The order they are applied in
  const rules = [
    ...settings.rules.filter((r) => r.albumName === null),
    ...settings.rules.filter((r) => r.albumName !== null),
  ];

  return (
    <div class="sanitize-panel">
      <h3>Tag Sanitizing</h3>
      {error && <p class="sanitize-hint sanitize-error" role="alert">{error}</p>}

      <section class="sanitize-section">
        <h4>Built-in cleanup</h4>
        <p class="sanitize-hint">Removes these from the end of a name, or wherever they appear in brackets.</p>
        <table>
          <thead>
            <tr>
              <th>Remove</th>
              <th>Example</th>
              <th class="toggle-col">Tracks</th>
              <th class="toggle-col">Albums</th>
            </tr>
          </thead>
          <tbody>
            {settings.markers.map((marker) => (
              <tr key={marker.key}>
                <td>{marker.label}</td>
                <td class="sanitize-example">{marker.example}</td>
                {(['track', 'album'] as const).map((field) => (
                  <td key={field} class="toggle-col">
                    <input
                      type="checkbox"
                      aria-label={`${marker.label}: ${FIELD_LABELS[field].toLowerCase()}`}
                      checked={marker[field]}
                      onChange={() => run(() => api.setSanitizeMarker(marker.key, field, !marker[field]))}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section class="sanitize-section">
        <h4>Your rules</h4>
        <p class="sanitize-hint">
          Find and replace text of your own. These run after the built-in cleanup, from top to bottom,
          with rules for a single album last.
        </p>
        {rules.length > 0 && (
          <div class="rule-table">
            <table>
              <thead>
                <tr>
                  <th class="toggle-col">On</th>
                  <th>Find</th>
                  <th>Replace with</th>
                  <th>In</th>
                  <th>On album</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr key={rule.id} class={rule.enabled ? '' : 'rule-off'}>
                    <td class="toggle-col">
                      <input
                        type="checkbox"
                        aria-label={`Use the rule for "${rule.pattern}"`}
                        checked={rule.enabled}
                        onChange={() => run(() => api.saveSanitizeRule({ ...rule, enabled: !rule.enabled }))}
                      />
                    </td>
                    <td>
                      <span class="rule-text">{rule.pattern}</span>
                      {rule.isRegex && <span class="rule-tag">regex</span>}
                      {rule.matchCase && <span class="rule-tag">match case</span>}
                    </td>
                    <td>
                      {rule.replacement
                        ? <span class="rule-text">{rule.replacement}</span>
                        : <span class="rule-nothing">nothing</span>}
                    </td>
                    <td>{FIELD_LABELS[rule.field]}</td>
                    <td>
                      {rule.albumName ?? 'All'}
                      {rule.albumArtist && <span class="rule-tag">{rule.albumArtist}</span>}
                    </td>
                    <td class="rule-actions">
                      <button onClick={() => setEditing(rule.id)}>Edit</button>
                      <button onClick={() => remove(rule)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {editing === null ? (
          <button id="add-rule-btn" onClick={() => setEditing('new')}>Add rule</button>
        ) : (
          <SanitizeRuleForm
            key={editing}
            rule={rules.find((r) => r.id === editing) ?? null}
            onSaved={onSaved}
            onCancel={() => setEditing(null)}
          />
        )}
      </section>
    </div>
  );
}

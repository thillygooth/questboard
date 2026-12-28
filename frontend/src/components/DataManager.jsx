import React, { useMemo, useState } from 'react';
import {
  STATE_SECTIONS, CONFIG_SECTIONS, pickSections, mergeSections,
  resetSections, parseBackupText, defaultStateValues, isPlainObject,
} from '../backup';

const S = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(5,5,18,0.97)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'max(8px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left))', zIndex: 200, fontFamily: 'inherit', touchAction: 'pan-y' },
  card: { background: '#13132a', border: '2px solid #3a3a6e', borderRadius: 4, width: 'min(700px, 100%)', maxHeight: 'calc(100dvh - 16px)', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 8px 40px rgba(0,0,0,0.8)' },
  header: { padding: 'clamp(8px, 1.2vh, 14px) clamp(12px, 1.6vw, 20px)', borderBottom: '1px solid #2a2a4a', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--sp)' },
  title: { color: '#f5c870', fontSize: 'var(--fs-lg)', fontWeight: 'bold', letterSpacing: 1 },
  body: { flex: 1, overflowY: 'auto', overflowX: 'hidden', WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain', touchAction: 'pan-y', padding: 'clamp(10px, 1.4vw, 18px)', color: '#c8d0e0', fontSize: 'var(--fs-sm)' },
  footer: { padding: 'clamp(8px, 1.2vh, 12px) clamp(12px, 1.6vw, 20px)', borderTop: '1px solid #2a2a4a', display: 'flex', flexWrap: 'wrap', gap: 'var(--sp)', justifyContent: 'space-between', alignItems: 'center' },
  btn: { background: '#2a2a4e', border: '1px solid #4a4a7e', color: '#c8d0e0', padding: '7px 14px', cursor: 'pointer', fontSize: 'var(--fs-xs)', letterSpacing: 0.5, minHeight: 'var(--touch-min)', touchAction: 'manipulation' },
  btnPrimary: { background: '#4a3a0a', border: '1px solid #f5c870', color: '#f5c870', padding: '7px 14px', cursor: 'pointer', fontSize: 'var(--fs-xs)', letterSpacing: 0.5, minHeight: 'var(--touch-min)', touchAction: 'manipulation' },
  btnDanger: { background: '#3a1a1a', border: '1px solid #8a3a3a', color: '#c08080', padding: '7px 14px', cursor: 'pointer', fontSize: 'var(--fs-xs)', letterSpacing: 0.5, minHeight: 'var(--touch-min)', touchAction: 'manipulation' },
  textarea: { background: '#0d0d20', border: '1px solid #3a3a6e', color: '#c8d0e0', padding: 8, fontSize: 'var(--fs-xs)', width: '100%', boxSizing: 'border-box', fontFamily: 'monospace', resize: 'vertical', minHeight: 110 },
  section: { marginBottom: 'var(--sp-lg)' },
  label: { color: '#f5c870', fontSize: 'var(--fs-xs)', letterSpacing: 1, marginBottom: 8, display: 'block' },
  hint: { color: '#6a6a8a', fontSize: 'var(--fs-2xs)', lineHeight: 1.5, margin: '4px 0 10px' },
};

function SectionChecks({ defs, selected, onChange, source }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '4px 10px' }}>
      {defs.map(sec => {
        const available = source ? sec.keys.some(k => k in source) : true;
        return (
          <label key={sec.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--fs-xs)', cursor: 'pointer', opacity: available ? 1 : 0.45, minHeight: 'var(--touch-min)' }}>
            <input type="checkbox" checked={selected.has(sec.id)} disabled={!available}
              onChange={() => onChange(prev => { const s = new Set(prev); s.has(sec.id) ? s.delete(sec.id) : s.add(sec.id); return s; })}
              style={{ accentColor: '#f5c870' }} />
            <span>{sec.label}</span>
          </label>
        );
      })}
    </div>
  );
}

export default function DataManager({ state, config, players, initialTab = 'export', onClose, onApply, onAdminAction, showToast }) {
  const [tab, setTab] = useState(initialTab);
  const [exportState, setExportState] = useState(() => new Set(STATE_SECTIONS.map(s => s.id)));
  const [exportConfig, setExportConfig] = useState(() => new Set(CONFIG_SECTIONS.map(s => s.id)));
  const [jsonText, setJsonText] = useState('');
  const [parseError, setParseError] = useState('');
  const [parseWarnings, setParseWarnings] = useState([]);
  const [parsed, setParsed] = useState(null);
  const [importState, setImportState] = useState(new Set());
  const [importConfig, setImportConfig] = useState(new Set());
  const [resetSelected, setResetSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);

  const exportJson = useMemo(() => {
    if (!state || !config) return '';
    return JSON.stringify({
      state: pickSections(state, STATE_SECTIONS, exportState),
      config: pickSections(config, CONFIG_SECTIONS, exportConfig),
      exportedAt: new Date().toISOString(),
      version: 2,
    }, null, 2);
  }, [state, config, exportState, exportConfig]);

  function switchTab(next) {
    if ((next === 'import' || next === 'reset') && onAdminAction) {
      onAdminAction(() => setTab(next));
      return;
    }
    setTab(next);
  }

  function downloadExport() {
    const blob = new Blob([exportJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `questboard-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup downloaded!');
  }

  function copyExport() {
    navigator.clipboard?.writeText(exportJson)
      .then(() => showToast('Backup copied to clipboard!'))
      .catch(() => showToast('Could not copy — select the text above instead'));
  }

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setJsonText(text);
    validateText(text);
    e.target.value = '';
  }

  function validateText(text) {
    try {
      const result = parseBackupText(text);
      setParseError('');
      setParseWarnings([]);
      setParsed(result);
      const stateIds = new Set(STATE_SECTIONS.filter(s => result.state && s.keys.some(k => k in result.state)).map(s => s.id));
      const configIds = new Set(CONFIG_SECTIONS.filter(s => result.config && s.keys.some(k => k in result.config)).map(s => s.id));
      setImportState(stateIds);
      setImportConfig(configIds);
      if (!stateIds.size && !configIds.size) setParseError('No recognised save sections were found in this JSON.');
    } catch (err) {
      setParsed(null);
      setImportState(new Set());
      setImportConfig(new Set());
      setParseError(`Invalid JSON: ${err.message}`);
    }
  }

  async function applyImport() {
    if (!parsed || (importState.size === 0 && importConfig.size === 0)) return;
    const warnings = [];
    const defaults = defaultStateValues(players);
    const nextState = importState.size
      ? mergeSections(state || {}, parsed.state, STATE_SECTIONS, importState, defaults, warnings, 'State')
      : state;
    const nextConfig = importConfig.size
      ? mergeSections(config || {}, parsed.config, CONFIG_SECTIONS, importConfig, config || {}, warnings, 'Config')
      : config;
    if (!confirm(`Import ${importState.size + importConfig.size} selected section(s)? Unselected data stays as it is.`)) return;
    setBusy(true);
    try {
      await onApply({ state: nextState, config: nextConfig });
      setParseWarnings(warnings);
      showToast(warnings.length ? `Imported with ${warnings.length} warning(s)` : 'Selected data imported!');
    } catch (err) {
      setParseError(`Import failed: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function applyReset() {
    if (!resetSelected.size) return;
    const names = STATE_SECTIONS.filter(s => resetSelected.has(s.id)).map(s => s.label).join(', ');
    if (!confirm(`Reset ${names}? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await onApply({ state: resetSections(state, resetSelected, players) });
      showToast('Selected data reset!');
      setResetSelected(new Set());
    } catch (err) {
      showToast(`Reset failed: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  const hasParsedState = parsed?.state && isPlainObject(parsed.state);
  const hasParsedConfig = parsed?.config && isPlainObject(parsed.config);

  return (
    <div style={S.overlay}>
      <div style={S.card}>
        <div style={S.header}>
          <span style={S.title}>💾 SAVE DATA</span>
          <button style={S.btn} onClick={onClose}>✕ Close</button>
        </div>
        <div style={{ display: 'flex', borderBottom: '1px solid #2a2a4a', flexShrink: 0 }}>
          {[
            { id: 'export', label: 'Export' },
            { id: 'import', label: 'Import / Restore' },
            { id: 'reset',  label: 'Selective Reset' },
          ].map(t => (
            <button key={t.id}
              style={{
                flex: 1, padding: '9px 6px', fontSize: 'var(--fs-xs)', cursor: 'pointer', background: tab === t.id ? '#1e1e3e' : 'transparent',
                border: 'none', borderBottom: tab === t.id ? '2px solid #f5c870' : '2px solid transparent',
                color: tab === t.id ? '#f5c870' : '#5a5a8a',
                minHeight: 'var(--touch-min)', touchAction: 'manipulation',
              }}
              onClick={() => switchTab(t.id)}
            >{t.label}</button>
          ))}
        </div>
        <div style={S.body}>
          {tab === 'export' && (
            <div>
              <p style={S.hint}>Pick exactly what to back up. The JSON preview below can also be copied and edited by hand, then restored selectively on the Import tab.</p>
              <div style={S.section}>
                <span style={S.label}>GAME STATE</span>
                <SectionChecks defs={STATE_SECTIONS} source={state} selected={exportState} onChange={setExportState} />
              </div>
              <div style={S.section}>
                <span style={S.label}>CONFIGURATION</span>
                <SectionChecks defs={CONFIG_SECTIONS} source={config} selected={exportConfig} onChange={setExportConfig} />
              </div>
              <textarea style={{ ...S.textarea, minHeight: 160 }} readOnly value={exportJson} />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                <button style={S.btnPrimary} onClick={downloadExport}>⬇ Download backup</button>
                <button style={S.btn} onClick={copyExport}>📋 Copy JSON</button>
              </div>
            </div>
          )}
          {tab === 'import' && (
            <div>
              <p style={S.hint}>Load a backup file or paste/edit JSON below, then choose which sections to merge. Missing or invalid sections are skipped without wiping the rest of your save.</p>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                <input type="file" accept=".json,application/json" onChange={handleFile} style={{ fontSize: 'var(--fs-xs)', color: '#c8d0e0', flex: 1 }} />
              </div>
              <textarea style={S.textarea} value={jsonText} onChange={e => { setJsonText(e.target.value); setParseError(''); setParsed(null); }}
                placeholder="Paste or edit backup JSON here…" />
              {parseError && <div style={{ color: '#e08080', fontSize: 'var(--fs-xs)', marginTop: 8 }}>{parseError}</div>}
              <div style={{ marginTop: 8 }}>
                <button style={S.btn} onClick={() => validateText(jsonText)} disabled={!jsonText.trim()}>✓ Validate JSON</button>
              </div>
              {parsed && (
                <>
                  {hasParsedState && (
                    <div style={S.section}>
                      <span style={S.label}>RESTORE STATE SECTIONS</span>
                      <SectionChecks defs={STATE_SECTIONS} source={parsed.state} selected={importState} onChange={setImportState} />
                    </div>
                  )}
                  {hasParsedConfig && (
                    <div style={S.section}>
                      <span style={S.label}>RESTORE CONFIG SECTIONS</span>
                      <SectionChecks defs={CONFIG_SECTIONS} source={parsed.config} selected={importConfig} onChange={setImportConfig} />
                    </div>
                  )}
                  {parseWarnings.map((w, i) => <div key={i} style={{ color: '#e0b070', fontSize: 'var(--fs-2xs)', marginBottom: 4 }}>⚠ {w}</div>)}
                  <button style={S.btnPrimary} disabled={busy || (importState.size === 0 && importConfig.size === 0)}
                    onClick={applyImport}>
                    {busy ? 'Importing…' : 'Import selected sections'}
                  </button>
                </>
              )}
            </div>
          )}
          {tab === 'reset' && (
            <div>
              <p style={S.hint}>Clear individual parts of the current save while keeping everything else. Select one or more sections below.</p>
              <div style={S.section}>
                <span style={S.label}>DATA TO RESET</span>
                <SectionChecks defs={STATE_SECTIONS} selected={resetSelected} onChange={setResetSelected} />
              </div>
              <button style={S.btnDanger} disabled={busy || !resetSelected.size} onClick={applyReset}>
                {busy ? 'Resetting…' : 'Reset selected data'}
              </button>
            </div>
          )}
        </div>
        <div style={S.footer}>
          <span style={{ color: '#5a5a8a', fontSize: 'var(--fs-2xs)' }}>Unselected sections are never changed</span>
          <span style={{ color: '#5a5a8a', fontSize: 'var(--fs-2xs)' }}>Questboard Save Data</span>
        </div>
      </div>
    </div>
  );
}

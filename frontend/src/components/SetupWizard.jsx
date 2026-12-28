import React, { useState } from 'react';
import { ALL_CHORES, REWARDS, POWER_UPS, DEFAULT_POWER_UP_SETTINGS, TRIGGER_TYPES, DURATION_OPTIONS, CLASSES } from '../data';
import { dateKeyToInputValue, inputValueToDateKey } from '../logic';
import { DEVICE_SCALES, getDeviceScale, saveDeviceScale } from '../deviceScale';
import TileSprite from './TileSprite';

const ICON_CHOICES = [
  '🧹','🧽','🍽️','🛏️','🧺','🌱','🚿','🗑️',
  '🐕','🐱','🍲','🛒','🪣','🧴','🔧','🧼',
  '🪟','🚗','📦','💡','🔑','🪴','🧲','🏠',
  '⭐','🎯','📚','🎮','🎂','🍦','🎬','🎲',
  '🛋️','💎','🌟','🎁','🍕','🏆','🎵','🎀',
];

const PLAYER_COLORS = [
  { color: '#1a3a5c', textColor: '#7ab8f5' },
  { color: '#4a1a2e', textColor: '#f5a0c0' },
  { color: '#1e3a10', textColor: '#8dc447' },
  { color: '#2d1a4a', textColor: '#c4a0f5' },
  { color: '#3a2a0a', textColor: '#f5c870' },
  { color: '#0a3a3a', textColor: '#70f5e8' },
];

const WHO_CYCLE = ['all', 'adults', 'kids'];
const WHO_LABEL = { all: 'everyone', adults: 'adults', kids: 'kids' };

const DAYS_CYCLE = ['both', 'weekday', 'weekend'];
const DAYS_COLOR = { both: '#5a5a8a', weekday: '#7ab8f5', weekend: '#f5c870' };
const DAYS_LABEL = { both: '7d', weekday: 'WD', weekend: 'WE' };
const DAYS_TITLE = { both: 'Every day — tap to limit to weekdays', weekday: 'Weekdays only — tap to limit to weekends', weekend: 'Weekends only — tap to show every day' };

const REWARD_TIERS = [
  { label: 'QUICK', max: 15  },
  { label: 'MID',   max: 30  },
  { label: 'BIG',   max: 65  },
  { label: 'DREAM', max: 999 },
];

const TABS = ['party', 'quests', 'rewards', 'powerups', 'display'];
const TAB_LABELS = { party: 'Party', quests: 'Quests', rewards: 'Rewards', powerups: 'Power-Ups', display: 'Display' };

const UI_SCALES = [
  { id: 'mini',   label: 'Mini',   desc: '100%' },
  { id: 'heroic', label: 'Heroic', desc: '125%' },
  { id: 'epic',   label: 'Epic',   desc: '150%' },
];

function makeNewPlayer(existingPlayers = []) {
  const usedNums = new Set(
    existingPlayers.map(p => parseInt(p.id.replace('player_', ''))).filter(n => !isNaN(n))
  );
  let n = 0;
  while (usedNums.has(n)) n++;
  const colorIdx = n % PLAYER_COLORS.length;
  return {
    id: `player_${n}`,
    name: '',
    mode: 'adults',
    class: CLASSES[n % CLASSES.length].id,
    color: PLAYER_COLORS[colorIdx].color,
    textColor: PLAYER_COLORS[colorIdx].textColor,
  };
}

const S = {
  overlay: {
    position: 'fixed', inset: 0, background: 'rgba(5,5,18,0.97)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    padding: 'max(8px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left))',
    zIndex: 200, fontFamily: 'inherit', touchAction: 'pan-y',
  },
  card: {
    background: '#13132a', border: '2px solid #3a3a6e',
    borderRadius: 4, width: 'min(700px, 100%)',
    maxHeight: 'calc(100dvh - 16px)', display: 'flex', flexDirection: 'column',
    overflow: 'hidden', boxShadow: '0 8px 40px rgba(0,0,0,0.8)',
  },
  header: {
    padding: 'clamp(8px, 1.2vh, 16px) clamp(12px, 1.6vw, 20px) clamp(6px, 1vh, 12px)', borderBottom: '1px solid #2a2a4a',
    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--sp)',
  },
  title: { color: '#f5c870', fontSize: 'var(--fs-lg)', fontWeight: 'bold', letterSpacing: 1 },
  stepIndicator: { color: '#5a5a8a', fontSize: 'var(--fs-xs)' },
  body: {
    flex: 1, overflowY: 'auto', overflowX: 'hidden',
    WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain',
    touchAction: 'pan-y', padding: 'clamp(10px, 1.6vw, 20px)',
  },
  footer: {
    padding: 'clamp(8px, 1.2vh, 12px) clamp(12px, 1.6vw, 20px)', borderTop: '1px solid #2a2a4a',
    display: 'flex', flexWrap: 'wrap', gap: 'var(--sp)', justifyContent: 'space-between', alignItems: 'center',
  },
  btn: {
    background: '#2a2a4e', border: '1px solid #4a4a7e', color: '#c8d0e0',
    padding: '8px 20px', cursor: 'pointer', fontSize: 'var(--fs-sm)', letterSpacing: 1,
    minHeight: 'var(--touch-min)', touchAction: 'manipulation',
  },
  btnPrimary: {
    background: '#4a3a0a', border: '1px solid #f5c870', color: '#f5c870',
    padding: '8px 20px', cursor: 'pointer', fontSize: 'var(--fs-sm)', letterSpacing: 1,
    minHeight: 'var(--touch-min)', touchAction: 'manipulation',
  },
  btnDisabled: {
    background: '#1a1a2e', border: '1px solid #3a3a5e', color: '#4a4a7a',
    padding: '8px 20px', cursor: 'default', fontSize: 'var(--fs-sm)', letterSpacing: 1,
    minHeight: 'var(--touch-min)',
  },
  btnDanger: {
    background: '#3a1a1a', border: '1px solid #8a3a3a', color: '#c08080',
    padding: '8px 20px', cursor: 'pointer', fontSize: 'var(--fs-sm)', letterSpacing: 1,
    minHeight: 'var(--touch-min)', touchAction: 'manipulation',
  },
  input: {
    background: '#0d0d20', border: '1px solid #3a3a6e', color: '#c8d0e0',
    padding: '8px 12px', fontSize: 'var(--fs-md)', width: '100%', boxSizing: 'border-box',
    minHeight: 'var(--touch-min)',
  },
  label: { color: '#8a8aaa', fontSize: 'var(--fs-xs)', marginBottom: 6, display: 'block', letterSpacing: 1 },
  h2: { color: '#c8d0e0', fontSize: 'var(--fs-lg)', margin: '0 0 16px', fontWeight: 'bold' },
  p: { color: '#7a7a9a', fontSize: 'var(--fs-sm)', lineHeight: 1.6, margin: '0 0 16px' },
};

// ── Step 0: Welcome ───────────────────────────────────────────────────────────
function StepWelcome({ onNext }) {
  return (
    <div style={{ textAlign: 'center', padding: '20px 0' }}>
      <div style={{ fontSize: 'var(--fs-2xl)', marginBottom: 8 }}>⚔</div>
      <div style={{ color: '#f5c870', fontSize: 'var(--fs-xl)', fontWeight: 'bold', marginBottom: 8 }}>QUESTBOARD</div>
      <p style={{ ...S.p, maxWidth: 360, margin: '0 auto 24px' }}>
        Turn household chores into a pixel art RPG adventure. Each family member gets a hero and fights a monster every day  -  complete chores to deal damage and earn gold.
      </p>
      <button style={S.btnPrimary} onClick={onNext}>Start Setup →</button>
    </div>
  );
}

// ── Step 1: Player count ──────────────────────────────────────────────────────
function StepPlayerCount({ current, onSelect }) {
  return (
    <div>
      <div style={S.h2}>How many heroes?</div>
      <p style={S.p}>Each player gets their own character, monster, and gold.</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {[1, 2, 3, 4, 5, 6].map(n => (
          <button
            key={n}
            style={{
              ...(n === current ? S.btnPrimary : S.btn),
              flex: '1 1 60px', fontSize: 'var(--fs-xl)', padding: '16px 8px',
            }}
            onClick={() => onSelect(n)}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Shared: player form (wizard + Party tab) ──────────────────────────────────
function PlayerForm({ player, onChange }) {
  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <label style={S.label}>NAME</label>
        <input
          style={S.input}
          placeholder="Enter a name…"
          value={player.name}
          onChange={e => onChange('name', e.target.value)}
          autoFocus
        />
      </div>

      <div style={{ marginBottom: 16 }}>
        <label style={S.label}>DIFFICULTY</label>
        <div style={{ display: 'flex', gap: 8 }}>
          {[
            { val: 'adults', label: 'Hard', desc: 'Adults' },
            { val: 'kids',   label: 'Easy', desc: 'Kids'   },
          ].map(opt => (
            <button
              key={opt.val}
              style={{ ...(player.mode === opt.val ? S.btnPrimary : S.btn), flex: 1, padding: '10px 8px' }}
              onClick={() => onChange('mode', opt.val)}
            >
              <div style={{ fontSize: 'var(--fs-md)', fontWeight: 'bold' }}>{opt.label}</div>
              <div style={{ fontSize: 'var(--fs-2xs)', opacity: 0.7 }}>{opt.desc}</div>
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: 16 }}>
        <label style={S.label}>CLASS</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {CLASSES.map(cls => (
            <button
              key={cls.id}
              style={{
                ...(player.class === cls.id ? S.btnPrimary : S.btn),
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                padding: '10px 12px', gap: 4, flex: '1 1 70px',
              }}
              onClick={() => onChange('class', cls.id)}
            >
              <TileSprite tile={cls.tile} scale={3} />
              <span style={{ fontSize: 'var(--fs-2xs)' }}>{cls.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: 16 }}>
        <label style={S.label}>COLOR</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {PLAYER_COLORS.map((c, i) => (
            <button
              key={i}
              style={{
                width: 'var(--touch-min)', height: 'var(--touch-min)', background: c.color,
                border: player.color === c.color ? `2px solid ${c.textColor}` : '2px solid #3a3a6e',
                cursor: 'pointer', touchAction: 'manipulation',
              }}
              onClick={() => { onChange('color', c.color); onChange('textColor', c.textColor); }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Step 2: Per-player setup (wizard) ─────────────────────────────────────────
function StepPlayerSetup({ player, playerIdx, total, onChange, onNext, onBack, onDone }) {
  const canAdvance = player.name.trim().length > 0;
  return (
    <div>
      <div style={S.h2}>
        Hero {playerIdx + 1} of {total}
        {player.name && <span style={{ color: '#f5c870' }}>  -  {player.name}</span>}
      </div>
      <PlayerForm player={player} onChange={onChange} />
      {!canAdvance && (
        <div style={{ color: '#c05a5a', fontSize: 'var(--fs-xs)', marginTop: 4 }}>Enter a name to continue.</div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
        <button style={S.btn} onClick={onBack}>← Back</button>
        <div style={{ display: 'flex', gap: 8 }}>
          {playerIdx > 0 && playerIdx + 1 < total && (
            <button style={S.btn} onClick={onDone}>Done adding heroes</button>
          )}
          <button
            style={canAdvance ? S.btnPrimary : S.btnDisabled}
            onClick={canAdvance ? onNext : undefined}
          >
            {playerIdx + 1 < total ? 'Next Hero →' : 'Choose Chores →'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Shared: who-toggle button ─────────────────────────────────────────────────
function CycleBtn({ value, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{ background: 'none', border: '1px solid #3a3a5e', color: '#7ab8f5', fontSize: 'var(--fs-2xs)', padding: '2px 6px', cursor: 'pointer', minHeight: 'var(--touch-min)', minWidth: 'calc(var(--touch-min) * 0.8)', touchAction: 'manipulation' }}
    >
      {WHO_LABEL[value]}
    </button>
  );
}

// ── Shared: chore editor (add custom / edit any chore) ────────────────────────
const DAY_NAMES_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DEFAULT_CHORE_FORM = { name: '', icon: '⭐', desc: '', pts: 2, who: 'all', freq: 'daily', mode: 'party', days: 'both', dow: '', dom: '' };

function choreToForm(chore) {
  return {
    name: chore.name ?? '',
    icon: chore.icon ?? '⭐',
    desc: chore.desc ?? '',
    pts: chore.pts ?? 2,
    who: chore.who ?? 'all',
    freq: chore.freq ?? 'daily',
    mode: chore.mode ?? 'party',
    days: chore.days ?? 'both',
    dow: Number.isInteger(chore.dow) ? String(chore.dow) : '',
    dom: Number.isInteger(chore.dom) ? String(chore.dom) : '',
  };
}

function formToChore(form) {
  const clean = {
    name: form.name.trim(),
    icon: form.icon || '⭐',
    desc: (form.desc || '').trim(),
    pts: Number(form.pts) || 2,
    who: form.who || 'all',
    freq: form.freq || 'daily',
    mode: form.mode || 'party',
  };
  if (clean.freq === 'daily') clean.days = form.days || 'both';
  if (clean.freq === 'weekly') clean.dow = form.dow === '' ? null : Number(form.dow);
  if (clean.freq === 'monthly') clean.dom = form.dom === '' ? null : Number(form.dom);
  // Clear scheduling fields that don't belong to the chosen frequency
  if (clean.freq !== 'weekly') clean.dow = null;
  if (clean.freq !== 'monthly') clean.dom = null;
  if (clean.freq !== 'daily') clean.days = 'both';
  return clean;
}

function ChoreEditor({ form, setForm, onSubmit, onCancel, submitLabel = 'Save' }) {
  const [showPicker, setShowPicker] = useState(false);
  const set = (key, val) => setForm(f => ({ ...f, [key]: val }));
  const selectStyle = { ...S.input, flex: 1, minWidth: 0, padding: '6px 8px', fontSize: 'var(--fs-xs)' };

  return (
    <div style={{ background: '#0d0d20', border: '1px solid #3a3a6e', padding: 12, marginBottom: 12 }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <input style={{ ...S.input, flex: 3, padding: '6px 8px', fontSize: 'var(--fs-sm)' }} placeholder="Quest name" value={form.name}
          onChange={e => set('name', e.target.value)} autoFocus />
        <button
          style={{ ...S.btn, fontSize: 'var(--fs-xl)', padding: '4px 10px', minWidth: 48 }}
          onClick={() => setShowPicker(p => !p)}
          title="Pick icon"
        >{form.icon || '❓'}</button>
      </div>
      {showPicker && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8, background: '#080818', padding: 8, border: '1px solid #2a2a4a' }}>
          {ICON_CHOICES.map(ic => (
            <button
              key={ic}
              style={{ background: form.icon === ic ? '#3a3a6e' : 'none', border: '1px solid transparent', fontSize: 'var(--fs-lg)', cursor: 'pointer', padding: 4, borderRadius: 2, width: 'var(--touch-min)', height: 'var(--touch-min)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation' }}
              onClick={() => { set('icon', ic); setShowPicker(false); }}
            >{ic}</button>
          ))}
        </div>
      )}
      <input style={{ ...S.input, padding: '6px 8px', fontSize: 'var(--fs-xs)', marginBottom: 8 }}
        placeholder="Description (optional — shown on the quest card)"
        value={form.desc ?? ''} onChange={e => set('desc', e.target.value)} />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        <select style={selectStyle} value={form.pts} onChange={e => set('pts', +e.target.value)}>
          {[1,2,3,4,5,6].map(n => <option key={n} value={n}>{n} pts</option>)}
        </select>
        <select style={selectStyle} value={form.freq} onChange={e => setForm(f => ({ ...f, freq: e.target.value, dow: '', dom: '' }))}>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </select>
        <select style={selectStyle} value={form.who} onChange={e => set('who', e.target.value)}>
          <option value="all">Everyone</option>
          <option value="adults">Adults</option>
          <option value="kids">Kids</option>
        </select>
        <select style={selectStyle} value={form.mode} onChange={e => set('mode', e.target.value)}>
          <option value="solo">ALL (everyone)</option>
          <option value="party">1P (one person)</option>
        </select>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        {form.freq === 'daily' && (
          <select style={selectStyle} value={form.days ?? 'both'} onChange={e => set('days', e.target.value)}>
            <option value="both">Every day</option>
            <option value="weekday">Weekdays</option>
            <option value="weekend">Weekend</option>
          </select>
        )}
        {form.freq === 'weekly' && (
          <select style={selectStyle} value={form.dow ?? ''} onChange={e => set('dow', e.target.value)}>
            <option value="">Any day this week</option>
            {DAY_NAMES_FULL.map((d, i) => <option key={d} value={i}>Due {d}</option>)}
          </select>
        )}
        {form.freq === 'monthly' && (
          <select style={selectStyle} value={form.dom ?? ''} onChange={e => set('dom', e.target.value)}>
            <option value="">Any day this month</option>
            {Array.from({ length: 31 }, (_, i) => i + 1).map(n => <option key={n} value={n}>Due on the {n}{n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th')}</option>)}
          </select>
        )}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button style={S.btnPrimary} onClick={onSubmit}>{submitLabel}</button>
        <button style={S.btn} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

// ── Shared: chore list (wizard step + Quests tab) ─────────────────────────────
export function ChoreSection({ players, enabledChores, onToggle, choreOverrides, onOverride, customChores, onAddCustom, onRemoveCustom, onUpdateCustom }) {
  const [addingCustom, setAddingCustom] = useState(false);
  const [form, setForm] = useState({ ...DEFAULT_CHORE_FORM });
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState(() => new Set());

  const modes = new Set(players.map(p => p.mode));
  const merged = (list) => list.map(c => ({ ...c, ...(choreOverrides[c.id] || {}) }));
  const defaults = merged(ALL_CHORES);
  const custom = merged(customChores);
  const deletedDefaults = defaults.filter(c => c.deleted);

  function isRelevant(who) {
    return who === 'all' || modes.has(who);
  }

  function openAdd() {
    setEditingId(null);
    setForm({ ...DEFAULT_CHORE_FORM });
    setAddingCustom(true);
  }

  function submitCustom() {
    if (!form.name.trim()) return;
    onAddCustom({ ...formToChore(form), id: `custom_${Date.now()}` });
    setForm({ ...DEFAULT_CHORE_FORM });
    setAddingCustom(false);
  }

  function openEdit(chore, isCustom) {
    setAddingCustom(false);
    setEditingId(chore.id);
    setEditForm(choreToForm(chore));
  }

  function submitEdit(chore, isCustom) {
    if (!editForm.name.trim()) return;
    const updated = formToChore(editForm);
    if (isCustom) onUpdateCustom(chore.id, updated);
    else onOverride(chore.id, { ...(choreOverrides[chore.id] || {}), ...updated, deleted: false });
    setEditingId(null);
    setEditForm(null);
  }

  function ChoreRow({ chore, isCustom }) {
    const ov = choreOverrides[chore.id] || {};
    const who  = chore.who;
    const pts  = chore.pts;
    const mode = chore.mode ?? 'party';
    const days = chore.days ?? 'both';
    const due = chore.freq === 'weekly' && Number.isInteger(chore.dow) ? DAY_NAMES_FULL[chore.dow].slice(0, 3)
              : chore.freq === 'monthly' && Number.isInteger(chore.dom) ? `${chore.dom}${chore.dom % 100 >= 11 && chore.dom % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[chore.dom % 10] || 'th')}`
              : null;
    const dim  = !isRelevant(who) || (!isCustom && !enabledChores.has(chore.id));
    const isEditing = editingId === chore.id;

    return (
      <div>
        <div
          style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 'calc(var(--sp) * 0.7)', padding: 'var(--sp) 0', borderBottom: '1px solid #1e1e3a', opacity: dim ? 0.4 : 1, cursor: 'pointer' }}
          onClick={() => !isCustom && !isEditing && onToggle(chore.id)}
        >
          {!isCustom && (
            <input type="checkbox" checked={enabledChores.has(chore.id)} onChange={() => {}}
              style={{ accentColor: '#f5c870', width: 20, height: 20, pointerEvents: 'none', flexShrink: 0 }} />
          )}
          <span style={{ fontSize: 'var(--fs-lg)', flexShrink: 0 }}>{chore.icon}</span>
          <span style={{ color: '#c8d0e0', fontSize: 'var(--fs-sm)', flex: '1 1 130px', minWidth: 0 }}>
            {chore.name}
            {chore.desc && <span style={{ color: '#6a6a8a', fontSize: 'var(--fs-2xs)', marginLeft: 6 }}>— {chore.desc}</span>}
          </span>
          <button
            onClick={e => { e.stopPropagation(); onOverride(chore.id, { ...ov, mode: mode === 'party' ? 'solo' : 'party' }); }}
            style={{ background: 'none', border: '1px solid #3a3a5e', color: mode === 'solo' ? '#8dc447' : '#f5a0c0', fontSize: 'var(--fs-2xs)', padding: '2px 6px', cursor: 'pointer', minHeight: 'var(--touch-min)', minWidth: 'calc(var(--touch-min) * 0.9)', touchAction: 'manipulation' }}
            title={mode === 'solo' ? 'Every player does their own  -  tap to make one-person' : 'One person does it for the party  -  tap to make everyone'}
          >{mode === 'solo' ? 'ALL' : '1P'}</button>
          <CycleBtn value={who} onClick={e => { e.stopPropagation(); const next = WHO_CYCLE[(WHO_CYCLE.indexOf(who) + 1) % WHO_CYCLE.length]; onOverride(chore.id, { ...ov, who: next }); }} />
          <button
            onClick={e => { e.stopPropagation(); onOverride(chore.id, { ...ov, pts: pts >= 6 ? 1 : pts + 1 }); }}
            style={{ background: 'none', border: '1px solid #3a3a5e', color: '#f5c870', fontSize: 'var(--fs-2xs)', padding: '2px 6px', cursor: 'pointer', minHeight: 'var(--touch-min)', minWidth: 'calc(var(--touch-min) * 0.9)', touchAction: 'manipulation' }}
          >{pts}pts</button>
          {chore.freq === 'daily' && (
            <button
              onClick={e => { e.stopPropagation(); const next = DAYS_CYCLE[(DAYS_CYCLE.indexOf(days) + 1) % DAYS_CYCLE.length]; onOverride(chore.id, { ...ov, days: next }); }}
              style={{ background: 'none', border: '1px solid #3a3a5e', color: DAYS_COLOR[days], fontSize: 'var(--fs-2xs)', padding: '2px 5px', cursor: 'pointer', minHeight: 'var(--touch-min)', minWidth: 'var(--touch-min)', touchAction: 'manipulation' }}
              title={DAYS_TITLE[days]}
            >{DAYS_LABEL[days]}</button>
          )}
          {(chore.freq === 'weekly' || chore.freq === 'monthly') && (
            <span style={{ color: due ? '#8dc4f5' : '#5a5a8a', fontSize: 'var(--fs-2xs)', minWidth: 28, textAlign: 'center' }}
              title={due ? `Only on ${due} — tap ✎ to change` : 'Any day — tap ✎ to pick a due day'}>
              {due || 'any'}
            </span>
          )}
          <button
            onClick={e => { e.stopPropagation(); isEditing ? setEditingId(null) : openEdit(chore, isCustom); }}
            style={{ background: 'none', border: 'none', color: '#8ab8f5', cursor: 'pointer', fontSize: 'var(--fs-md)', padding: '0 3px', minHeight: 'var(--touch-min)', minWidth: 'var(--touch-min)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation' }}
            title="Edit name, description, icon, points, and due day"
          >✎</button>
          <button
            onClick={e => {
              e.stopPropagation();
              if (isCustom) onRemoveCustom(chore.id);
              else onOverride(chore.id, { ...ov, deleted: true });
            }}
            style={{ background: 'none', border: 'none', color: '#7a3a3a', cursor: 'pointer', fontSize: 'var(--fs-md)', padding: '0 3px', minHeight: 'var(--touch-min)', minWidth: 'var(--touch-min)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation' }}
            title={isCustom ? 'Delete custom chore' : 'Remove this pre-supplied chore'}
          >✕</button>
        </div>
        {isEditing && (
          <ChoreEditor
            form={editForm} setForm={setEditForm}
            onSubmit={() => submitEdit(chore, isCustom)}
            onCancel={() => setEditingId(null)}
          />
        )}
      </div>
    );
  }

  function matches(chore) {
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (chore.name || '').toLowerCase().includes(q) || (chore.desc || '').toLowerCase().includes(q);
  }

  function Section({ id, title, chores }) {
    const allOn = chores.every(c => enabledChores.has(c.id));
    const isCollapsed = collapsed.has(id) && !query.trim();
    const visible = chores.filter(matches);
    return (
      <div style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ color: '#f5c870', fontSize: 'var(--fs-xs)', letterSpacing: 1, cursor: 'pointer' }}
            onClick={() => setCollapsed(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; })}>
            {isCollapsed ? '▸' : '▾'} {title} <span style={{ color: '#6a6a8a' }}>({visible.length})</span>
          </span>
          <button style={{ ...S.btn, padding: '2px 8px', fontSize: 'var(--fs-2xs)' }}
            onClick={() => {
              if (allOn) chores.filter(c => enabledChores.has(c.id)).forEach(c => onToggle(c.id));
              else chores.filter(c => !enabledChores.has(c.id)).forEach(c => onToggle(c.id));
            }}>{allOn ? 'none' : 'all'}</button>
        </div>
        {!isCollapsed && visible.map(c => <ChoreRow key={c.id} chore={c} isCustom={false} />)}
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        <input style={{ ...S.input, flex: '1 1 180px', padding: '6px 10px', fontSize: 'var(--fs-sm)' }} placeholder="Search quests by name or description…"
          value={query} onChange={e => setQuery(e.target.value)} />
        <button style={{ ...S.btn, padding: '6px 10px', fontSize: 'var(--fs-2xs)', whiteSpace: 'nowrap' }}
          onClick={() => setCollapsed(new Set(['daily', 'weekly', 'monthly', 'custom']))}>
          Collapse
        </button>
        <button style={{ ...S.btn, padding: '6px 10px', fontSize: 'var(--fs-2xs)', whiteSpace: 'nowrap' }}
          onClick={() => setCollapsed(new Set())}>
          Expand
        </button>
      </div>
      <Section id="daily" title="DAILY" chores={defaults.filter(c => c.freq === 'daily')} />
      <Section id="weekly" title="WEEKLY" chores={defaults.filter(c => c.freq === 'weekly')} />
      <Section id="monthly" title="MONTHLY" chores={defaults.filter(c => c.freq === 'monthly')} />
      {custom.length > 0 && (
        <div style={{ marginBottom: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ color: '#f5c870', fontSize: 'var(--fs-xs)', letterSpacing: 1, cursor: 'pointer' }}
              onClick={() => setCollapsed(prev => { const s = new Set(prev); s.has('custom') ? s.delete('custom') : s.add('custom'); return s; })}>
              {collapsed.has('custom') && !query.trim() ? '▸' : '▾'} CUSTOM <span style={{ color: '#6a6a8a' }}>({custom.filter(matches).length})</span>
            </span>
          </div>
          {(!collapsed.has('custom') || query.trim()) && custom.filter(matches).map(c => <ChoreRow key={c.id} chore={c} isCustom />)}
        </div>
      )}
      {deletedDefaults.length > 0 && (
        <div style={{ marginBottom: 14, color: '#6a6a8a', fontSize: 'var(--fs-2xs)' }}>
          {deletedDefaults.length} pre-supplied chore{deletedDefaults.length !== 1 ? 's' : ''} removed.{' '}
          <button style={{ background: 'none', border: 'none', color: '#8ab8f5', cursor: 'pointer', fontSize: 'var(--fs-2xs)', textDecoration: 'underline', padding: 0 }}
            onClick={() => deletedDefaults.forEach(c => {
              const { deleted, ...rest } = choreOverrides[c.id] || {};
              onOverride(c.id, rest);
              if (!enabledChores.has(c.id)) onToggle(c.id);
            })}>
            Restore removed defaults
          </button>
        </div>
      )}
      {addingCustom ? (
        <ChoreEditor form={form} setForm={setForm} onSubmit={submitCustom} onCancel={() => setAddingCustom(false)} submitLabel="Add" />
      ) : (
        <button style={{ ...S.btn, width: '100%', marginBottom: 16 }} onClick={openAdd}>+ Add custom chore</button>
      )}
    </div>
  );
}

// ── Step 3: Chore selection (wizard) ─────────────────────────────────────────
function StepChoreSelect({ players, enabledChores, onToggle, choreOverrides, onOverride, customChores, onAddCustom, onRemoveCustom, onUpdateCustom, onBack, onNext }) {
  return (
    <div>
      <div style={S.h2}>Choose your quests</div>
      <p style={S.p}>Pre-supplied quests can be edited, removed, or treated as custom entries. Green <b style={{ color: '#8dc447' }}>ALL</b> = every player does their own; pink <b style={{ color: '#f5a0c0' }}>1P</b> = one person does it for the party. Use ✎ to set a description or due day for weekly/monthly quests.</p>
      <ChoreSection
        players={players}
        enabledChores={enabledChores} onToggle={onToggle}
        choreOverrides={choreOverrides} onOverride={onOverride}
        customChores={customChores} onAddCustom={onAddCustom} onRemoveCustom={onRemoveCustom} onUpdateCustom={onUpdateCustom}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
        <button style={S.btn} onClick={onBack}>← Back</button>
        <button style={S.btnPrimary} onClick={onNext}>Next: Rewards →</button>
      </div>
    </div>
  );
}

// ── Shared: reward list (wizard step + Rewards tab) ───────────────────────────
function RewardSection({ players, enabledRewards, onToggle, rewardOverrides, onOverride, customRewards, onAddCustom, onRemoveCustom }) {
  const [addingCustom, setAddingCustom] = useState(false);
  const [form, setForm] = useState({ name: '', icon: '🏆', cost: 20, who: 'all', desc: '' });

  const modes = new Set(players.map(p => p.mode));

  function isRelevant(who) {
    return who === 'all' || modes.has(who);
  }

  function submitCustom() {
    if (!form.name.trim()) return;
    onAddCustom({ ...form, id: `creward_${Date.now()}`, name: form.name.trim() });
    setForm({ name: '', icon: '🏆', cost: 20, who: 'all', desc: '' });
    setAddingCustom(false);
  }

  function RewardRow({ reward, isCustom }) {
    const ov   = rewardOverrides[reward.id] || {};
    const who  = ov.who  ?? reward.who;
    const cost = ov.cost ?? reward.cost;
    const dim  = !isRelevant(who);

    return (
      <div
        style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: 'var(--sp) 0', borderBottom: '1px solid #1e1e3a', opacity: dim ? 0.4 : 1, cursor: 'pointer' }}
        onClick={() => !isCustom && onToggle(reward.id)}
      >
        {!isCustom && (
          <input type="checkbox" checked={enabledRewards.has(reward.id)} onChange={() => {}}
            style={{ accentColor: '#f5c870', width: 20, height: 20, pointerEvents: 'none', flexShrink: 0 }} />
        )}
        <span style={{ fontSize: 'var(--fs-lg)', flexShrink: 0 }}>{reward.icon}</span>
        <span style={{ color: '#c8d0e0', fontSize: 'var(--fs-sm)', flex: '1 1 130px', minWidth: 0 }}>{reward.name}</span>
        <CycleBtn value={who} onClick={e => { e.stopPropagation(); const next = WHO_CYCLE[(WHO_CYCLE.indexOf(who) + 1) % WHO_CYCLE.length]; onOverride(reward.id, { ...ov, who: next }); }} />
        <input
          type="number" value={cost} min={1} max={999}
          onClick={e => e.stopPropagation()}
          onChange={e => { const v = parseInt(e.target.value, 10); if (!isNaN(v) && v > 0) onOverride(reward.id, { ...ov, cost: v }); }}
          style={{ ...S.input, width: 72, minHeight: 'var(--touch-min)', padding: '2px 4px', fontSize: 'var(--fs-xs)', textAlign: 'center', color: '#f5c870' }}
        />
        <span style={{ color: '#7a6a3a', fontSize: 'var(--fs-2xs)' }}>gold</span>
        {isCustom && (
          <button onClick={e => { e.stopPropagation(); onRemoveCustom(reward.id); }}
            style={{ background: 'none', border: 'none', color: '#7a3a3a', cursor: 'pointer', fontSize: 'var(--fs-md)', padding: '0 4px', minHeight: 'var(--touch-min)', minWidth: 'var(--touch-min)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation' }}>✕</button>
        )}
      </div>
    );
  }

  function TierSection({ label, max, prev }) {
    const tier = REWARDS.filter(r => r.cost <= max && r.cost > (prev || 0));
    if (!tier.length) return null;
    const allOn = tier.every(r => enabledRewards.has(r.id));
    return (
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ color: '#f5c870', fontSize: 'var(--fs-xs)', letterSpacing: 1 }}>{label}</span>
          <button style={{ ...S.btn, padding: '2px 8px', fontSize: 'var(--fs-2xs)' }}
            onClick={() => {
              if (allOn) tier.filter(r => enabledRewards.has(r.id)).forEach(r => onToggle(r.id));
              else tier.filter(r => !enabledRewards.has(r.id)).forEach(r => onToggle(r.id));
            }}>{allOn ? 'none' : 'all'}</button>
        </div>
        {tier.map(r => <RewardRow key={r.id} reward={r} />)}
      </div>
    );
  }

  return (
    <div>
      {REWARD_TIERS.map((t, i) => (
        <TierSection key={t.label} label={t.label} max={t.max} prev={REWARD_TIERS[i - 1]?.max} />
      ))}
      {customRewards.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <span style={{ color: '#f5c870', fontSize: 'var(--fs-xs)', letterSpacing: 1 }}>CUSTOM</span>
          {customRewards.map(r => <RewardRow key={r.id} reward={r} isCustom />)}
        </div>
      )}
      {addingCustom ? (
        <CustomForm
          form={form} setForm={setForm}
          onSubmit={submitCustom} onCancel={() => setAddingCustom(false)}
          extraFields={
            <input
              type="number" min={1} max={999} value={form.cost}
              onChange={e => setForm(f => ({ ...f, cost: +e.target.value }))}
              style={{ ...S.input, flex: 1 }} placeholder="Cost"
            />
          }
        />
      ) : (
        <button style={{ ...S.btn, width: '100%', marginBottom: 16 }} onClick={() => setAddingCustom(true)}>+ Add custom reward</button>
      )}
    </div>
  );
}

// ── Step 4: Reward selection (wizard) ─────────────────────────────────────────
function StepRewardSelect({ players, enabledRewards, onToggle, rewardOverrides, onOverride, customRewards, onAddCustom, onRemoveCustom, onBack, onLaunch, crtEnabled, onToggleCrt, uiScale, onChangeUiScale, animatedBg, onToggleAnimatedBg, weekStartDay, onChangeWeekStartDay, confirmChores, onToggleConfirmChores, displayOrientation, onChangeDisplayOrientation }) {
  return (
    <div>
      <div style={S.h2}>Choose your rewards</div>
      <p style={S.p}>Toggle rewards and set gold costs. Click the blue badge to change who can redeem it.</p>
      <RewardSection
        players={players}
        enabledRewards={enabledRewards} onToggle={onToggle}
        rewardOverrides={rewardOverrides} onOverride={onOverride}
        customRewards={customRewards} onAddCustom={onAddCustom} onRemoveCustom={onRemoveCustom}
      />
      <div style={{ marginTop: 20, borderTop: '1px solid #2a2a4a', paddingTop: 16 }}>
        <div style={{ ...S.label, marginBottom: 10 }}>DISPLAY</div>
        <div style={{ ...S.label, marginBottom: 6, fontSize: 'var(--fs-2xs)', color: '#8a8aaa' }}>WEEK STARTS ON</div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          {[{ id: 1, label: 'Monday' }, { id: 0, label: 'Sunday' }].map(opt => (
            <button
              key={opt.id}
              style={{ ...(weekStartDay === opt.id ? S.btnPrimary : S.btn), flex: 1, padding: '6px 4px', fontSize: 'var(--fs-xs)' }}
              onClick={() => onChangeWeekStartDay(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
          <button
            style={{ ...(crtEnabled ? S.btnPrimary : S.btn), padding: '6px 14px', fontSize: 'var(--fs-xs)' }}
            onClick={onToggleCrt}
          >
            {crtEnabled ? 'CRT Scanlines ON' : 'CRT Scanlines OFF'}
          </button>
          <span style={{ color: '#5a5a7a', fontSize: 'var(--fs-2xs)' }}>Retro CRT overlay effect</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
          <button
            style={{ ...(animatedBg ? S.btnPrimary : S.btn), padding: '6px 14px', fontSize: 'var(--fs-xs)' }}
            onClick={onToggleAnimatedBg}
          >
            {animatedBg ? '✓ Animated BG ON' : 'Animated BG OFF'}
          </button>
          <span style={{ color: '#5a5a7a', fontSize: 'var(--fs-2xs)' }}>Disable if background flickers</span>
        </div>
      </div>
      <div style={{ marginBottom: 24 }}>
        <div style={{ ...S.label, marginBottom: 10 }}>CHORE CONFIRMATION</div>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <button
            style={{ ...(confirmChores ? S.btnPrimary : S.btn), padding: '6px 14px', fontSize: 'var(--fs-xs)' }}
            onClick={onToggleConfirmChores}
          >
            {confirmChores ? 'Confirm chores ON' : 'Confirm chores OFF'}
          </button>
          <span style={{ color: '#5a5a7a', fontSize: 'var(--fs-2xs)' }}>Require confirmation before completing chores</span>
        </div>
      </div>
      <div style={{ marginBottom: 20 }}>
        <div style={{ ...S.label, marginBottom: 8 }}>UI SCALE</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {UI_SCALES.map(s => (
            <button
              key={s.id}
              style={{ ...(uiScale === s.id ? S.btnPrimary : S.btn), flex: 1, padding: '8px 4px', fontSize: 'var(--fs-xs)' }}
              onClick={() => onChangeUiScale(s.id)}
            >
              <div style={{ fontWeight: 'bold' }}>{s.label}</div>
              <div style={{ fontSize: 'var(--fs-2xs)', opacity: 0.7 }}>{s.desc}</div>
            </button>
          ))}
        </div>
      </div>
      <div style={{ marginBottom: 20 }}>
        <div style={{ ...S.label, marginBottom: 6 }}>DISPLAY ORIENTATION</div>
        <div style={{ display: 'flex', gap: 8 }}>
          {[{ id: 'landscape', label: 'Landscape', desc: '⬛ Wide' }, { id: 'portrait', label: 'Portrait', desc: '▬ Tall' }].map(o => (
            <button
              key={o.id}
              style={{ ...((displayOrientation ?? 'landscape') === o.id ? S.btnPrimary : S.btn), flex: 1, padding: '8px 4px', fontSize: 'var(--fs-xs)' }}
              onClick={() => onChangeDisplayOrientation(o.id)}
            >
              <div style={{ fontWeight: 'bold' }}>{o.label}</div>
              <div style={{ fontSize: 'var(--fs-2xs)', opacity: 0.7 }}>{o.desc}</div>
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
        <button style={S.btn} onClick={onBack}>← Back</button>
        <button style={S.btnPrimary} onClick={onLaunch}>Launch the Adventure! ⚔</button>
      </div>
    </div>
  );
}

// ── Edit tab: Party ───────────────────────────────────────────────────────────
function TabParty({ players, onUpdatePlayer, onAddPlayer, onRemovePlayer }) {
  const [expandedIdx, setExpandedIdx] = useState(null);

  return (
    <div>
      <p style={S.p}>Edit player name and class inline. Tap the avatar to expand color and difficulty options.</p>
      {players.map((p, i) => {
        const cls = CLASSES.find(c => c.id === p.class) || CLASSES[0];
        const isExpanded = expandedIdx === i;
        return (
          <div key={p.id} style={{ padding: '10px 0', borderBottom: '1px solid #1e1e3a' }}>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div
                style={{ width: 'var(--touch-min)', height: 'var(--touch-min)', background: p.color, border: `1px solid ${p.textColor}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
                onClick={() => setExpandedIdx(isExpanded ? null : i)}
                title="Expand options"
              >
                <TileSprite tile={cls.tile} scale={2} />
              </div>
              <input
                style={{ ...S.input, flex: 1, padding: '6px 8px', fontSize: 'var(--fs-sm)' }}
                value={p.name}
                placeholder="Hero name…"
                onChange={e => onUpdatePlayer(i, 'name', e.target.value)}
              />
              <select
                style={{ ...S.input, width: 'auto', padding: '6px 8px', fontSize: 'var(--fs-xs)', minWidth: 100 }}
                value={p.class}
                onChange={e => onUpdatePlayer(i, 'class', e.target.value)}
              >
                {CLASSES.map(c => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
              <button
                style={{ background: 'none', border: 'none', color: '#5a5a8a', fontSize: 'var(--fs-md)', cursor: 'pointer', padding: '0 4px', minHeight: 'var(--touch-min)', minWidth: 'var(--touch-min)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation' }}
                onClick={() => setExpandedIdx(isExpanded ? null : i)}
                title={isExpanded ? 'Collapse' : 'Expand'}
              >{isExpanded ? '▾' : '›'}</button>
            </div>
            {!p.name.trim() && (
              <div style={{ color: '#c05a5a', fontSize: 'var(--fs-2xs)', marginTop: 4, paddingLeft: 46 }}>Name is required.</div>
            )}
            {isExpanded && (
              <div style={{ paddingLeft: 46, marginTop: 12 }}>
                <div style={{ marginBottom: 12 }}>
                  <label style={S.label}>DIFFICULTY</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {[
                      { val: 'adults', label: 'Hard', desc: 'Adults' },
                      { val: 'kids',   label: 'Easy', desc: 'Kids'   },
                    ].map(opt => (
                      <button
                        key={opt.val}
                        style={{ ...(p.mode === opt.val ? S.btnPrimary : S.btn), flex: 1, padding: '8px 6px' }}
                        onClick={() => onUpdatePlayer(i, 'mode', opt.val)}
                      >
                        <div style={{ fontSize: 'var(--fs-sm)', fontWeight: 'bold' }}>{opt.label}</div>
                        <div style={{ fontSize: 'var(--fs-2xs)', opacity: 0.7 }}>{opt.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label style={S.label}>COLOR</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {PLAYER_COLORS.map((c, ci) => (
                      <button
                        key={ci}
                        style={{
                          width: 'var(--touch-min)', height: 'var(--touch-min)', background: c.color,
                          border: p.color === c.color ? `2px solid ${c.textColor}` : '2px solid #3a3a6e',
                          cursor: 'pointer', touchAction: 'manipulation',
                        }}
                        onClick={() => { onUpdatePlayer(i, 'color', c.color); onUpdatePlayer(i, 'textColor', c.textColor); }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
      {players.length < 6 && (
        <button
          style={{ ...S.btn, width: '100%', marginTop: 16 }}
          onClick={onAddPlayer}
        >+ Add Hero</button>
      )}
      {players.length > 1 && (
        <button
          style={{ ...S.btnDanger, width: '100%', marginTop: 8, padding: '6px 20px', fontSize: 'var(--fs-xs)' }}
          onClick={() => onRemovePlayer(players.length - 1)}
        >Remove {players[players.length - 1].name || 'Last Hero'}</button>
      )}
    </div>
  );
}

// ── Edit tab: Power-Ups ───────────────────────────────────────────────────────

function TabPowerUps({ powerUpSettings, onChange }) {
  return (
    <div>
      <p style={S.p}>Power tokens are earned by dealing overkill damage after the daily monster is defeated. Configure which power-ups are available and how they trigger.</p>
      {POWER_UPS.map(pu => {
        const cfg = powerUpSettings[pu.id] || { enabled: true, trigger: 'daily_chores', count: 5, durationHours: 24 };
        return (
          <div key={pu.id} style={{ padding: '12px 0', borderBottom: '1px solid #1e1e3a' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <TileSprite tile={pu.icon} scale={2} />
              <div style={{ flex: 1 }}>
                <div style={{ color: '#c8d0e0', fontSize: 'var(--fs-sm)', fontWeight: 'bold' }}>{pu.name}</div>
                <div style={{ color: '#5a5a8a', fontSize: 'var(--fs-2xs)' }}>{pu.desc}</div>
              </div>
              <button
                style={{ ...(cfg.enabled ? S.btnPrimary : S.btn), padding: '4px 12px', fontSize: 'var(--fs-xs)' }}
                onClick={() => onChange(pu.id, { ...cfg, enabled: !cfg.enabled })}
              >
                {cfg.enabled ? 'ON' : 'OFF'}
              </button>
            </div>
            {cfg.enabled && (
              <div style={{ marginTop: 10, paddingLeft: 44, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div>
                  <span style={{ ...S.label, display: 'inline', marginRight: 8 }}>AUTO-TRIGGER</span>
                  <select
                    style={{ ...S.input, display: 'inline', width: 'auto', padding: '2px 8px', fontSize: 'var(--fs-xs)' }}
                    value={cfg.trigger}
                    onChange={e => onChange(pu.id, { ...cfg, trigger: e.target.value })}
                  >
                    {TRIGGER_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </select>
                  <input
                    type="number" min={1} max={99} value={cfg.count}
                    onChange={e => { const v = parseInt(e.target.value, 10); if (!isNaN(v) && v > 0) onChange(pu.id, { ...cfg, count: v }); }}
                    style={{ ...S.input, display: 'inline', width: 44, padding: '2px 6px', fontSize: 'var(--fs-xs)', marginLeft: 6, textAlign: 'center' }}
                  />
                  <span style={{ color: '#5a5a8a', fontSize: 'var(--fs-2xs)', marginLeft: 4 }}>times</span>
                </div>
                {pu.effectType === 'timed' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ ...S.label, display: 'inline', marginBottom: 0, marginRight: 6 }}>DURATION</span>
                    {DURATION_OPTIONS.map(h => (
                      <button
                        key={h}
                        style={{ ...(cfg.durationHours === h ? S.btnPrimary : S.btn), padding: '2px 10px', fontSize: 'var(--fs-2xs)' }}
                        onClick={() => onChange(pu.id, { ...cfg, durationHours: h })}
                      >{h}h</button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Edit tab: Display ─────────────────────────────────────────────────────────
function TabDisplay({ crtEnabled, onToggleCrt, uiScale, onChangeUiScale, deviceScale, onChangeDeviceScale, animatedBg, onToggleAnimatedBg, weekStartDay, onChangeWeekStartDay, confirmChores, onToggleConfirmChores, displayOrientation, onChangeDisplayOrientation, vacation, onChangeVacation, adminPin, onChangeAdminPin }) {
  const vac = vacation ?? { enabled: false, start: '', end: '' };
  const dateInput = {
    ...S.input,
    flex: 1, minWidth: 0, padding: '6px 8px', fontSize: 'var(--fs-xs)',
    colorScheme: 'dark',
    opacity: vac.enabled ? 1 : 0.5,
  };
  return (
    <div>
      <div style={{ marginBottom: 24 }}>
        <div style={{ ...S.label, marginBottom: 10 }}>VACATION MODE</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
          <button
            style={{ ...(vac.enabled ? S.btnPrimary : S.btn), padding: '6px 14px', fontSize: 'var(--fs-xs)' }}
            onClick={() => onChangeVacation({ ...vac, enabled: !vac.enabled })}
          >
            {vac.enabled ? '✓ Vacation Mode ON' : 'Vacation Mode OFF'}
          </button>
          <span style={{ color: '#5a5a7a', fontSize: 'var(--fs-2xs)' }}>No overnight penalties while you're away from home</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <span style={{ color: '#8a8aae', fontSize: 'var(--fs-xs)', width: 36 }}>From</span>
          <input
            type="date"
            disabled={!vac.enabled}
            style={dateInput}
            value={dateKeyToInputValue(vac.start)}
            max={vac.end ? dateKeyToInputValue(vac.end) : undefined}
            onChange={e => onChangeVacation({ ...vac, start: inputValueToDateKey(e.target.value) })}
          />
          <span style={{ color: '#8a8aae', fontSize: 'var(--fs-xs)', width: 24 }}>To</span>
          <input
            type="date"
            disabled={!vac.enabled}
            style={dateInput}
            value={dateKeyToInputValue(vac.end)}
            min={vac.start ? dateKeyToInputValue(vac.start) : undefined}
            onChange={e => onChangeVacation({ ...vac, end: inputValueToDateKey(e.target.value) })}
          />
        </div>
        <div style={{ color: '#5a5a7a', fontSize: 'var(--fs-2xs)' }}>
          Leave the dates blank to pause penalties indefinitely until you switch it off. Kill streaks are frozen, not reset, on covered days.
        </div>
      </div>
      <div style={{ marginBottom: 24 }}>
        <div style={{ ...S.label, marginBottom: 10 }}>WEEK STARTS ON</div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          {[{ id: 1, label: 'Monday' }, { id: 0, label: 'Sunday' }].map(opt => (
            <button
              key={opt.id}
              style={{ ...(weekStartDay === opt.id ? S.btnPrimary : S.btn), flex: 1, padding: '8px 4px', fontSize: 'var(--fs-xs)' }}
              onClick={() => onChangeWeekStartDay(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div style={{ color: '#5a5a7a', fontSize: 'var(--fs-2xs)', marginBottom: 16 }}>Controls when weekly chores and gold reset</div>
      </div>
      <div style={{ marginBottom: 24 }}>
        <div style={{ ...S.label, marginBottom: 10 }}>CRT EFFECT</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            style={{ ...(crtEnabled ? S.btnPrimary : S.btn), padding: '6px 14px', fontSize: 'var(--fs-xs)' }}
            onClick={onToggleCrt}
          >
            {crtEnabled ? '✓ CRT Scanlines ON' : 'CRT Scanlines OFF'}
          </button>
          <span style={{ color: '#5a5a7a', fontSize: 'var(--fs-2xs)' }}>Retro CRT overlay effect</span>
        </div>
      </div>
      <div style={{ marginBottom: 24 }}>
        <div style={{ ...S.label, marginBottom: 10 }}>ANIMATED BACKGROUND</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            style={{ ...(animatedBg ? S.btnPrimary : S.btn), padding: '6px 14px', fontSize: 'var(--fs-xs)' }}
            onClick={onToggleAnimatedBg}
          >
            {animatedBg ? '✓ Animated BG ON' : 'Animated BG OFF'}
          </button>
          <span style={{ color: '#5a5a7a', fontSize: 'var(--fs-2xs)' }}>Parallax dungeon background (disable if flickering on slower devices)</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <button
            style={{ ...(confirmChores ? S.btnPrimary : S.btn), padding: '6px 14px', fontSize: 'var(--fs-xs)' }}
            onClick={onToggleConfirmChores}
          >
            {confirmChores ? 'Confirm chores ON' : 'Confirm chores OFF'}
          </button>
          <span style={{ color: '#5a5a7a', fontSize: 'var(--fs-2xs)' }}>Require confirmation before completing chores</span>
        </div>
      </div>
      <div style={{ marginBottom: 24 }}>
        <div style={{ ...S.label, marginBottom: 6 }}>UI SCALE</div>
        <p style={{ ...S.p, fontSize: 'var(--fs-xs)' }}>Default scale for the whole household. Heroic and Epic are great for tablets or large screens. Each device can override this locally below.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {UI_SCALES.map(s => (
            <button
              key={s.id}
              style={{ ...(uiScale === s.id ? S.btnPrimary : S.btn), flex: 1, padding: '14px 4px', fontSize: 'var(--fs-sm)' }}
              onClick={() => onChangeUiScale(s.id)}
            >
              <div style={{ fontWeight: 'bold' }}>{s.label}</div>
              <div style={{ fontSize: 'var(--fs-2xs)', opacity: 0.7 }}>{s.desc}</div>
            </button>
          ))}
        </div>
      </div>
      <div style={{ marginBottom: 24 }}>
        <div style={{ ...S.label, marginBottom: 6 }}>THIS DEVICE ONLY</div>
        <p style={{ ...S.p, fontSize: 'var(--fs-xs)' }}>Set a different scale for this phone or tablet without changing other devices. Saved locally on this browser.</p>
        <div style={{ display: 'flex', gap: 6 }}>
          {DEVICE_SCALES.map(s => (
            <button
              key={s.id}
              style={{ ...(deviceScale === s.id ? S.btnPrimary : S.btn), flex: 1, padding: '10px 2px', fontSize: 'var(--fs-2xs)' }}
              onClick={() => onChangeDeviceScale(s.id)}
            >
              <div style={{ fontWeight: 'bold' }}>{s.label}</div>
              <div style={{ fontSize: 'var(--fs-2xs)', opacity: 0.7 }}>{s.desc}</div>
            </button>
          ))}
        </div>
      </div>
      <div style={{ marginBottom: 24 }}>
        <div style={{ ...S.label, marginBottom: 6 }}>DISPLAY ORIENTATION</div>
        <p style={{ ...S.p, fontSize: 'var(--fs-xs)' }}>Landscape is the default for kitchen tablets. Portrait stacks the layout vertically for fridge or tall screens.</p>
        <div style={{ display: 'flex', gap: 8 }}>
          {[{ id: 'landscape', label: 'Landscape', desc: '⬛ Wide' }, { id: 'portrait', label: 'Portrait', desc: '▬ Tall' }].map(o => (
            <button
              key={o.id}
              style={{ ...(displayOrientation === o.id ? S.btnPrimary : S.btn), flex: 1, padding: '14px 4px', fontSize: 'var(--fs-sm)' }}
              onClick={() => onChangeDisplayOrientation(o.id)}
            >
              <div style={{ fontWeight: 'bold' }}>{o.label}</div>
              <div style={{ fontSize: 'var(--fs-2xs)', opacity: 0.7 }}>{o.desc}</div>
            </button>
          ))}
        </div>
      </div>
      <div>
        <div style={{ ...S.label, marginBottom: 6 }}>ADMIN PIN</div>
        <p style={{ ...S.p, fontSize: 'var(--fs-xs)' }}>Lock Settings, Reset, and Import behind a 4-digit PIN. Leave blank for no lock.</p>
        <input
          type="password"
          inputMode="numeric"
          maxLength={4}
          value={adminPin}
          onChange={e => onChangeAdminPin(e.target.value.replace(/\D/g, ''))}
          placeholder="No PIN set"
          style={{ ...S.input, width: 120, letterSpacing: 6, fontSize: 'var(--fs-lg)', textAlign: 'center' }}
        />
        {adminPin && <div style={{ color: '#5a5a7a', fontSize: 'var(--fs-2xs)', marginTop: 4 }}>{adminPin.length === 4 ? 'PIN set' : `${adminPin.length}/4 digits`}</div>}
      </div>
    </div>
  );
}

// ── Main wizard ───────────────────────────────────────────────────────────────
export default function SetupWizard({ onComplete, onCancel, initialConfig }) {
  const isEdit = !!initialConfig;

  const [step, setStep] = useState(isEdit ? 'tabs' : 0);
  const [activeTab, setActiveTab] = useState('party');
  const [players, setPlayers] = useState(initialConfig?.players ?? []);
  const [playerIdx, setPlayerIdx] = useState(0);
  const [enabledChores, setEnabledChores] = useState(
    () => new Set(initialConfig?.enabledChores ?? ALL_CHORES.map(c => c.id))
  );
  const [choreOverrides, setChoreOverrides] = useState(initialConfig?.choreOverrides ?? {});
  const [customChores, setCustomChores] = useState(initialConfig?.customChores ?? []);
  const [enabledRewards, setEnabledRewards] = useState(
    () => new Set(initialConfig?.enabledRewards ?? REWARDS.map(r => r.id))
  );
  const [rewardOverrides, setRewardOverrides] = useState(initialConfig?.rewardOverrides ?? {});
  const [customRewards, setCustomRewards] = useState(initialConfig?.customRewards ?? []);
  const [crtEnabled, setCrtEnabled] = useState(initialConfig?.crtEnabled ?? true);
  const [uiScale, setUiScale] = useState(initialConfig?.uiScale ?? 'mini');
  const [deviceScale, setDeviceScale] = useState(getDeviceScale);
  const [animatedBg, setAnimatedBg] = useState(initialConfig?.animatedBg ?? true);
  const [weekStartDay, setWeekStartDay] = useState(initialConfig?.weekStartDay ?? 1);
  const [confirmChores, setConfirmChores] = useState(initialConfig?.confirmChores ?? false);
  const [displayOrientation, setDisplayOrientation] = useState(initialConfig?.displayOrientation ?? 'landscape');
  const [vacation, setVacation] = useState(initialConfig?.vacation ?? { enabled: false, start: '', end: '' });
  const [adminPin, setAdminPin] = useState(initialConfig?.adminPin ?? '');
  const [powerUpSettings, setPowerUpSettings] = useState(
    initialConfig?.powerUpSettings ?? { ...DEFAULT_POWER_UP_SETTINGS }
  );
  const [launching, setLaunching] = useState(false);

  function handlePlayerCount(n) {
    setPlayers(prev => {
      const existing = initialConfig?.players ?? prev;
      const result = [];
      for (let i = 0; i < n; i++) {
        if (i < existing.length) result.push({ ...existing[i], id: `player_${i}` });
        else result.push(makeNewPlayer(result));
      }
      return result;
    });
    setPlayerIdx(0);
    setStep(2);
  }

  function updatePlayer(key, val) {
    setPlayers(prev => prev.map((p, i) => i === playerIdx ? { ...p, [key]: val } : p));
  }

  function updatePlayerAt(idx, key, val) {
    setPlayers(prev => prev.map((p, i) => i === idx ? { ...p, [key]: val } : p));
  }

  function nextPlayer() {
    if (playerIdx + 1 < players.length) setPlayerIdx(playerIdx + 1);
    else setStep(3);
  }

  function prevPlayer() {
    if (playerIdx > 0) setPlayerIdx(playerIdx - 1);
    else setStep(1);
  }

  function doneAddingPlayers() {
    setPlayers(prev => prev.slice(0, playerIdx + 1));
    setStep(3);
  }

  function toggleChore(id) {
    setEnabledChores(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
  }

  function overrideChore(id, ov) {
    setChoreOverrides(prev => ({ ...prev, [id]: ov }));
  }

  function updateCustomChore(id, updated) {
    setCustomChores(prev => prev.map(c => c.id === id ? { ...c, ...(choreOverrides[id] || {}), ...updated } : c));
    setChoreOverrides(prev => { const next = { ...prev }; delete next[id]; return next; });
  }

  function removeCustomChore(id) {
    setCustomChores(prev => prev.filter(c => c.id !== id));
    setChoreOverrides(prev => { const next = { ...prev }; delete next[id]; return next; });
  }

  function toggleReward(id) {
    setEnabledRewards(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
  }

  function overrideReward(id, ov) {
    setRewardOverrides(prev => ({ ...prev, [id]: ov }));
  }

  async function handleLaunch() {
    setLaunching(true);
    await onComplete({
      players,
      enabledChores: [...enabledChores],
      choreOverrides,
      customChores,
      enabledRewards: [...enabledRewards],
      rewardOverrides,
      customRewards,
      crtEnabled,
      uiScale,
      animatedBg,
      weekStartDay,
      confirmChores,
      powerUpSettings,
      displayOrientation,
      vacation,
      ...(adminPin ? { adminPin } : {}),
    });
  }

  const currentCount = players.length || (initialConfig?.players?.length ?? 2);

  // ── Edit mode: tabbed interface ───────────────────────────────────────────
  if (isEdit && step === 'tabs') {
    return (
      <div style={S.overlay}>
        <div style={S.card}>
          <div style={S.header}>
            <span style={S.title}>⚔ EDIT SETTINGS</span>
            {onCancel && (
              <button style={{ ...S.btn, padding: '4px 10px', fontSize: 'var(--fs-xs)' }} onClick={onCancel}>✕ Cancel</button>
            )}
          </div>
          <div style={{ display: 'flex', borderBottom: '1px solid #2a2a4a', flexShrink: 0 }}>
            {TABS.map(tab => (
              <button
                key={tab}
                style={{
                  flex: 1, padding: '9px 4px', fontSize: 'var(--fs-xs)', letterSpacing: 0.5, cursor: 'pointer',
                  background: activeTab === tab ? '#1e1e3e' : 'transparent',
                  border: 'none',
                  borderBottom: activeTab === tab ? '2px solid #f5c870' : '2px solid transparent',
                  color: activeTab === tab ? '#f5c870' : '#5a5a8a',
                  minHeight: 'var(--touch-min)', touchAction: 'manipulation',
                }}
                onClick={() => setActiveTab(tab)}
              >
                {TAB_LABELS[tab]}
              </button>
            ))}
          </div>
          <div style={S.body}>
            {launching ? (
              <div style={{ textAlign: 'center', padding: '40px 0', color: '#c8d0e0' }}>Saving changes…</div>
            ) : activeTab === 'party' ? (
              <TabParty
                players={players}
                onUpdatePlayer={updatePlayerAt}
                onAddPlayer={() => setPlayers(prev => [...prev, makeNewPlayer(prev)])}
                onRemovePlayer={idx => setPlayers(prev => prev.filter((_, i) => i !== idx))}
              />
            ) : activeTab === 'quests' ? (
              <ChoreSection
                players={players}
                enabledChores={enabledChores} onToggle={toggleChore}
                choreOverrides={choreOverrides} onOverride={overrideChore}
                customChores={customChores}
                onAddCustom={c => setCustomChores(prev => [...prev, c])}
                onRemoveCustom={removeCustomChore}
                onUpdateCustom={updateCustomChore}
              />
            ) : activeTab === 'rewards' ? (
              <RewardSection
                players={players}
                enabledRewards={enabledRewards} onToggle={toggleReward}
                rewardOverrides={rewardOverrides} onOverride={overrideReward}
                customRewards={customRewards}
                onAddCustom={r => setCustomRewards(prev => [...prev, r])}
                onRemoveCustom={id => setCustomRewards(prev => prev.filter(r => r.id !== id))}
              />
            ) : activeTab === 'powerups' ? (
              <TabPowerUps
                powerUpSettings={powerUpSettings}
                onChange={(id, cfg) => setPowerUpSettings(prev => ({ ...prev, [id]: cfg }))}
              />
            ) : (
              <TabDisplay
                crtEnabled={crtEnabled} onToggleCrt={() => setCrtEnabled(v => !v)}
                uiScale={uiScale} onChangeUiScale={setUiScale}
                deviceScale={deviceScale} onChangeDeviceScale={v => { saveDeviceScale(v); setDeviceScale(v); }}
                animatedBg={animatedBg} onToggleAnimatedBg={() => setAnimatedBg(v => !v)}
                weekStartDay={weekStartDay} onChangeWeekStartDay={setWeekStartDay}
                confirmChores={confirmChores} onToggleConfirmChores={() => setConfirmChores(v => !v)}
                displayOrientation={displayOrientation} onChangeDisplayOrientation={setDisplayOrientation}
                vacation={vacation} onChangeVacation={setVacation}
                adminPin={adminPin} onChangeAdminPin={setAdminPin}
              />
            )}
          </div>
          <div style={S.footer}>
            <span style={{ color: '#5a5a8a', fontSize: 'var(--fs-xs)' }}>{players.length} hero{players.length !== 1 ? 'es' : ''}</span>
            <button style={S.btnPrimary} onClick={handleLaunch}>Save Changes ✓</button>
          </div>
        </div>
      </div>
    );
  }

  // ── Wizard mode: step-by-step new setup ──────────────────────────────────
  const stepNum = step <= 1 ? step + 1 : step;

  return (
    <div style={S.overlay}>
      <div style={S.card}>
        {step > 0 && (
          <div style={S.header}>
            <span style={S.title}>⚔ QUESTBOARD SETUP</span>
            <span style={S.stepIndicator}>Step {stepNum} of 5</span>
          </div>
        )}

        <div style={S.body}>
          {launching ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: '#c8d0e0' }}>
              Preparing your adventure…
            </div>
          ) : step === 0 ? (
            <StepWelcome onNext={() => setStep(1)} />
          ) : step === 1 ? (
            <StepPlayerCount current={currentCount} onSelect={handlePlayerCount} />
          ) : step === 2 ? (
            <StepPlayerSetup
              player={players[playerIdx]}
              playerIdx={playerIdx}
              total={players.length}
              onChange={updatePlayer}
              onNext={nextPlayer}
              onBack={prevPlayer}
              onDone={doneAddingPlayers}
            />
          ) : step === 3 ? (
            <StepChoreSelect
              players={players}
              enabledChores={enabledChores}
              onToggle={toggleChore}
              choreOverrides={choreOverrides}
              onOverride={overrideChore}
              customChores={customChores}
              onAddCustom={c => setCustomChores(prev => [...prev, c])}
              onRemoveCustom={removeCustomChore}
              onUpdateCustom={updateCustomChore}
              onBack={() => { setPlayerIdx(players.length - 1); setStep(2); }}
              onNext={() => setStep(4)}
            />
          ) : (
            <StepRewardSelect
              players={players}
              enabledRewards={enabledRewards}
              onToggle={toggleReward}
              rewardOverrides={rewardOverrides}
              onOverride={overrideReward}
              customRewards={customRewards}
              onAddCustom={r => setCustomRewards(prev => [...prev, r])}
              onRemoveCustom={id => setCustomRewards(prev => prev.filter(r => r.id !== id))}
              onBack={() => setStep(3)}
              onLaunch={handleLaunch}
              crtEnabled={crtEnabled}
              onToggleCrt={() => setCrtEnabled(v => !v)}
              uiScale={uiScale}
              onChangeUiScale={setUiScale}
              animatedBg={animatedBg}
              onToggleAnimatedBg={() => setAnimatedBg(v => !v)}
              weekStartDay={weekStartDay}
              onChangeWeekStartDay={setWeekStartDay}
              confirmChores={confirmChores}
              onToggleConfirmChores={() => setConfirmChores(v => !v)}
              displayOrientation={displayOrientation}
              onChangeDisplayOrientation={setDisplayOrientation}
            />
          )}
        </div>

        {step === 1 && (
          <div style={S.footer}>
            <button style={S.btn} onClick={() => setStep(0)}>← Back</button>
            <span style={{ color: '#5a5a8a', fontSize: 'var(--fs-xs)' }}>tap a number above</span>
          </div>
        )}
      </div>
    </div>
  );
}

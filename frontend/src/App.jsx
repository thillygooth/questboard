import React, { useState, useEffect, useCallback, useRef, useMemo, lazy, Suspense } from 'react';
import { REWARDS, BADGES, MONSTER_TAUNTS, POWER_UPS, OVERKILL_CHARGE_GOAL, POWER_TOKEN_CAP, POWER_TOKEN_CHOICES } from './data';
import { todayKey, weekKey, monthKey, dateSeededMonster, getLevelFromXP, critChanceForLevel, luckForLevel, streakMultiplier, dailyBonusChoreId, rollLoot, checkNewBadges, getPlayerTitle, getTitleForBadge, isPowerUpActive, getActivePowerUps, cleanExpiredPowerUps, checkPowerUpTriggers, getChoresFor, choreDoneKey, buildActiveChores, initDungeonMap, dungeonMoveResult, isVacationDay } from './logic';
import { defaultStateValues } from './backup';
import { getDeviceScale, saveDeviceScale } from './deviceScale';
import PlayerCard from './components/PlayerCard';
import ChoreGrid from './components/ChoreGrid';
import RewardGrid from './components/RewardGrid';
import DungeonBackground from './components/DungeonBackground';
import Torches from './components/Torches';
import TileSprite from './components/TileSprite';
import Celebration from './components/Celebration';
import { playHit, playKill, playFanfare, playUndo, playRedeem, playCrit, playKeyPickup, isMuted, setMuted } from './sounds';

// Code-split the heavy, conditionally-rendered views so a low-end device only
// parses+evaluates them when first opened. SetupWizard in particular is large
// and unused on a normal launch. The core chores view (PlayerCard/ChoreGrid)
// stays eager so the default screen has no loading gap.
const HistoryTab = lazy(() => import('./components/HistoryTab'));
const BountyBoard = lazy(() => import('./components/BountyBoard'));
const DungeonMap = lazy(() => import('./components/DungeonMap'));
const SetupWizard = lazy(() => import('./components/SetupWizard'));
const DataManager = lazy(() => import('./components/DataManager'));

const API = '/api';
const DEVICE_SCALE_OPTIONS = [
  { id: 'default', label: 'Use shared default' },
  { id: 'mini',    label: 'Mini (100%)' },
  { id: 'heroic',  label: 'Heroic (125%)' },
  { id: 'epic',    label: 'Epic (150%)' },
];

// Single source of truth for the relative UI emphasis factor. Layout responds
// proportionally through CSS variables (never browser zoom or transforms).
function scaleFactorFor(scale) {
  return scale === 'heroic' ? 1.25 : scale === 'epic' ? 1.5 : 1;
}

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false
  );
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else mq.removeListener(onChange);
    };
  }, [query]);
  return matches;
}

function makeDefaultState(players) {
  return {
    ...defaultStateValues(players),
    weekKey: '',
    todayKey: '',
    monthKey: '',
  };
}

function enabledPowerTokenChoices(powerUpSettings) {
  const settings = powerUpSettings || {};
  const enabled = POWER_TOKEN_CHOICES.filter(id => settings[id]?.enabled !== false);
  return enabled.length ? enabled : POWER_TOKEN_CHOICES;
}

function powerUpCounts(state, player, activeChores, newStreak = 0) {
  const playerChores = getChoresFor(player, activeChores);
  const dailies = playerChores.filter(c => c.freq === 'daily');
  const dailyDone = state.dailyDone || {};
  const weeklyDone = state.weeklyDone || {};
  const monthlyDone = state.monthlyDone || {};
  const dailyChores = dailies.filter(c => dailyDone[choreDoneKey(c, player.id)]).length;
  return {
    dailyChores,
    weeklyChores: playerChores.filter(c => c.freq === 'weekly' && weeklyDone[choreDoneKey(c, player.id)]).length,
    monthlyChores: playerChores.filter(c => c.freq === 'monthly' && monthlyDone[choreDoneKey(c, player.id)]).length,
    killStreak: newStreak || 0,
    allDailiesDone: dailies.length > 0 && dailyChores >= dailies.length ? 1 : 0,
  };
}

function applyPowerUpTriggers(state, player, activeChores, powerUpSettings, newStreak = 0) {
  const settings = powerUpSettings || {};
  const triggered = checkPowerUpTriggers(settings, powerUpCounts(state, player, activeChores, newStreak));
  const granted = [];
  const active = state.activePowerUps?.[player.id] || [];
  const now = Date.now();
  let activePowerUps = state.activePowerUps || {};
  let forgedRewards = state.forgedRewards || [];

  for (const id of triggered) {
    const def = POWER_UPS.find(p => p.id === id);
    if (!def || settings[id]?.enabled === false) continue;
    if (def.effectType === 'instant') {
      if (id === 'forge_reward') {
        const reward = { id: `forged_${now}_${player.id}`, name: 'Forged Reward', icon: '🎁', cost: 0, desc: 'Free custom reward — pick anything!', who: 'all', forgedBy: player.name };
        forgedRewards = [...forgedRewards, reward];
        granted.push({ id, reward });
      }
      continue;
    }
    if (isPowerUpActive(activePowerUps, player.id, id)) continue;
    const durationHours = settings[id]?.durationHours ?? 24;
    if (durationHours <= 0) continue;
    const activated = { id, activatedAt: now, durationHours };
    activePowerUps = { ...activePowerUps, [player.id]: [...active, activated] };
    active.push(activated);
    granted.push({ id, activatedAt: now });
  }
  return {
    state: { ...state, activePowerUps, forgedRewards },
    granted,
  };
}

function applyAutoResets(raw, players, weekStartDay = 1, vacation = null, powerUpSettings = null) {
  const state = { ...makeDefaultState(players), ...raw };

  // migrate old points field to gold
  if (raw.points && !raw.gold) state.gold = raw.points;

  let changed = false;
  const penaltyMsgs = [];

  if (state.todayKey !== todayKey()) {
    const yKey = state.todayKey;
    const zeros = Object.fromEntries(players.map(p => [p.id, 0]));
    const newStreaks = { ...zeros, ...(state.streaks || {}) };

    if (yKey) {
      players.forEach(pl => {
        const storedLevel = state.monsterLevel?.[pl.id]?.[yKey];
        const plLevel = typeof storedLevel === 'number' ? storedLevel : getLevelFromXP(state.xp?.[pl.id] || 0).level;
        const m = dateSeededMonster(pl, yKey, plLevel);
        const dmg = (state.monsterDamage?.[pl.id]?.[yKey]) || 0;
        if (dmg >= m.maxHP) {
          newStreaks[pl.id] = (newStreaks[pl.id] || 0) + 1;
        } else if (isVacationDay(yKey, vacation)) {
          // Away from home: the monster doesn't strike. No gold penalty, and the
          // kill streak is left frozen (newStreaks already holds the prior value).
        } else {
          newStreaks[pl.id] = 0;
          const pKey = `${pl.id}_${yKey}`;
          const shieldActive = isPowerUpActive(state.activePowerUps, pl.id, 'shield_aura');
          if (!shieldActive && !(state.monsterPenalties || {})[pKey]) {
            state.gold = { ...state.gold, [pl.id]: Math.max(0, (state.gold[pl.id] || 0) - m.atk) };
            state.monsterPenalties = { ...state.monsterPenalties, [pKey]: true };
            state.history = [...(state.history || []), { type: 'penalty', player: pl.name, playerId: pl.id, name: m.name, pts: m.atk, ts: Date.now() }];
            const taunt = MONSTER_TAUNTS[m.id] || `${m.name} attacks!`;
            penaltyMsgs.push(`⚠ ${pl.name}: ${taunt} -${m.atk} gold`);
          }
        }
      });
    }

    // Track penalty-free days and check badges
    players.forEach(pl => {
      const prog = state.badgeProgress?.[pl.id] || { monsters_killed: 0, rewards_redeemed: 0, lucky_count: 0, penalty_free_days: 0 };
      const hadPenalty = penaltyMsgs.some(msg => msg.includes(pl.name));
      const newPfd = hadPenalty ? 0 : (prog.penalty_free_days || 0) + 1;
      const newProg = { ...prog, penalty_free_days: newPfd };
      const existingBadges = state.badges?.[pl.id] || [];
      const newBadgeIds = checkNewBadges(existingBadges, {
        streak: newStreaks[pl.id] || 0,
        gold: state.gold?.[pl.id] || 0,
        monstersKilled: prog.monsters_killed || 0,
        rewardsRedeemed: prog.rewards_redeemed || 0,
        luckyCount: prog.lucky_count || 0,
        penaltyFreeDays: newPfd,
      });
      state.badgeProgress = { ...state.badgeProgress, [pl.id]: newProg };
      if (newBadgeIds.length) {
        state.badges = { ...state.badges, [pl.id]: [...existingBadges, ...newBadgeIds] };
      }
    });

    // Auto-activate stored power tokens at day reset (respect configured power-up settings)
    players.forEach(pl => {
      const tokens = state.storedPowerTokens?.[pl.id] || 0;
      if (tokens <= 0) return;
      const settings = powerUpSettings || {};
      const enabledChoices = enabledPowerTokenChoices(settings);
      const rewardId = enabledChoices[Math.floor(Math.random() * enabledChoices.length)];
      const pu = rewardId ? POWER_UPS.find(p => p.id === rewardId) : null;
      if (pu) {
        const existing = state.activePowerUps?.[pl.id] || [];
        const alreadyActive = existing.some(a => a.id === rewardId && (a.durationHours === 0 || Date.now() < a.activatedAt + a.durationHours * 3600000));
        if (!alreadyActive) {
          const cfg = settings[rewardId] || {};
          const durationHours = pu.effectType === 'instant' ? 0 : (cfg.durationHours ?? 24);
          const activated = { id: rewardId, activatedAt: Date.now(), durationHours };
          state.activePowerUps = { ...(state.activePowerUps || {}), [pl.id]: [...existing, activated] };
          state.history = [...(state.history || []), { type: 'powerup', player: pl.name, playerId: pl.id, name: pu.name, icon: pu.icon, ts: Date.now() }];
        }
      }
      state.storedPowerTokens = { ...(state.storedPowerTokens || {}), [pl.id]: Math.max(0, tokens - 1) };
    });

    // Clean up expired power-ups
    state.activePowerUps = cleanExpiredPowerUps(state.activePowerUps);

    state.streaks = newStreaks;
    state.dailyDone = {};
    state.todayKey = todayKey();
    state.damageLog = {};
    state.overkillCharge = { ...zeros, ...(state.overkillCharge || {}) };
    // Snapshot monster levels for yesterday (if needed) and today for stable evaluation
    state.monsterLevel = { ...(state.monsterLevel || {}) };
    players.forEach(pl => {
      const levels = { ...(state.monsterLevel[pl.id] || {}) };
      if (yKey && typeof levels[yKey] !== 'number') {
        levels[yKey] = getLevelFromXP(state.xp?.[pl.id] || 0).level;
      }
      if (typeof levels[state.todayKey] !== 'number') {
        levels[state.todayKey] = getLevelFromXP(state.xp?.[pl.id] || 0).level;
      }
      state.monsterLevel[pl.id] = levels;
    });
    // Dungeon persists — just grant daily bonus moves instead of resetting
    if (!state.dungeonMaps) state.dungeonMaps = {};
    players.forEach(pl => {
      const dm = state.dungeonMaps[pl.id];
      const bonusMoves = 5 + Math.floor(Math.random() * 6);
      if (dm?.grid) {
        const floors = { ...(dm.floors || {}) };
        const next = { ...dm, pendingMoves: (dm.pendingMoves || 0) + bonusMoves, dayKey: state.todayKey, floors };
        floors[next.floor || 1] = { ...(floors[next.floor || 1] || {}), grid: next.grid, pos: next.pos, startPos: next.startPos, stairsUpPos: next.stairsUpPos, stairsDownPos: next.stairsDownPos, keyPos: next.keyPos, chestPos: next.chestPos, explored: [...(next.explored || [])], activeMonster: next.activeMonster || null, hasKey: !!next.hasKey, lockedChestOpened: !!next.lockedChestOpened };
        state.dungeonMaps[pl.id] = next;
      } else {
        state.dungeonMaps[pl.id] = { ...initDungeonMap(state.todayKey, 1), pendingMoves: bonusMoves };
      }
    });
    changed = true;
  }

  if (state.weekKey !== weekKey(weekStartDay)) {
    state.weeklyDone = {};
    state.weekKey = weekKey(weekStartDay);
    state.weeklyGold = Object.fromEntries(players.map(p => [p.id, 0]));
    changed = true;
  }

  if (state.monthKey !== monthKey()) {
    state.monthlyDone = {};
    state.monthKey = monthKey();
    changed = true;
  }

  // Ensure all players have a valid BSP-grid dungeon map (and floor snapshot)
  if (!state.dungeonMaps) state.dungeonMaps = {};
  players.forEach(pl => {
    const dm = state.dungeonMaps[pl.id];
    if (!dm || !dm.grid) {
      const startMoves = 5 + Math.floor(Math.random() * 6);
      state.dungeonMaps[pl.id] = { ...initDungeonMap(state.todayKey || todayKey(), 1), pendingMoves: startMoves };
      changed = true;
    } else if (!dm.floors || !dm.floors[dm.floor || 1]) {
      const floors = { ...(dm.floors || {}) };
      floors[dm.floor || 1] = {
        grid: dm.grid, pos: dm.pos, startPos: dm.startPos, stairsUpPos: dm.stairsUpPos, stairsDownPos: dm.stairsDownPos,
        keyPos: dm.keyPos, chestPos: dm.chestPos, explored: [...(dm.explored || [])], activeMonster: dm.activeMonster || null,
        hasKey: !!dm.hasKey, lockedChestOpened: !!dm.lockedChestOpened,
      };
      state.dungeonMaps[pl.id] = { ...dm, floors };
      changed = true;
    }
  });

  return { state, changed, penaltyMsgs };
}

// Pick a projected overkill reward (deterministic per player+day)
function getProjectedOverkillReward(playerId, powerUpSettings) {
  const choices = enabledPowerTokenChoices(powerUpSettings);
  const hash = `${playerId}${todayKey()}`.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return choices[hash % choices.length];
}

function PinModal({ adminPin, onSuccess, onCancel }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  function check() {
    if (pin === adminPin) { onSuccess(); }
    else { setError(true); setPin(''); }
  }
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(5,5,18,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'max(8px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left))', zIndex: 300 }}>
      <div style={{ background: '#13132a', border: '2px solid #3a3a6e', borderRadius: 4, padding: 'clamp(16px, 3vw, 28px)', width: 'min(360px, 100%)', textAlign: 'center' }}>
        <div style={{ color: '#f5c870', fontSize: 'var(--fs-md)', marginBottom: 'var(--sp-lg)', letterSpacing: 1 }}>ADMIN PIN</div>
        <input
          type="password"
          inputMode="numeric"
          maxLength={4}
          value={pin}
          onChange={e => { setPin(e.target.value.replace(/\D/g, '')); setError(false); }}
          onKeyDown={e => e.key === 'Enter' && check()}
          autoFocus
          style={{ background: '#0d0d20', border: `1px solid ${error ? '#8a3a3a' : '#3a3a6e'}`, color: '#c8d0e0', padding: '8px 12px', fontSize: 'var(--fs-xl)', width: '100%', minHeight: 'var(--touch-min)', boxSizing: 'border-box', textAlign: 'center', letterSpacing: 8, marginBottom: 8 }}
          placeholder="••••"
        />
        {error && <div style={{ color: '#c08080', fontSize: 'var(--fs-xs)', marginBottom: 8 }}>Incorrect PIN</div>}
        <div style={{ display: 'flex', gap: 8, marginTop: 'var(--sp-lg)' }}>
          <button style={{ flex: 1, background: '#2a2a4e', border: '1px solid #4a4a7e', color: '#c8d0e0', padding: 8, minHeight: 'var(--touch-min)', cursor: 'pointer', fontSize: 'var(--fs-sm)', touchAction: 'manipulation' }} onClick={onCancel}>Cancel</button>
          <button style={{ flex: 1, background: '#4a3a0a', border: '1px solid #f5c870', color: '#f5c870', padding: 8, minHeight: 'var(--touch-min)', cursor: 'pointer', fontSize: 'var(--fs-sm)', touchAction: 'manipulation' }} onClick={check}>Unlock</button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [config, setConfig] = useState(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [serverState, setServerState] = useState(null);
  const [selected, setSelected] = useState(null);
  const [myPlayerId, setMyPlayerId] = useState(() => localStorage.getItem('myPlayerId') || null);
  const [currentTab, setCurrentTab] = useState('chores');
  const [toast, setToast] = useState({ msg: '', visible: false });
  const [loading, setLoading] = useState(true);
  const [lastHits, setLastHits] = useState({});
  const [celebration, setCelebration] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [menuOpen, setMenuOpen] = useState(false);
  const [scaleMenuOpen, setScaleMenuOpen] = useState(false);
  const [dataModalTab, setDataModalTab] = useState(null);
  const [deviceScale, setDeviceScale] = useState(getDeviceScale);
  const isNarrow = useMediaQuery('(max-width: 1200px)');
  const [adminUnlocked, setAdminUnlocked] = useState(() => sessionStorage.getItem('adminUnlocked') === '1');
  const [pinPrompt, setPinPrompt] = useState(null);
  const lastActionAt = useRef(0);
  const lastChoreAt = useRef(0);
  const comboRef = useRef(0);
  const [comboDisplay, setComboDisplay] = useState(0);

  const players = config?.players ?? [];

  // Focused-device view: keep myPlayerId valid and auto-select on load.
  // Wait for config before validating, otherwise the first render (config
  // still null → players []) would clear a valid saved player.
  useEffect(() => {
    if (!config || !myPlayerId) return;
    if (players.find(p => p.id === myPlayerId)) {
      setSelected(myPlayerId);
    } else {
      localStorage.removeItem('myPlayerId');
      setMyPlayerId(null);
    }
  }, [config, myPlayerId, players]);

  const setMyPlayer = useCallback((id) => {
    localStorage.setItem('myPlayerId', id);
    setMyPlayerId(id);
    setSelected(id);
  }, []);

  const clearMyPlayer = useCallback(() => {
    localStorage.removeItem('myPlayerId');
    setMyPlayerId(null);
  }, []);

  const visiblePlayers = myPlayerId ? players.filter(p => p.id === myPlayerId) : players;

  const activeRewards = useMemo(() => {
    if (!config) return REWARDS;
    const enabled = new Set(config.enabledRewards ?? REWARDS.map(r => r.id));
    const overrides = config.rewardOverrides ?? {};
    const base = REWARDS
      .filter(r => enabled.has(r.id))
      .map(r => overrides[r.id] ? { ...r, ...overrides[r.id] } : r);
    return [...base, ...(config.customRewards ?? [])];
  }, [config]);

  const allActiveRewards = useMemo(
    () => [...activeRewards, ...(serverState?.forgedRewards ?? [])],
    [activeRewards, serverState?.forgedRewards]
  );

  const activeChores = useMemo(() => buildActiveChores(config), [config]);

  const bonusChoreId = useMemo(() => {
    if (!activeChores.length) return null;
    return dailyBonusChoreId(activeChores.map(c => c.id), todayKey());
  }, [activeChores]);

  const showToast = useCallback((msg) => {
    setToast({ msg, visible: true });
    setTimeout(() => setToast(t => ({ ...t, visible: false })), 2500);
  }, []);

  const requireAdmin = useCallback((action) => {
    if (!config?.adminPin || adminUnlocked) { action(); return; }
    setPinPrompt({ onSuccess: () => { sessionStorage.setItem('adminUnlocked', '1'); setAdminUnlocked(true); setPinPrompt(null); action(); } });
  }, [config?.adminPin, adminUnlocked]);

  useEffect(() => {
    if (!config?.adminPin) { sessionStorage.removeItem('adminUnlocked'); setAdminUnlocked(false); }
  }, [config?.adminPin]);

  const saveState = useCallback(async (state) => {
    try {
      await fetch(`${API}/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state),
      });
    } catch (e) {
      console.error('Save failed', e);
    }
  }, []);

  // Initial load: fetch config, then game state
  useEffect(() => {
    async function init() {
      try {
        const cfgRes = await fetch(`${API}/config`);
        const cfg = await cfgRes.json();

        if (cfg.needs_setup) {
          setNeedsSetup(true);
          setLoading(false);
          return;
        }

        setConfig(cfg);

        const stateRes = await fetch(`${API}/state`);
        const fetched = await stateRes.json();
        const { state: after, changed, penaltyMsgs } = applyAutoResets(fetched, cfg.players, cfg.weekStartDay ?? 1, cfg.vacation, cfg.powerUpSettings || null);

        if (changed) {
          await fetch(`${API}/state`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(after),
          });
        }

        setServerState(after);
        if (penaltyMsgs.length) setTimeout(() => showToast(penaltyMsgs[0]), 800);
      } catch (e) {
        console.error('Init failed', e);
      }
      setLoading(false);
    }
    init();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lastRawRef = useRef('');
  const loadState = useCallback(async () => {
    if (Date.now() - lastActionAt.current < 3000) return;
    try {
      const res = await fetch(`${API}/state`);
      const text = await res.text();
      const fetched = JSON.parse(text);
      const wsd = config?.weekStartDay ?? 1;
      // Skip the whole re-render when the server state is byte-identical to what
      // we last applied and no date-boundary reset is pending. Keeps an idle wall
      // display from reconciling the entire tree (and competing with the
      // background animation) every 5s when nothing has actually changed.
      const datesCurrent = fetched.todayKey === todayKey()
        && fetched.weekKey === weekKey(wsd)
        && fetched.monthKey === monthKey();
      if (text === lastRawRef.current && datesCurrent) return;
      lastRawRef.current = text;
      const { state: after, changed } = applyAutoResets(fetched, players, wsd, config?.vacation, config?.powerUpSettings || null);
      if (changed) await saveState(after);
      setServerState(after);
    } catch (e) {
      console.error('Poll failed', e);
    }
  }, [players, saveState, config?.weekStartDay, config?.vacation, config?.powerUpSettings]);

  useEffect(() => {
    if (!config) return;
    const id = setInterval(loadState, 5000);
    return () => clearInterval(id);
  }, [loadState, config]);

  const updateState = useCallback(async (newState) => {
    lastActionAt.current = Date.now();
    setServerState(newState);
    await saveState(newState);
  }, [saveState]);

  const selectPlayer = useCallback((id) => {
    setSelected(prev => prev === id ? null : id);
  }, []);

  const claimChore = useCallback(async (choreId) => {
    if (!selected || !serverState) return;
    const chore = activeChores.find(c => c.id === choreId);

    // Optional confirmation to prevent accidental taps
    if (config?.confirmChores && !confirm(`Complete ${chore.name}?`)) return;
    const storeKey = chore.freq === 'daily' ? 'dailyDone' : chore.freq === 'weekly' ? 'weeklyDone' : 'monthlyDone';
    const store = serverState[storeKey];
    const doneKey = choreDoneKey(chore, selected);
    if (store[doneKey]) return;

    const player = players.find(p => p.id === selected);
    const tKey = todayKey();
    const playerXpForMonster = serverState.xp?.[selected] || 0;
    const playerLevelForMonster = getLevelFromXP(playerXpForMonster).level;
    // Lock monster level for this day so rollover/undo uses the same monster.
    const lockedLevel = serverState.monsterLevel?.[selected]?.[tKey] ?? playerLevelForMonster;
    const m = dateSeededMonster(player, tKey, lockedLevel);
    const totalDmg = (serverState.monsterDamage?.[selected]?.[tKey]) || 0;
    const monsterAlreadyDefeated = totalDmg >= m.maxHP;

    // Combo tracking (in-memory only, not persisted)
    const now = Date.now();
    if (now - lastChoreAt.current < 8000) {
      comboRef.current = Math.min(comboRef.current + 1, 10);
    } else {
      comboRef.current = 1;
    }
    lastChoreAt.current = now;
    const combo = comboRef.current;
    setComboDisplay(combo);
    setTimeout(() => setComboDisplay(c => c === combo ? 0 : c), 4000);

    const playerXp = serverState.xp?.[selected] || 0;
    const { level } = getLevelFromXP(playerXp);

    const hasDoubleDamage = isPowerUpActive(serverState.activePowerUps, selected, 'double_damage');
    const isBonus = choreId === bonusChoreId;
    const isCrit = !monsterAlreadyDefeated && Math.random() < critChanceForLevel(level);
    const comboMult = Math.min(2.5, 1 + (combo - 1) * 0.15);
    const basePts = isBonus ? chore.pts * 2 : chore.pts;
    let actualPts = Math.round((isCrit ? basePts * 2 : basePts) * comboMult);
    if (hasDoubleDamage) actualPts = actualPts * 2;

    // ── Overkill mode: monster already defeated, charge the bar ──────────────
    if (monsterAlreadyDefeated) {
      const prevCharge = serverState.overkillCharge?.[selected] || 0;
      const newCharge = prevCharge + 1;
      const tokenEarned = newCharge >= OVERKILL_CHARGE_GOAL;
      const finalCharge = tokenEarned ? newCharge - OVERKILL_CHARGE_GOAL : newCharge;
      const prevTokens = serverState.storedPowerTokens?.[selected] || 0;
      const newTokens = tokenEarned ? Math.min(POWER_TOKEN_CAP, prevTokens + 1) : prevTokens;
      const historyEntries = [{ type: 'chore', player: player.name, playerId: selected, name: chore.name, pts: actualPts, overkill: true, ts: now }];
      let newState = {
        ...serverState,
        [storeKey]: { ...store, [doneKey]: selected },
        monsterLevel: { ...(serverState.monsterLevel || {}), [selected]: { ...(serverState.monsterLevel?.[selected] || {}), [tKey]: lockedLevel } },
        overkillCharge: { ...(serverState.overkillCharge || {}), [selected]: finalCharge },
        storedPowerTokens: { ...(serverState.storedPowerTokens || {}), [selected]: newTokens },
        history: [...(serverState.history || []), ...historyEntries],
        damageLog: {
          ...(serverState.damageLog || {}),
          [selected]: { ...((serverState.damageLog || {})[selected] || {}), [doneKey]: { pts: actualPts, overkill: true } },
        },
      };
      const puResult = applyPowerUpTriggers(newState, player, activeChores, config?.powerUpSettings, serverState.streaks?.[selected] || 0);
      newState = puResult.state;
      historyEntries.push(...puResult.granted.map(g => ({ type: 'powerup', player: player.name, playerId: selected, name: POWER_UPS.find(p => p.id === g.id)?.name || g.id, ts: now })));
      newState.history = [...(serverState.history || []), ...historyEntries];
      newState.damageLog[selected][doneKey] = {
        pts: actualPts,
        overkill: true,
        undo: {
          historyStart: (serverState.history || []).length,
          prevCharge,
          prevTokens,
          tokenEarned,
          grantedPowerUps: puResult.granted,
        },
      };
      await updateState(newState);
      playHit(chore.pts);
      showToast(tokenEarned
        ? `${player.name}: ⚡ OVERKILL! Power Token banked!`
        : `${player.name}: ⚡ Overkill! ${finalCharge}/${OVERKILL_CHARGE_GOAL} charged`);
      return;
    }

    // ── Normal hit ────────────────────────────────────────────────────────────
    const newTotalDmg = totalDmg + actualPts;
    const hp = Math.max(0, m.maxHP - newTotalDmg);
    const justKilled = hp === 0;

    const currentStreak = serverState.streaks?.[selected] || 0;
    const sMultiplier = streakMultiplier(currentStreak);
    const prestigeBonus = 1 + (serverState.prestige?.[selected] || 0) * 0.05;

    const hasTreasureMagnet = isPowerUpActive(serverState.activePowerUps, selected, 'treasure_magnet');
    const hasGoldRush = isPowerUpActive(serverState.activePowerUps, selected, 'gold_rush');
    const dropMultiplier = hasTreasureMagnet ? 3 : 1;
    const goldMultiplier = hasGoldRush ? 2 : 1;

    const xpGain = justKilled ? Math.max(2, Math.ceil(m.gold / 3)) : 0;
    const newPlayerXp = playerXp + xpGain;
    const { level: newLevel } = getLevelFromXP(newPlayerXp);
    const leveledUp = justKilled && newLevel > level;

    const luck = luckForLevel(level) * (hasTreasureMagnet ? 3 : 1);
    const isLucky = justKilled && Math.random() < Math.min(1, luck);
    const luckyGold = isLucky ? Math.ceil(m.gold * 0.5) : 0;
    const baseKillGold = justKilled ? Math.round(m.gold * sMultiplier * prestigeBonus * goldMultiplier) : 0;
    const totalGoldGain = baseKillGold + luckyGold;

    const loot = rollLoot(dropMultiplier);
    const lootGold = loot?.gold ?? 0;
    const lootXp   = loot?.xp   ?? 0;

    // Dungeon map: multi-chore combat against dungeon monsters, or grant moves
    const dungeonMap = serverState.dungeonMaps?.[selected];
    let dungeonGoldBonus = 0;
    let dungeonKillName = '';
    let dungeonFightMsg = '';
    let newDungeonMaps = serverState.dungeonMaps ?? {};
    if (dungeonMap) {
      if (dungeonMap.activeMonster && (dungeonMap.activeMonster.currentHP ?? 0) > 0) {
        const dm = dungeonMap.activeMonster;
        const newMonsterHP = Math.max(0, dm.currentHP - actualPts);
        if (newMonsterHP === 0) {
          dungeonGoldBonus = dm.gold;
          dungeonKillName = dm.name;
          const newGrid = dungeonMap.grid.map(row => [...row]);
          if (dm.pos) newGrid[dm.pos[1]][dm.pos[0]] = 'floor';
          newDungeonMaps = { ...newDungeonMaps, [selected]: { ...dungeonMap, grid: newGrid, activeMonster: null, pendingMoves: (dungeonMap.pendingMoves || 0) + 3 } };
        } else {
          dungeonFightMsg = `⚔ ${dm.name} HP:${newMonsterHP}/${dm.maxHP}`;
          newDungeonMaps = { ...newDungeonMaps, [selected]: { ...dungeonMap, activeMonster: { ...dm, currentHP: newMonsterHP }, pendingMoves: (dungeonMap.pendingMoves || 0) + 1 } };
        }
      } else if (dungeonMap.activeMonster) {
        // Stale/dead monster with no HP: clean up without paying a reward again.
        newDungeonMaps = { ...newDungeonMaps, [selected]: { ...dungeonMap, activeMonster: null } };
      } else {
        newDungeonMaps = { ...newDungeonMaps, [selected]: { ...dungeonMap, pendingMoves: (dungeonMap.pendingMoves || 0) + 2 } };
      }
    }

    const prog = serverState.badgeProgress?.[selected] || { monsters_killed: 0, rewards_redeemed: 0, lucky_count: 0, penalty_free_days: 0 };
    const newProg = {
      ...prog,
      monsters_killed: justKilled ? prog.monsters_killed + 1 : prog.monsters_killed,
      lucky_count:     isLucky    ? prog.lucky_count + 1     : prog.lucky_count,
    };
    const currentBadges = serverState.badges?.[selected] || [];
    const newGoldTotal = (serverState.gold[selected] || 0) + totalGoldGain + lootGold + dungeonGoldBonus;
    const newBadgeIds = checkNewBadges(currentBadges, {
      streak: currentStreak,
      gold: newGoldTotal,
      monstersKilled: newProg.monsters_killed,
      rewardsRedeemed: newProg.rewards_redeemed,
      luckyCount: newProg.lucky_count,
      penaltyFreeDays: prog.penalty_free_days,
    });

    const newXpMap = { ...(serverState.xp || {}), [selected]: newPlayerXp + lootXp };

    const historyEntries = [
      { type: 'chore', player: player.name, playerId: selected, name: chore.name, pts: actualPts, crit: isCrit, combo: combo > 1 ? combo : undefined, bonus: isBonus || undefined, ts: Date.now() },
      ...(justKilled ? [{ type: 'gold', player: player.name, playerId: selected, name: m.name, pts: totalGoldGain, lucky: isLucky, streak: currentStreak >= 3 ? currentStreak : undefined, ts: Date.now() }] : []),
      ...(loot ? [{ type: 'loot', player: player.name, playerId: selected, name: loot.name, icon: loot.icon, pts: lootGold, xp: lootXp, ts: Date.now() }] : []),
      ...newBadgeIds.map(bid => { const b = BADGES.find(x => x.id === bid); return { type: 'badge', player: player.name, playerId: selected, name: b?.name || bid, icon: b?.icon || '🏅', ts: Date.now() }; }),
    ];

    const historyStart = (serverState.history || []).length;
    const dungeonUndo = dungeonMap ? {
      pendingMoves: dungeonMap.pendingMoves || 0,
      activeMonster: dungeonMap.activeMonster || null,
      killedPos: dungeonMap.activeMonster?.pos || null,
    } : null;
    let newState = {
      ...serverState,
      [storeKey]: { ...store, [doneKey]: selected },
      gold: { ...serverState.gold, [selected]: newGoldTotal },
      xp: newXpMap,
      weeklyGold: { ...(serverState.weeklyGold || {}), [selected]: (serverState.weeklyGold?.[selected] || 0) + totalGoldGain + lootGold },
      badges: { ...(serverState.badges || {}), [selected]: [...currentBadges, ...newBadgeIds] },
      badgeProgress: { ...(serverState.badgeProgress || {}), [selected]: newProg },
      monsterLevel: { ...(serverState.monsterLevel || {}), [selected]: { ...(serverState.monsterLevel?.[selected] || {}), [tKey]: lockedLevel } },
      history: [...(serverState.history || []), ...historyEntries],
      monsterDamage: {
        ...serverState.monsterDamage,
        [selected]: { ...(serverState.monsterDamage?.[selected] || {}), [tKey]: newTotalDmg },
      },
      damageLog: {
        ...(serverState.damageLog || {}),
        [selected]: { ...((serverState.damageLog || {})[selected] || {}) },
      },
      dungeonMaps: newDungeonMaps,
    };

    const puResult = applyPowerUpTriggers(newState, player, activeChores, config?.powerUpSettings, currentStreak);
    newState = puResult.state;
    historyEntries.push(...puResult.granted.map(g => ({
      type: 'powerup', player: player.name, playerId: selected,
      name: POWER_UPS.find(p => p.id === g.id)?.name || g.id, ts: now,
    })));
    if (puResult.granted.length) {
      newState.history = [...(serverState.history || []), ...historyEntries];
    }
    newState.damageLog[selected][doneKey] = {
      pts: actualPts,
      overkill: false,
      undo: {
        historyStart,
        prevGold: serverState.gold[selected] || 0,
        prevXp: playerXp,
        prevWeeklyGold: serverState.weeklyGold?.[selected] || 0,
        prevBadges: currentBadges,
        prevBadgeProgress: prog,
        prevDmg: totalDmg,
        dungeonUndo,
        grantedPowerUps: puResult.granted,
      },
    };

    await updateState(newState);
    setLastHits(prev => ({ ...prev, [selected]: { pts: actualPts, ts: now, crit: isCrit } }));

    if (isCrit && !justKilled) playCrit();
    else if (justKilled) {
      playKill();
      const allDone = players.every(pl => {
        const plLvl = newState.monsterLevel?.[pl.id]?.[tKey] ?? getLevelFromXP(newState.xp?.[pl.id] || 0).level;
        const plM = dateSeededMonster(pl, tKey, plLvl);
        const plDmg = (newState.monsterDamage?.[pl.id]?.[tKey]) || 0;
        return plDmg >= plM.maxHP;
      });
      if (allDone) setTimeout(() => { playFanfare(); setCelebration(true); }, 600);
    } else {
      playHit(chore.pts);
    }

    const comboTag  = combo > 1            ? ` x${combo} COMBO!`                                   : '';
    const critTag   = isCrit               ? ' CRIT!'                                               : '';
    const bonusTag  = isBonus              ? ' BONUS!'                                              : '';
    const levelTag  = leveledUp            ? ` LVL UP ${newLevel}!`                                 : '';
    const luckyTag  = isLucky              ? ` +${luckyGold} lucky gold!`                           : '';
    const streakTag = justKilled && currentStreak >= 3 ? ` ${currentStreak}-day streak x${sMultiplier}!` : '';
    const lootTag   = loot                 ? ` ${loot.icon} Found ${loot.name}!`                    : '';
    const badgeTag  = newBadgeIds.length   ? ` 🏅 ${BADGES.find(b => b.id === newBadgeIds[0])?.name}!` : '';
    const dungeonTag = dungeonGoldBonus > 0 ? ` [☠ ${dungeonKillName} +${dungeonGoldBonus}g]` : dungeonFightMsg ? ` [${dungeonFightMsg}]` : '';

    const msg = justKilled
      ? `${player.name} slew ${m.name}!${critTag} +${totalGoldGain}g${streakTag}${luckyTag}${lootTag}${levelTag}${badgeTag}${dungeonTag}`
      : `${player.name} hits for ${actualPts}!${critTag}${comboTag}${bonusTag} HP:${hp}/${m.maxHP}${lootTag}${dungeonTag}`;
    showToast(msg);
  }, [selected, serverState, players, activeChores, bonusChoreId, updateState, showToast]);

  const unclaimChore = useCallback(async (choreId) => {
    if (!selected || !serverState) return;
    const chore = activeChores.find(c => c.id === choreId);
    const storeKey = chore.freq === 'daily' ? 'dailyDone' : chore.freq === 'weekly' ? 'weeklyDone' : 'monthlyDone';
    const store = serverState[storeKey];
    const doneKey = choreDoneKey(chore, selected);
    const claimedBy = store[doneKey];
    if (!claimedBy || claimedBy !== selected) return;

    const player = players.find(p => p.id === selected);
    const tKey = todayKey();

    // Look up actual pts and the recorded undo delta from damageLog
    const logEntry = serverState.damageLog?.[selected]?.[doneKey];
    const wasOverkill = typeof logEntry === 'object' ? !!logEntry.overkill : false;
    const actualPts = typeof logEntry === 'object' ? logEntry.pts : (logEntry ?? chore.pts);
    const undo = typeof logEntry === 'object' ? logEntry.undo : null;

    const updatedStore = { ...store };
    delete updatedStore[doneKey];

    const newDamageLog = { ...(serverState.damageLog || {}) };
    if (newDamageLog[selected]) {
      newDamageLog[selected] = { ...newDamageLog[selected] };
      delete newDamageLog[selected][doneKey];
    }

    let newState;
    if (undo) {
      newState = { ...serverState, [storeKey]: updatedStore, damageLog: newDamageLog };
      if (undo.historyStart != null) newState.history = (serverState.history || []).slice(0, undo.historyStart);
      if (undo.prevGold != null) newState.gold = { ...serverState.gold, [selected]: Math.max(0, undo.prevGold) };
      if (undo.prevXp != null) newState.xp = { ...serverState.xp, [selected]: undo.prevXp };
      if (undo.prevWeeklyGold != null) newState.weeklyGold = { ...(serverState.weeklyGold || {}), [selected]: undo.prevWeeklyGold };
      if (undo.prevBadges) newState.badges = { ...(serverState.badges || {}), [selected]: undo.prevBadges };
      if (undo.prevBadgeProgress) newState.badgeProgress = { ...(serverState.badgeProgress || {}), [selected]: undo.prevBadgeProgress };
      if (undo.prevDmg != null) {
        newState.monsterDamage = { ...(serverState.monsterDamage || {}), [selected]: { ...(serverState.monsterDamage?.[selected] || {}), [tKey]: undo.prevDmg } };
      }
      if (undo.prevCharge != null) newState.overkillCharge = { ...(serverState.overkillCharge || {}), [selected]: undo.prevCharge };
      if (undo.tokenEarned) {
        newState.storedPowerTokens = { ...(serverState.storedPowerTokens || {}), [selected]: Math.max(0, (serverState.storedPowerTokens?.[selected] || 0) - 1) };
      }
      if (undo.dungeonUndo) {
        const dm = serverState.dungeonMaps?.[selected];
        if (dm) {
          const grid = dm.grid.map(row => [...row]);
          if (undo.dungeonUndo.killedPos) grid[undo.dungeonUndo.killedPos[1]][undo.dungeonUndo.killedPos[0]] = 'monster';
          const updatedDm = { ...dm, grid, pendingMoves: undo.dungeonUndo.pendingMoves, activeMonster: undo.dungeonUndo.activeMonster };
          const floors = { ...(dm.floors || {}) };
          floors[updatedDm.floor || 1] = { ...(floors[updatedDm.floor || 1] || {}), grid, activeMonster: updatedDm.activeMonster };
          newState.dungeonMaps = { ...(serverState.dungeonMaps || {}), [selected]: { ...updatedDm, floors } };
        }
      }
      if (undo.grantedPowerUps?.length) {
        let activePowerUps = serverState.activePowerUps || {};
        let forgedRewards = serverState.forgedRewards || [];
        for (const g of undo.grantedPowerUps) {
          if (g.reward) forgedRewards = forgedRewards.filter(r => r.id !== g.reward.id);
          else if (g.activatedAt != null) {
            activePowerUps = { ...activePowerUps, [selected]: (activePowerUps[selected] || []).filter(p => !(p.id === g.id && p.activatedAt === g.activatedAt)) };
          }
        }
        newState.activePowerUps = activePowerUps;
        newState.forgedRewards = forgedRewards;
      }
    } else if (wasOverkill) {
      const prevCharge = serverState.overkillCharge?.[selected] || 0;
      newState = {
        ...serverState,
        [storeKey]: updatedStore,
        overkillCharge: { ...(serverState.overkillCharge || {}), [selected]: Math.max(0, prevCharge - 1) },
        damageLog: newDamageLog,
      };
    } else {
      // Legacy log entry without undo metadata: approximate rollback
      const unclaimLevel = serverState.monsterLevel?.[selected]?.[tKey] ?? getLevelFromXP(serverState.xp?.[selected] || 0).level;
      const m = dateSeededMonster(player, tKey, unclaimLevel);
      const prevDmg = (serverState.monsterDamage?.[selected]?.[tKey]) || 0;
      const newDmg = Math.max(0, prevDmg - actualPts);
      const wasKillShot = prevDmg >= m.maxHP && newDmg < m.maxHP;
      newState = {
        ...serverState,
        [storeKey]: updatedStore,
        gold: wasKillShot
          ? { ...serverState.gold, [selected]: Math.max(0, (serverState.gold[selected] || 0) - m.gold) }
          : serverState.gold,
        monsterDamage: {
          ...serverState.monsterDamage,
          [selected]: { ...(serverState.monsterDamage?.[selected] || {}), [tKey]: newDmg },
        },
        damageLog: newDamageLog,
      };
    }

    await updateState(newState);
    playUndo();
    showToast(`${player.name} undid: ${chore.name}`);
  }, [selected, serverState, players, activeChores, updateState, showToast]);

  const redeemReward = useCallback(async (rewardId) => {
    if (!selected || !serverState) return;
    const reward = allActiveRewards.find(r => r.id === rewardId);
    const player = players.find(p => p.id === selected);
    const gold = serverState.gold[selected] || 0;
    if (gold < reward.cost) return;
    if (!confirm(`Redeem "${reward.name}" for ${reward.cost} gold?`)) return;

    const prog = serverState.badgeProgress?.[selected] || { monsters_killed: 0, rewards_redeemed: 0, lucky_count: 0, penalty_free_days: 0 };
    const newProg = { ...prog, rewards_redeemed: prog.rewards_redeemed + 1 };
    const currentBadges = serverState.badges?.[selected] || [];
    const newBadgeIds = checkNewBadges(currentBadges, {
      streak: serverState.streaks?.[selected] || 0,
      gold: gold - reward.cost,
      monstersKilled: prog.monsters_killed,
      rewardsRedeemed: newProg.rewards_redeemed,
      luckyCount: prog.lucky_count,
      penaltyFreeDays: prog.penalty_free_days,
    });

    const newState = {
      ...serverState,
      gold: { ...serverState.gold, [selected]: gold - reward.cost },
      badgeProgress: { ...(serverState.badgeProgress || {}), [selected]: newProg },
      badges: { ...(serverState.badges || {}), [selected]: [...currentBadges, ...newBadgeIds] },
      history: [...(serverState.history || []), { type: 'reward', player: player.name, playerId: selected, name: reward.name, pts: reward.cost, ts: Date.now() }],
      ...(reward.forgedBy ? { forgedRewards: (serverState.forgedRewards || []).filter(r => r.id !== reward.id) } : {}),
    };

    await updateState(newState);
    playRedeem();
    const badgeTag = newBadgeIds.length ? ` 🏅 ${BADGES.find(b => b.id === newBadgeIds[0])?.name}!` : '';
    showToast(`${player.name} redeemed: ${reward.name}!${badgeTag}`);
  }, [selected, serverState, players, allActiveRewards, updateState, showToast]);

  const handlePrestige = useCallback(async (playerId) => {
    if (!serverState) return;
    const player = players.find(p => p.id === playerId);
    const xp = serverState.xp?.[playerId] || 0;
    const { level } = getLevelFromXP(xp);
    if (level < 10) return;
    if (!confirm(`${player.name} will prestige! XP resets to 0 but you earn +5% gold on every kill forever. Continue?`)) return;
    const currentPrestige = (serverState.prestige?.[playerId] || 0) + 1;
    const currentBadges = serverState.badges?.[playerId] || [];
    const newBadges = currentBadges.includes('prestige_1') ? currentBadges : [...currentBadges, 'prestige_1'];
    const newState = {
      ...serverState,
      xp: { ...serverState.xp, [playerId]: 0 },
      prestige: { ...(serverState.prestige || {}), [playerId]: currentPrestige },
      badges: { ...(serverState.badges || {}), [playerId]: newBadges },
      history: [...(serverState.history || []), { type: 'badge', player: player.name, playerId: playerId, name: 'Prestige', icon: '🌟', ts: Date.now() }],
    };
    await updateState(newState);
    showToast(`${player.name} prestiged! +${currentPrestige * 5}% gold bonus forever! ⭐`);
  }, [serverState, players, updateState, showToast]);

  const handleSelectTitle = useCallback(async (playerId, badgeId) => {
    if (!serverState) return;
    const newState = {
      ...serverState,
      selectedTitles: { ...(serverState.selectedTitles || {}), [playerId]: badgeId },
    };
    await updateState(newState);
  }, [serverState, updateState]);

  const createBounty = useCallback(async (title, icon, gold, assignedTo) => {
    if (!selected || !serverState) return;
    const player = players.find(p => p.id === selected);
    const playerGold = serverState.gold[selected] || 0;
    const rewardGold = Number(gold);
    if (!Number.isInteger(rewardGold) || rewardGold < 1 || playerGold < rewardGold) return;
    const bounty = {
      id: `bounty_${Date.now()}`,
      title,
      icon,
      gold: rewardGold,
      createdBy: selected,
      assignedTo: assignedTo || null,
      createdAt: Date.now(),
      completedAt: null,
      completedBy: null,
    };
    const newState = {
      ...serverState,
      gold: { ...serverState.gold, [selected]: playerGold - rewardGold },
      bounties: [...(serverState.bounties || []), bounty],
      history: [...(serverState.history || []), { type: 'bounty_post', player: player.name, playerId: selected, name: title, pts: rewardGold, ts: Date.now() }],
    };
    await updateState(newState);
    showToast(`${player.name} posted: ${title} (${rewardGold}g offered)`);
  }, [selected, serverState, players, updateState, showToast]);

  const claimBounty = useCallback(async (bountyId) => {
    if (!selected || !serverState) return;
    const bounty = (serverState.bounties || []).find(b => b.id === bountyId);
    if (!bounty || bounty.completedAt) return;
    if (bounty.createdBy === selected) return;
    if (bounty.assignedTo && bounty.assignedTo !== selected) return;
    const player = players.find(p => p.id === selected);
    const newState = {
      ...serverState,
      gold: { ...serverState.gold, [selected]: (serverState.gold[selected] || 0) + bounty.gold },
      bounties: (serverState.bounties || []).map(b =>
        b.id === bountyId ? { ...b, completedAt: Date.now(), completedBy: selected } : b
      ),
      history: [...(serverState.history || []), { type: 'bounty_complete', player: player.name, playerId: selected, name: bounty.title, pts: bounty.gold, ts: Date.now() }],
    };
    await updateState(newState);
    playRedeem();
    showToast(`${player.name} completed bounty: ${bounty.title}! +${bounty.gold}g`);
  }, [selected, serverState, players, updateState, showToast]);

  const cancelBounty = useCallback(async (bountyId) => {
    if (!selected || !serverState) return;
    const bounty = (serverState.bounties || []).find(b => b.id === bountyId);
    if (!bounty || bounty.createdBy !== selected || bounty.completedAt) return;
    const player = players.find(p => p.id === selected);
    const newState = {
      ...serverState,
      gold: { ...serverState.gold, [selected]: (serverState.gold[selected] || 0) + bounty.gold },
      bounties: (serverState.bounties || []).filter(b => b.id !== bountyId),
      history: [...(serverState.history || []), { type: 'bounty_cancel', player: player.name, playerId: selected, name: bounty.title, pts: bounty.gold, ts: Date.now() }],
    };
    await updateState(newState);
    showToast(`${player.name} canceled: ${bounty.title} (+${bounty.gold}g returned)`);
  }, [selected, serverState, players, updateState, showToast]);

  const handleDungeonMove = useCallback(async (playerId, dx, dy) => {
    if (!serverState) return;
    const player = players.find(p => p.id === playerId);
    const dungeonMap = serverState.dungeonMaps?.[playerId];
    if (!dungeonMap) return;
    const { level } = getLevelFromXP(serverState.xp?.[playerId] || 0);
    const luck = luckForLevel(level);
    const result = dungeonMoveResult(dungeonMap, dx, dy, todayKey(), player.mode, luck);
    if (!result) return;
    const { newMap, goldDelta, event } = result;
    const newGold = Math.max(0, (serverState.gold[playerId] || 0) + goldDelta);
    const newState = {
      ...serverState,
      gold: { ...serverState.gold, [playerId]: newGold },
      dungeonMaps: { ...serverState.dungeonMaps, [playerId]: newMap },
    };
    if (event) {
      const goldTag = event.gold ? (goldDelta >= 0 ? ` +${event.gold}g` : ` -${event.gold}g`) : '';
      const prefix = event.kind === 'stairs_down' ? '⬇ ' : event.kind === 'stairs_up' ? '⬆ ' : event.kind === 'key' ? '◇ ' : event.kind === 'locked_chest' ? '🔓 ' : '';
      showToast(`${prefix}${player.name}: ${event.label}${goldTag}`);
      if (event.kind === 'key') playKeyPickup();
    }
    await updateState(newState);
  }, [serverState, players, updateState, showToast]);

  const resetWeek = useCallback(async () => {
    if (!confirm('Reset chores, gold, and monsters? History will be kept.')) return;
    const zeros = Object.fromEntries(players.map(p => [p.id, 0]));
    const newState = {
      ...serverState,
      gold: { ...zeros },
      dailyDone: {},
      weeklyDone: {},
      monthlyDone: {},
      monsterDamage: {},
      monsterPenalties: {},
      streaks: { ...zeros },
      damageLog: {},
      overkillCharge: { ...zeros },
      storedPowerTokens: { ...zeros },
      activePowerUps: {},
      forgedRewards: [],
      monsterLevel: {},
    };
    await updateState(newState);
  }, [players, serverState, updateState]);

  const openDataManager = useCallback((tab) => {
    if (tab === 'import' || tab === 'reset') requireAdmin(() => setDataModalTab(tab));
    else setDataModalTab(tab);
  }, [requireAdmin]);

  const applyData = useCallback(async ({ state: nextState, config: nextConfig }) => {
    lastActionAt.current = Date.now();
    lastRawRef.current = '';
    if (nextConfig) {
      await fetch(`${API}/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextConfig),
      });
      setConfig(nextConfig);
    }
    if (nextState) await updateState(nextState);
  }, [updateState]);

  const changeDeviceScale = useCallback((scale) => {
    saveDeviceScale(scale);
    setDeviceScale(scale);
    setScaleMenuOpen(false);
  }, []);

  const handleSetupComplete = useCallback(async (wizardConfig) => {
    const freshState = makeDefaultState(wizardConfig.players);
    const { state: after } = applyAutoResets(freshState, wizardConfig.players, wizardConfig.weekStartDay ?? 1, wizardConfig.vacation, wizardConfig.powerUpSettings || null);
    await Promise.all([
      fetch(`${API}/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(wizardConfig),
      }),
      fetch(`${API}/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(after),
      }),
    ]);
    setConfig(wizardConfig);
    setServerState(after);
    setNeedsSetup(false);
  }, []);

  const handleEditComplete = useCallback(async (wizardConfig) => {
    const newIds = new Set(wizardConfig.players.map(p => p.id));
    const zeros = Object.fromEntries(wizardConfig.players.map(p => [p.id, 0]));

    const keep = (obj) => ({
      ...zeros,
      ...Object.fromEntries(Object.entries(obj || {}).filter(([id]) => newIds.has(id))),
    });

    const mergedState = {
      ...serverState,
      gold: keep(serverState.gold),
      xp: keep(serverState.xp),
      streaks: keep(serverState.streaks),
      overkillCharge: keep(serverState.overkillCharge || {}),
      storedPowerTokens: keep(serverState.storedPowerTokens || {}),
    };

    await Promise.all([
      fetch(`${API}/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(wizardConfig),
      }),
      fetch(`${API}/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mergedState),
      }),
    ]);

    setConfig(wizardConfig);
    setServerState(mergedState);
    setShowSettings(false);
  }, [serverState]);

  // Apply/remove CRT class on body
  useEffect(() => {
    const enabled = config?.crtEnabled ?? true;
    document.body.classList.toggle('crt', enabled);
  }, [config?.crtEnabled]);

  // UI emphasis: feeds --ui-pref, which multiplies every proportional size
  // (type, spacing, sprites, touch targets) in CSS. No browser zoom or global
  // CSS transform, so layouts always fit the real viewport and the dungeon
  // background + torches stay at true viewport size.
  const effectiveScale = deviceScale === 'default' ? (config?.uiScale ?? 'mini') : deviceScale;
  const uiPref = scaleFactorFor(effectiveScale);

  useEffect(() => {
    document.documentElement.style.setProperty('--ui-pref', String(uiPref));
  }, [uiPref]);

  // Collapse the secondary toolbar into a hamburger menu at Epic emphasis or
  // on narrow/portrait screens so header tabs never clip or overflow.
  const compactHeader = effectiveScale === 'epic' || isNarrow;

  // Keep device scale in sync if changed in another tab of this browser.
  useEffect(() => {
    const onStorage = (e) => { if (e.key === 'questboard_device_uiScale') setDeviceScale(getDeviceScale()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Close the header menus on any outside click / Escape.
  useEffect(() => {
    if (!menuOpen && !scaleMenuOpen) return;
    const close = (e) => {
      if (e.type === 'keydown' && e.key !== 'Escape') return;
      if (e.target.closest?.('.header-menu')) return;
      setMenuOpen(false);
      setScaleMenuOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [menuOpen, scaleMenuOpen]);

  // Apply portrait orientation class on body
  useEffect(() => {
    document.body.classList.toggle('portrait', config?.displayOrientation === 'portrait');
  }, [config?.displayOrientation]);

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: 'var(--text2)', fontSize: 'var(--fs-md)' }}>
        Loading…
      </div>
    );
  }

  // Setup/settings and data-manager overlays are full-screen fixed modals that
  // own their internal scroll area and stay within the real viewport height.
  if (needsSetup) {
    return (
      <>
        {(config?.animatedBg !== false) && <DungeonBackground />}
        <Suspense fallback={null}>
          <SetupWizard onComplete={handleSetupComplete} />
        </Suspense>
      </>
    );
  }

  if (showSettings) {
    return (
      <>
        {(config?.animatedBg !== false) && <DungeonBackground />}
        <Suspense fallback={null}>
          <SetupWizard
            initialConfig={config}
            onComplete={handleEditComplete}
            onCancel={() => setShowSettings(false)}
          />
        </Suspense>
        {pinPrompt && <PinModal adminPin={config.adminPin} onSuccess={pinPrompt.onSuccess} onCancel={() => setPinPrompt(null)} />}
      </>
    );
  }

  if (dataModalTab && serverState) {
    return (
      <>
        {(config?.animatedBg !== false) && <DungeonBackground />}
        <Suspense fallback={null}>
          <DataManager
            key={dataModalTab}
            initialTab={dataModalTab}
            state={serverState}
            config={config}
            players={players}
            onClose={() => setDataModalTab(null)}
            onApply={applyData}
            onAdminAction={requireAdmin}
            showToast={showToast}
          />
        </Suspense>
        {pinPrompt && <PinModal adminPin={config.adminPin} onSuccess={pinPrompt.onSuccess} onCancel={() => setPinPrompt(null)} />}
      </>
    );
  }

  const state = serverState;
  const selectedPlayer = players.find(p => p.id === selected);

  return (
    <>
    {(config?.animatedBg !== false) && <DungeonBackground />}
    <Torches />
    <div className="board" style={{ position: 'relative', zIndex: 2 }}>
      <div className="header">
        <span className="title"><TileSprite tile={118} display={18} /> Questboard</span>
        <div className="tabs">
          <button className={`tab${currentTab === 'chores' ? ' active' : ''}`} onClick={() => setCurrentTab('chores')}>
            <TileSprite tile={118} display={14} /> Chores
          </button>
          <button className={`tab${currentTab === 'rewards' ? ' active' : ''}`} onClick={() => setCurrentTab('rewards')}>
            <TileSprite tile={72} display={14} /> Rewards
          </button>
          <button className={`tab${currentTab === 'dungeon' ? ' active' : ''}`} onClick={() => setCurrentTab('dungeon')}>
            <TileSprite tile={117} display={14} /> Dungeon
          </button>
          <button className={`tab${currentTab === 'bounties' ? ' active' : ''}`} onClick={() => setCurrentTab('bounties')}>
            📜 Bounties
          </button>
          <button className={`tab${currentTab === 'history' ? ' active' : ''}`} onClick={() => setCurrentTab('history')}>
            <TileSprite tile={116} display={14} /> History
          </button>
        </div>
        {compactHeader ? (
          <div className="header-menu">
            <button
              className="mute-btn menu-toggle"
              onClick={() => setMenuOpen(o => !o)}
              title="Menu"
              aria-haspopup="true"
              aria-expanded={menuOpen}
            ><span className="hamburger" /></button>
            {menuOpen && (
              <div className="header-dropdown">
                <button onClick={() => { const next = !muted; setMuted(next); setMutedState(next); }}>
                  {muted ? '\ud83d\udd07' : '\ud83d\udd0a'} {muted ? 'Unmute' : 'Mute'}
                </button>
                <button onClick={() => { setMenuOpen(false); requireAdmin(() => setShowSettings(true)); }}><TileSprite tile={65} display={14} /> Settings</button>
                <button onClick={() => { setMenuOpen(false); requireAdmin(resetWeek); }}><TileSprite tile={56} display={14} /> Reset week</button>
                <button onClick={() => { setMenuOpen(false); openDataManager('export'); }}><TileSprite tile={91} display={14} /> Save Data</button>
                <div className="header-dropdown-label header-dropdown-divider">THIS DEVICE SCALE</div>
                {DEVICE_SCALE_OPTIONS.map(opt => (
                  <button key={opt.id} onClick={() => { setMenuOpen(false); changeDeviceScale(opt.id); }}>
                    {deviceScale === opt.id ? '✓ ' : '　'}{opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            <button className="mute-btn" onClick={() => { const next = !muted; setMuted(next); setMutedState(next); }} title={muted ? 'Unmute sounds' : 'Mute sounds'}>{muted ? '\ud83d\udd07' : '\ud83d\udd0a'}</button>
            <div className="header-menu">
              <button className="reset-btn" onClick={() => { setScaleMenuOpen(o => !o); setMenuOpen(false); }} title="UI scale for this device only">
                🔍 {effectiveScale}
              </button>
              {scaleMenuOpen && (
                <div className="header-dropdown">
                  <div className="header-dropdown-label">THIS DEVICE SCALE</div>
                  {DEVICE_SCALE_OPTIONS.map(opt => (
                    <button key={opt.id} onClick={() => changeDeviceScale(opt.id)}>
                      {deviceScale === opt.id ? '✓ ' : '　'}{opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button className="reset-btn" onClick={() => requireAdmin(() => setShowSettings(true))}><TileSprite tile={65} display={12} /> Settings</button>
            <button className="reset-btn" onClick={() => requireAdmin(resetWeek)}><TileSprite tile={56} display={12} /> Reset week</button>
            <button className="reset-btn" onClick={() => openDataManager('export')}><TileSprite tile={91} display={12} /> Save Data</button>
          </>
        )}
      </div>

      <div className="players">
        {visiblePlayers.map(p => (
          <PlayerCard
            key={p.id}
            player={p}
            gold={state.gold[p.id] || 0}
            xp={state.xp?.[p.id] || 0}
            isSelected={selected === p.id}
            onClick={myPlayerId ? () => setSelected(p.id) : () => selectPlayer(p.id)}
            playerDamage={state.monsterDamage?.[p.id]}
            monsterLevel={state.monsterLevel?.[p.id]?.[todayKey()]}
            lastHit={lastHits[p.id]}
            streak={state.streaks?.[p.id] || 0}
            prestige={state.prestige?.[p.id] || 0}
            badges={state.badges?.[p.id] || []}
            selectedTitleBadge={state.selectedTitles?.[p.id]}
            onSelectTitle={handleSelectTitle}
            activePowerUps={getActivePowerUps(state.activePowerUps, p.id)}
            overkillCharge={state.overkillCharge?.[p.id] || 0}
            storedPowerTokens={state.storedPowerTokens?.[p.id] || 0}
            projectedOverkillRewardId={getProjectedOverkillReward(p.id, config?.powerUpSettings)}
            onPrestige={handlePrestige}
            onSetMe={myPlayerId ? undefined : () => setMyPlayer(p.id)}
          />
        ))}
      </div>
      {myPlayerId && (
        <div className="focus-mode-bar">
          <button className="focus-mode-switch" onClick={clearMyPlayer}>⇄ Switch player</button>
        </div>
      )}

      <Suspense fallback={<div className="no-select">Loading…</div>}>
      <div>
        {currentTab === 'chores' && (
          selected && selectedPlayer
            ? <ChoreGrid
                player={selectedPlayer}
                players={players}
                activeChores={activeChores}
                dailyDone={state.dailyDone}
                weeklyDone={state.weeklyDone}
                monthlyDone={state.monthlyDone || {}}
                onClaimChore={claimChore}
                onUnclaimChore={unclaimChore}
                bonusChoreId={bonusChoreId}
                weekStartDay={config?.weekStartDay ?? 1}
              />
            : <div className="no-select">Select a hero above to see their quests.</div>
        )}
        {currentTab === 'rewards' && (
          selected && selectedPlayer
            ? <RewardGrid
                player={selectedPlayer}
                gold={state.gold[selected] || 0}
                activeRewards={allActiveRewards}
                onRedeemReward={redeemReward}
              />
            : <div className="no-select">Select a hero above to browse the shop.</div>
        )}
        {currentTab === 'dungeon' && (
          selected && selectedPlayer && state.dungeonMaps?.[selected]
            ? <DungeonMap
                player={selectedPlayer}
                dungeonMap={state.dungeonMaps[selected]}
                allPlayers={players}
                allDungeonMaps={state.dungeonMaps}
                onMove={(dx, dy) => handleDungeonMove(selected, dx, dy)}
              />
            : <div className="no-select">Select a hero above to explore the dungeon.</div>
        )}
        {currentTab === 'bounties' && (
          <BountyBoard
            players={players}
            selectedPlayerId={selected}
            bounties={state.bounties || []}
            gold={selected ? state.gold[selected] || 0 : 0}
            onCreateBounty={createBounty}
            onClaimBounty={claimBounty}
            onCancelBounty={cancelBounty}
          />
        )}
        {currentTab === 'history' && (
          <HistoryTab history={state.history || []} players={players} weeklyGold={state.weeklyGold || {}} />
        )}
      </div>
      </Suspense>

      <div className={`toast${toast.visible ? ' show' : ''}`}>{toast.msg}</div>
    </div>
    <div className="version-label">v{__APP_VERSION__}</div>
    {celebration && <Celebration onDismiss={() => setCelebration(false)} />}
    {pinPrompt && <PinModal adminPin={config.adminPin} onSuccess={pinPrompt.onSuccess} onCancel={() => setPinPrompt(null)} />}
    </>
  );
}

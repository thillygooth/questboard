// State/config section definitions used by selective export, import, and reset.
// Keeping them in one place lets the Data Manager and App agree on what a
// "section" means, and makes partial/hand-edited JSON files forgiving to load.

export function defaultStateValues(players = []) {
  const zeros = Object.fromEntries(players.map(p => [p.id, 0]));
  return {
    gold: { ...zeros },
    xp: { ...zeros },
    streaks: { ...zeros },
    prestige: { ...zeros },
    weeklyGold: { ...zeros },
    badges: Object.fromEntries(players.map(p => [p.id, []])),
    badgeProgress: Object.fromEntries(players.map(p => [p.id, { monsters_killed: 0, rewards_redeemed: 0, lucky_count: 0, penalty_free_days: 0 }])),
    selectedTitles: {},
    dailyDone: {},
    weeklyDone: {},
    monthlyDone: {},
    history: [],
    bounties: [],
    monsterDamage: {},
    monsterPenalties: {},
    monsterLevel: {},
    damageLog: {},
    overkillCharge: { ...zeros },
    storedPowerTokens: { ...zeros },
    activePowerUps: {},
    forgedRewards: [],
    dungeonMaps: {},
  };
}

export const STATE_SECTIONS = [
  { id: 'history',     label: 'Activity history',          keys: ['history'] },
  { id: 'dungeon',     label: 'Dungeon maps',              keys: ['dungeonMaps'] },
  { id: 'monsters',    label: 'Monster damage & logs',     keys: ['monsterDamage', 'monsterPenalties', 'monsterLevel', 'damageLog'] },
  { id: 'completions', label: 'Completed chores',          keys: ['dailyDone', 'weeklyDone', 'monthlyDone'] },
  { id: 'economy',     label: 'Gold, XP & streaks',        keys: ['gold', 'weeklyGold', 'xp', 'prestige', 'streaks'] },
  { id: 'badges',      label: 'Badges & titles',           keys: ['badges', 'badgeProgress', 'selectedTitles'] },
  { id: 'powerups',    label: 'Overkill & power-ups',      keys: ['overkillCharge', 'storedPowerTokens', 'activePowerUps', 'forgedRewards'] },
  { id: 'bounties',    label: 'Bounties',                  keys: ['bounties'] },
];

export const CONFIG_SECTIONS = [
  { id: 'players',  label: 'Heroes',           keys: ['players'] },
  { id: 'chores',   label: 'Chores',           keys: ['enabledChores', 'choreOverrides', 'customChores'] },
  { id: 'rewards',  label: 'Rewards',          keys: ['enabledRewards', 'rewardOverrides', 'customRewards'] },
  { id: 'powerups', label: 'Power-up settings',keys: ['powerUpSettings'] },
  { id: 'display',  label: 'Display settings', keys: ['crtEnabled', 'uiScale', 'animatedBg', 'weekStartDay', 'confirmChores', 'displayOrientation', 'vacation'] },
  { id: 'admin',    label: 'Admin PIN',        keys: ['adminPin'] },
];

export function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isValidShape(key, value, defaults) {
  return Array.isArray(defaults[key]) ? Array.isArray(value) : isPlainObject(value);
}

export function pickSections(source, defs, selectedIds) {
  const picked = {};
  for (const sec of defs) {
    if (!selectedIds.has(sec.id)) continue;
    for (const key of sec.keys) {
      if (source && source[key] !== undefined) picked[key] = source[key];
    }
  }
  return picked;
}

export function resetSections(current, selectedIds, players) {
  const defaults = defaultStateValues(players);
  const result = { ...current };
  for (const sec of STATE_SECTIONS) {
    if (!selectedIds.has(sec.id)) continue;
    for (const key of sec.keys) result[key] = defaults[key];
  }
  return result;
}

export function mergeSections(current, incoming, defs, selectedIds, defaults, warnings, label) {
  const result = { ...current };
  for (const sec of defs) {
    if (!selectedIds.has(sec.id)) continue;
    const validKeys = sec.keys.filter(key => isValidShape(key, incoming?.[key], defaults));
    if (!validKeys.length) {
      if (incoming && sec.keys.some(key => key in incoming)) {
        warnings.push(`${label}: "${sec.label}" had invalid data and was skipped.`);
      }
      continue;
    }
    for (const key of sec.keys) {
      if (!incoming || !(key in incoming)) continue;
      if (isValidShape(key, incoming[key], defaults)) result[key] = incoming[key];
      else warnings.push(`${label}: "${key}" had the wrong format; kept current value.`);
    }
  }
  return result;
}

// Accept the standard { state, config } backup, a partial export (state-only or
// config-only), or a raw state/config JSON object someone edited by hand.
export function parseBackupText(text) {
  const parsed = JSON.parse(text);
  if (!isPlainObject(parsed)) throw new Error('Backup must be a JSON object.');
  const stateKeys = new Set(STATE_SECTIONS.flatMap(s => s.keys));
  const configKeys = new Set(CONFIG_SECTIONS.flatMap(s => s.keys));
  const stateHits = Object.keys(parsed).filter(k => stateKeys.has(k)).length;
  const configHits = Object.keys(parsed).filter(k => configKeys.has(k)).length;

  const state = isPlainObject(parsed.state)
    ? parsed.state
    : (!parsed.config && stateHits > 0 && stateHits >= configHits ? parsed : null);
  const config = isPlainObject(parsed.config)
    ? parsed.config
    : (!parsed.state && configHits > 0 && configHits > stateHits ? parsed : null);

  if (!state && !config) throw new Error('No state or config data found in this JSON.');
  return { state, config, exportedAt: parsed.exportedAt || null };
}

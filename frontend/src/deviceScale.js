// Per-device UI scale override. The shared config scale is the default for all
// devices; each browser/device can pick its own proportional UI emphasis
// without changing the board for everyone else (e.g. kids' tablets on Heroic,
// parents' phones on Mini). This feeds CSS variables — never browser zoom.

export const DEVICE_SCALE_KEY = 'questboard_device_uiScale';

export const DEVICE_SCALES = [
  { id: 'default', label: 'Default', desc: 'Use shared setting' },
  { id: 'mini',    label: 'Mini',    desc: '100%' },
  { id: 'heroic',  label: 'Heroic',  desc: '125%' },
  { id: 'epic',    label: 'Epic',    desc: '150%' },
];

export function getDeviceScale() {
  try {
    const v = localStorage.getItem(DEVICE_SCALE_KEY);
    return DEVICE_SCALES.some(s => s.id === v) ? v : 'default';
  } catch {
    return 'default';
  }
}

export function saveDeviceScale(scale) {
  try {
    if (scale === 'default') localStorage.removeItem(DEVICE_SCALE_KEY);
    else localStorage.setItem(DEVICE_SCALE_KEY, scale);
  } catch {
    // Ignore storage restrictions (private browsing, etc.)
  }
}

const KEY = 'dn_settings_v1';
const defaults = { sensitivity: 1, volume: 0.8, fov: 78, quality: 'alta', invertY: false };

let stored = {};
try { stored = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { stored = {}; }

export const settings = Object.assign({}, defaults, stored);

export function saveSettings() {
  localStorage.setItem(KEY, JSON.stringify(settings));
}

export function getBest() {
  return Number(localStorage.getItem('dn_best')) || 0;
}

export function setBest(n) {
  localStorage.setItem('dn_best', String(n));
}

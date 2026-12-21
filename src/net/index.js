import config from '../firebase-config.js';
import * as local from './local.js';

export function useLocal() {
  return new URLSearchParams(location.search).get('net') === 'local' || !config;
}

export async function openHost(code) {
  if (useLocal()) return local.openHost(code);
  const fb = await import('./firebase.js');
  return fb.openHost(code, config);
}

export async function openPlayer(code) {
  if (useLocal()) return local.openPlayer(code);
  const fb = await import('./firebase.js');
  return fb.openPlayer(code, config);
}

export async function roomExists(code) {
  if (useLocal()) return true;
  const fb = await import('./firebase.js');
  return fb.roomExists(code, config);
}

// Identity of this laptop for multi-laptop sync. Kept in localStorage, so it survives reloads.
import { uid } from './random.js';

const ID_KEY = 'awb-device-id';
const NAME_KEY = 'awb-device-name';

function store() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function getDevice() {
  const ls = store();
  let id = ls?.getItem(ID_KEY);
  if (!id) {
    id = uid('dev');
    ls?.setItem(ID_KEY, id);
  }
  const name = ls?.getItem(NAME_KEY) || `Laptop ${id.slice(-4).toUpperCase()}`;
  return { id, name };
}

export function setDeviceName(name) {
  const clean = String(name || '').trim().slice(0, 40);
  if (clean) store()?.setItem(NAME_KEY, clean);
  else store()?.removeItem(NAME_KEY);
  return getDevice();
}

// Cryptographically random helpers. Fisher-Yates with crypto.getRandomValues.

export function randInt(n) {
  // Uniform integer in [0, n) without modulo bias.
  if (n <= 1) return 0;
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / n) * n;
  let x;
  do {
    globalThis.crypto.getRandomValues(buf);
    x = buf[0];
  } while (x >= limit);
  return x % n;
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pick(arr) {
  return arr[randInt(arr.length)];
}

export function uid(prefix = 'id') {
  const buf = new Uint32Array(2);
  globalThis.crypto.getRandomValues(buf);
  return prefix + '_' + buf[0].toString(36) + buf[1].toString(36);
}

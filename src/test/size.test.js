import { describe, it, expect } from 'vitest';
import { startDiv, div, playOut } from './helpers.js';
import { toDoc } from '../lib/sync.js';

// Firestore allows about 1 MB per document; localStorage about 5 MB per site.
describe('data size stays far below the limits', () => {
  for (const n of [40, 100, 200]) {
    it(`a finished ${n}-player division`, () => {
      let { s, divId } = startDiv(n);
      s = playOut(s, divId, { shuffleQueue: true });
      const doc = JSON.stringify(toDoc(div(s, divId), { id: 'x', name: 'Table 1' }));
      const whole = JSON.stringify(s);
      console.log(`${n} players: cloud document ${(doc.length / 1024).toFixed(0)} KB, saved state ${(whole.length / 1024).toFixed(0)} KB`);
      expect(doc.length).toBeLessThan(900 * 1024);
      expect(whole.length * 3).toBeLessThan(4.5 * 1024 * 1024); // three such divisions in one save
    });
  }
});

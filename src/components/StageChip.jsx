import { stageLabel, isGrandFinal } from '../lib/rounds.js';
import { cx } from './ui.jsx';

// "Quarterfinals", "Semifinals", "Grand Final"... (nothing extra for a plain "Round N").
export function StageChip({ round }) {
  const label = stageLabel(round);
  if (!label || label === `Round ${round.n}`) return null;
  return <span className={cx('stagechip', isGrandFinal(round) && 'gf')}>{label}</span>;
}

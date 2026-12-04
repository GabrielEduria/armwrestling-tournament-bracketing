import { useEffect, useRef } from 'react';

export const cx = (...c) => c.filter(Boolean).join(' ');

const variants = { primary: 'primary', go: 'win-btn', danger: 'danger-btn', ghost: 'ghost', soft: 'ghost' };

export function Btn({ variant = 'ghost', className, children, ...rest }) {
  return (
    <button type="button" {...rest} className={cx('btn', variants[variant] || variant, className)}>
      {children}
    </button>
  );
}

export function Card({ className, children, ...rest }) {
  return (
    <div {...rest} className={cx('panel', className)}>
      {children}
    </div>
  );
}

const tagTone = { slate: '', green: 'win', red: 'bad', amber: 'warn', blue: 'live' };
export function Pill({ tone = 'slate', className, children }) {
  return <span className={cx('tag', tagTone[tone], className)}>{children}</span>;
}

export function H2({ children, right }) {
  return (
    <div className="roundbar mt-6 first:mt-0">
      <h2>{children}</h2>
      {right && <div className="muted">{right}</div>}
    </div>
  );
}

// In-page confirm dialog (never window.confirm).
export function Modal({ open, title, children, actions, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    if (open && ref.current) ref.current.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="backdrop" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} className="dialog">
        <h3>{title}</h3>
        <div>{children}</div>
        <div className="row mt-5 justify-end">{actions}</div>
      </div>
    </div>
  );
}

export function ProgressBar({ value }) {
  return (
    <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <div style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

// Loss dots: ● = a loss, ○ = a life left.
// Which bracket a match belongs to: green Winners, amber Losers, blue Grand Final.
const BRACKET = { W: ['win', 'Winners bracket'], L: ['warn', 'Losers bracket'], GF: ['live', 'Grand Final'], GF2: ['live', 'Grand Final decider'] };
export function BracketTag({ pool, className }) {
  const [tone, label] = BRACKET[pool] || ['', pool];
  return <span className={cx('tag', tone, className)}>{label}</span>;
}

export const Dots = ({ losses }) => (
  <span className="dots" aria-label={`${losses} loss${losses === 1 ? '' : 'es'}`}>
    {'●'.repeat(Math.min(2, losses)) + '○'.repeat(Math.max(0, 2 - losses))}
  </span>
);

// Player status on a match card: green edge = unbeaten, muted red = one loss, grey + struck through = out.
// Dots and the "0 L" label always show too, so colour is never the only signal.
export const lifeClass = (losses, out) => (out || losses >= 2 ? 'life-out' : losses === 1 ? 'life-1' : 'life-0');

export function LifeMark({ losses, out }) {
  const l = out ? Math.max(2, losses) : losses;
  return (
    <span className="life">
      <Dots losses={l} />
      <span className="lcount">{out && losses < 2 ? 'Out' : `${Math.min(2, l)} L`}</span>
    </span>
  );
}

// At most two small tags under a name.
export function NameTags({ tags }) {
  const shown = tags.filter(Boolean).slice(0, 2);
  if (!shown.length) return null;
  return (
    <span className="ntags">
      {shown.map(([label, tone]) => (
        <span key={label} className={cx('tag', tone)}>
          {label}
        </span>
      ))}
    </span>
  );
}

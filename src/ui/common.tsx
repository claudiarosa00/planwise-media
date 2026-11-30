import { useEffect, useRef, useState, type ReactNode, type KeyboardEvent } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { useStore } from '../store/store';
import type { CampaignType, Filters, PlanLine } from '../domain/types';

export function useOutside<T extends HTMLElement>(onOut: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onOut(); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [onOut]);
  return ref;
}

export function MultiSelect({ label, options, value, onChange }: { label: string; options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useOutside<HTMLDivElement>(() => setOpen(false));
  return (
    <div className="fpop" ref={ref}>
      <button className="btn sm" onClick={() => setOpen(!open)} aria-expanded={open}>
        {label}
        {value.length > 0 && <span className="badge">{value.length}</span>}
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="menu" role="listbox">
          {options.length === 0 && <div className="mi muted">Sem opções</div>}
          {options.map((o) => (
            <label key={o}>
              <input type="checkbox" checked={value.includes(o)} onChange={() => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o])} />
              {o}
            </label>
          ))}
          {value.length > 0 && <button className="mi muted" onClick={() => onChange([])}>Limpar seleção</button>}
        </div>
      )}
    </div>
  );
}

export function FilterBar({ lines, right }: { lines: PlanLine[]; right?: ReactNode }) {
  const filters = useStore((s) => s.filters);
  const setFilters = useStore((s) => s.setFilters);
  const clear = useStore((s) => s.clearFilters);
  const uniq = (k: keyof PlanLine) => [...new Set(lines.map((l) => String(l[k])))].sort();
  const active = (Object.entries(filters) as [keyof Filters, string[]][]).flatMap(([k, vs]) => vs.map((v) => ({ k, v })));
  return (
    <div className="filterbar">
      <MultiSelect label="Meio" options={uniq('media')} value={filters.media} onChange={(media) => setFilters({ media })} />
      <MultiSelect label="Canal" options={uniq('channel')} value={filters.channel} onChange={(channel) => setFilters({ channel })} />
      <MultiSelect label="Plataforma" options={uniq('platform')} value={filters.platform} onChange={(platform) => setFilters({ platform })} />
      <MultiSelect label="Branding / Performance" options={['Branding', 'Performance']} value={filters.campaignType}
        onChange={(v) => setFilters({ campaignType: v as CampaignType[] })} />
      {active.map(({ k, v }) => (
        <span className="chip accent" key={k + v}>
          {v}
          <button aria-label={`Remover filtro ${v}`} onClick={() => setFilters({ [k]: (filters[k] as string[]).filter((x) => x !== v) } as Partial<Filters>)}><X size={12} /></button>
        </span>
      ))}
      {active.length > 0 && <button className="btn ghost sm" onClick={clear}>Limpar filtros</button>}
      {right && <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>{right}</div>}
    </div>
  );
}

export function TagInput({ value, onChange, suggestions = [], placeholder, label }: { value: string[]; onChange: (v: string[]) => void; suggestions?: string[]; placeholder?: string; label?: string }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useOutside<HTMLDivElement>(() => setOpen(false));
  const add = (t: string) => {
    const v = t.trim();
    if (v && !value.includes(v)) onChange([...value, v]);
    setText('');
  };
  const sugg = suggestions.filter((s) => !value.includes(s) && s.toLowerCase().includes(text.toLowerCase())).slice(0, 8);
  return (
    <div className="fpop" ref={ref}>
      <div className="tags" onClick={() => setOpen(true)}>
        {value.map((v) => (
          <span key={v} className="chip">{v}<button aria-label={`Remover ${v}`} onClick={() => onChange(value.filter((x) => x !== v))}><X size={12} /></button></span>
        ))}
        <input value={text} aria-label={label ? `Adicionar a ${label}` : undefined} placeholder={value.length ? '' : placeholder ?? 'Adicionar…'} onFocus={() => setOpen(true)}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); }
            if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
          }} />
      </div>
      {open && sugg.length > 0 && (
        <div className="menu" style={{ width: '100%' }}>
          {sugg.map((s) => <button key={s} className="mi" onMouseDown={(e) => { e.preventDefault(); add(s); }}>{s}</button>)}
        </div>
      )}
    </div>
  );
}

export function Toast() {
  const toast = useStore((s) => s.toast);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setShow(true);
    const t = setTimeout(() => setShow(false), 2600);
    return () => clearTimeout(t);
  }, [toast]);
  if (!toast || !show) return null;
  return <div className="toast" role="status"><Check size={16} />{toast.text}</div>;
}

export function Select({ value, options, onChange, id }: { value: string; options: string[]; onChange: (v: string) => void; id?: string }) {
  const opts = options.includes(value) || !value ? options : [value, ...options];
  return (
    <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      {opts.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={'field ' + (className ?? '')}>
      <span>{label} {hint && <em className="hint">· {hint}</em>}</span>
      {children}
    </label>
  );
}

/** Small confirm-in-place button (the viewer frame blocks window.confirm). */
export function ConfirmButton({ onConfirm, children, label = 'Confirmar', className = 'btn sm danger', ariaLabel = 'Eliminar' }: { onConfirm: () => void; children: ReactNode; label?: string; className?: string; ariaLabel?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  return armed
    ? <button className={className + ' primary'} style={{ background: 'var(--bad)', borderColor: 'var(--bad)', color: '#fff' }} onClick={() => { setArmed(false); onConfirm(); }}>{label}</button>
    : <button className={className} onClick={() => setArmed(true)} aria-label={className.includes('icon') ? ariaLabel : undefined} title={className.includes('icon') ? ariaLabel : undefined}>{children}</button>;
}

export const FUNNEL_ORDER = ['Awareness', 'Consideration', 'Conversion', 'Loyalty'] as const;
export const FUNNEL_PT: Record<string, string> = { Awareness: 'Awareness', Consideration: 'Consideration', Conversion: 'Conversion', Loyalty: 'Loyalty' };
export const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];

/** Keyboard support for clickable table rows: Tab to focus, Enter/Space to open. */
export const rowKeys = (fn: () => void) => ({
  tabIndex: 0,
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); fn(); } },
});

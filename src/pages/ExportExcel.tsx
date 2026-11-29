import { useState } from 'react';
import { ChevronDown, FileSpreadsheet, Loader2 } from 'lucide-react';
import { useStore } from '../store/store';
import { useOutside } from '../ui/common';
import { saveFile } from '../export/download';
import { ALL_MEDIA } from '../domain/media';
import { eur } from '../ui/format';
import type { Campaign, PlanLine } from '../domain/types';

/** Excel export with a choice of media: the whole plan or any combination of media. */
export default function ExportExcel({ campaign, lines, small = false }: { campaign: Campaign; lines: PlanLine[]; small?: boolean }) {
  const settings = useStore((s) => s.settings);
  const overrides = useStore((s) => s.overrides);
  const notify = useStore((s) => s.notify);
  const present = ALL_MEDIA.filter((m) => lines.some((l) => l.media === m));
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<string[]>(present);
  const [busy, setBusy] = useState(false);
  const ref = useOutside<HTMLDivElement>(() => setOpen(false));
  const all = sel.length === present.length;
  const toggle = (m: string) => setSel((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]));
  const total = (m: string) => lines.filter((l) => l.media === m).reduce((a, l) => a + (l.values.total ?? 0), 0);

  const run = async () => {
    if (!sel.length) return;
    setBusy(true);
    try {
      const { workbookBytes } = await import('../export/excel');
      const bytes = await workbookBytes(campaign, lines, settings, overrides, { media: all ? undefined : sel });
      const suffix = all ? 'Plano_Total' : sel.join('_').normalize('NFD').replace(/[̀-ͯ]/g, '');
      const r = await saveFile(`${campaign.number ?? ''}_${campaign.code}_${suffix}_${new Date().toISOString().slice(0, 10)}.xlsx`, bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      notify(r === 'saved' ? `Excel exportado (${all ? 'plano total' : sel.join(', ')})` : r === 'declined' ? 'Exportação cancelada' : 'Não foi possível exportar');
      if (r === 'saved') setOpen(false);
    } finally { setBusy(false); }
  };

  return (
    <div className="fpop" ref={ref}>
      <button className={'btn primary' + (small ? ' sm' : '')} onClick={() => { setSel(present); setOpen(!open); }} aria-expanded={open} disabled={!lines.length}>
        {busy ? <Loader2 size={15} className="spin" /> : <FileSpreadsheet size={15} />}Exportar Excel<ChevronDown size={14} />
      </button>
      {open && (
        <div className="menu export-menu" style={{ left: 'auto', right: 0, minWidth: 300 }}>
          <div className="small muted" style={{ padding: '4px 8px 6px' }}>O que quer exportar?</div>
          <label style={{ fontWeight: 600 }}><input type="checkbox" checked={all} onChange={() => setSel(all ? [] : present)} />Plano total (todos os meios)</label>
          <div style={{ borderTop: '1px solid var(--line)', margin: '4px 0' }} />
          {present.map((m) => (
            <label key={m}><input type="checkbox" checked={sel.includes(m)} onChange={() => toggle(m)} />{m}<span className="muted small num" style={{ marginLeft: 'auto' }}>{eur(total(m))}</span></label>
          ))}
          <div className="small muted" style={{ padding: '6px 8px' }}>Inclui resumo executivo, plano consolidado, uma folha detalhada por meio{sel.some((m) => m === 'TV' || m === 'Rádio') ? ' (TV/Rádio com detalhe de spots)' : ''}, flowchart{sel.includes('Digital') ? ' e namings' : ''}.</div>
          <button className="btn primary" style={{ width: '100%', justifyContent: 'center' }} disabled={!sel.length || busy} onClick={run}>
            {sel.length ? `Exportar ${all ? 'plano total' : sel.length === 1 ? sel[0] : `${sel.length} meios`}` : 'Escolha pelo menos um meio'}
          </button>
        </div>
      )}
    </div>
  );
}

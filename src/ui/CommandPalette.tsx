import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, FileSignature, FolderKanban, PackageOpen, Receipt, Search } from 'lucide-react';
import { useStore } from '../store/store';
import { mediaColor } from '../domain/media';

type Hit = { id: string; kind: 'Cliente' | 'Campanha' | 'OP' | 'PO' | 'PM'; title: string; sub: string; color?: string; go: () => void };

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const ICON = { Cliente: Building2, Campanha: FolderKanban, OP: FileSignature, PO: Receipt, PM: PackageOpen };

/**
 * Agency-wide search (Ctrl/⌘ + K): any client, campaign (by number, name or code), OP, PO or
 * material request, from anywhere in the platform.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); setQ(''); setI(0); }
    };
    const onOpen = () => { setOpen(true); setQ(''); setI(0); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('planwise:search', onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('planwise:search', onOpen); };
  }, []);
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 0); }, [open]);

  const hits = useMemo<Hit[]>(() => {
    if (!open) return [];
    const st = useStore.getState();
    const t = norm(q.trim());
    const toClients = () => useStore.setState({ space: 'clients' });
    const clientName = (id: string) => st.clients.find((c) => c.id === id)?.name ?? '';
    const out: Hit[] = [];
    const match = (...xs: (string | number | undefined)[]) => !t || t.split(/\s+/).every((w) => xs.some((x) => x !== undefined && norm(String(x)).includes(w)));
    for (const c of st.clients) if (match(c.number, c.name, c.code, c.legalName, c.nif)) out.push({ id: c.id, kind: 'Cliente', title: c.name, sub: `Cliente ${c.number} · ${c.sector}`, go: () => { toClients(); st.setActiveClient(c.id); } });
    for (const c of [...st.campaigns].sort((a, b) => b.start.localeCompare(a.start))) if (match(c.number, c.name, c.code, c.client, c.brand)) out.push({ id: c.id, kind: 'Campanha', title: `${c.number} · ${c.name}`, sub: `${c.client} · ${c.brand} · ${c.status}`, go: () => { toClients(); st.openCampaign(c.id); } });
    if (t) {
      for (const o of st.orders) if (match(o.ref, o.supplier)) out.push({ id: o.id, kind: 'OP', title: `${o.ref}${o.version > 1 ? ` v${o.version}` : ''} · ${o.supplier}`, sub: `${clientName(o.clientId)} · ${o.media} · ${o.status}`, color: mediaColor(o.media), go: () => { toClients(); useStore.setState({ activeClientId: o.clientId }); st.go('orders'); } });
      for (const p of st.pos) if (match(p.ref, p.clientPoNumber, p.name)) out.push({ id: p.id, kind: 'PO', title: `${p.ref}${p.clientPoNumber ? ` · ${p.clientPoNumber}` : ''}`, sub: `${clientName(p.clientId)} · ${p.status}`, go: () => { toClients(); useStore.setState({ activeClientId: p.clientId }); st.go('billing'); } });
      for (const p of st.pms) if (match(p.ref, p.title, p.agency)) out.push({ id: p.id, kind: 'PM', title: `${p.ref} · ${p.title}`, sub: `${clientName(p.clientId)} · ${p.status}`, go: () => { toClients(); useStore.setState({ activeClientId: p.clientId }); st.openPM(p.id); } });
    }
    // best first: every word in the title, then title starting with the search
    const score = (h: Hit) => { const n = norm(h.title); const ws = t.split(/\s+/).filter(Boolean); return (ws.every((w) => n.includes(w)) ? 0 : 2) + (n.startsWith(ws[0] ?? '') || n.includes(' ' + (ws[0] ?? '')) ? 0 : 1); };
    return (t ? out.map((h, k) => ({ h, k, s: score(h) })).sort((a, b) => a.s - b.s || a.k - b.k).map((x) => x.h) : out).slice(0, 40);
  }, [open, q]);

  if (!open) return null;
  const pick = (h?: Hit) => { if (!h) return; h.go(); setOpen(false); };
  return (
    <div className="cmdk-back" onMouseDown={() => setOpen(false)}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Pesquisa global" onMouseDown={(e) => e.stopPropagation()}>
        <div className="cmdk-in">
          <Search size={16} />
          <input ref={inputRef} value={q} placeholder="Cliente, nº ou nome da campanha, OP, PO, pedido de materiais…" aria-label="Pesquisar em toda a agência"
            role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-activedescendant={hits[i] ? `cmdk-${hits[i].id}` : undefined}
            onChange={(e) => { setQ(e.target.value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(hits.length - 1, x + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); pick(hits[i]); }
              else if (e.key === 'Escape') setOpen(false);
            }} />
          <kbd>Esc</kbd>
        </div>
        <div className="cmdk-list" id="cmdk-list" role="listbox" aria-label="Resultados">
          {hits.map((h, k) => {
            const Icon = ICON[h.kind];
            return (
              <div key={h.kind + h.id} id={`cmdk-${h.id}`} role="option" aria-selected={k === i} className={'cmdk-item' + (k === i ? ' on' : '')} onMouseEnter={() => setI(k)} onClick={() => pick(h)}>
                <Icon size={15} color={h.color} />
                <div style={{ minWidth: 0, flex: 1 }}><div className="cmdk-t">{h.title}</div><div className="small muted cmdk-s">{h.sub}</div></div>
                <span className="pill neutral">{h.kind}</span>
              </div>
            );
          })}
          {!hits.length && <div className="small muted" style={{ padding: 12 }}>Sem resultados para "{q}".</div>}
        </div>
      </div>
    </div>
  );
}

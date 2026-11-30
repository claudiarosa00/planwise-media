import { useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useClient, useStore } from '../store/store';
import { negotiationUsage, RADIO_SUPPLIERS, TV_SUPPLIERS } from '../domain/negotiations';
import { RADIO_STATIONS, TARGETS, TV_STATIONS } from '../domain/audiences';
import { eur, fmt } from '../ui/format';
import { ConfirmButton, Field, rowKeys } from '../ui/common';
import { uid } from '../domain/sampleData';
import type { Negotiation, NegotiationStatus } from '../domain/types';

const STATUS: NegotiationStatus[] = ['Em negociação', 'Proposta enviada', 'Fechado'];
const statusCls: Record<NegotiationStatus, string> = { 'Em negociação': 'warn', 'Proposta enviada': 'brand', Fechado: 'good' };

function Editor({ initial, onClose }: { initial: Negotiation; onClose: () => void }) {
  const save = useStore((s) => s.upsertNegotiation);
  const del = useStore((s) => s.deleteNegotiation);
  const users = useStore((s) => s.users);
  const exists = useStore((s) => s.negotiations.some((n) => n.id === initial.id));
  const [n, setN] = useState<Negotiation>(initial);
  const [note, setNote] = useState('');
  const u = (p: Partial<Negotiation>) => setN({ ...n, ...p });
  const num = (v: string) => (v === '' ? 0 : Number(v));
  const suppliers = n.media === 'TV' ? TV_SUPPLIERS : RADIO_SUPPLIERS;
  const clients = useStore((s) => s.clients);
  const tx = useStore((s) => s.settings.taxonomy);
  const stations = (n.media === 'TV' ? TV_STATIONS : RADIO_STATIONS).filter((st) => (tx.platforms[n.supplier] ?? []).includes(st));
  const bands = n.media === 'TV' ? ['Manhã', 'Tarde', 'Access', 'Prime-time', 'Noite'] : ['Manhã', 'Dia', 'Drive-time', 'Noite'];
  const setCell = (st: string, band: string, v: string) => {
    const m = structuredClone(n.discountMatrix ?? {});
    m[st] = { ...(m[st] ?? {}) };
    if (v === '') delete m[st][band]; else m[st][band] = Number(v);
    u({ discountMatrix: m });
  };
  const changes = () => {
    const d: string[] = [];
    if (n.status !== initial.status) d.push(`estado: ${initial.status} → ${n.status}`);
    if (n.baseDiscount !== initial.baseDiscount) d.push(`desconto base: ${initial.baseDiscount}% → ${n.baseDiscount}%`);
    if (JSON.stringify(n.discountMatrix ?? {}) !== JSON.stringify(initial.discountMatrix ?? {})) d.push('descontos por canal/faixa');
    if (n.bonusPct !== initial.bonusPct) d.push(`bónus: ${initial.bonusPct}% → ${n.bonusPct}%`);
    if (n.cppGuaranteed !== initial.cppGuaranteed) d.push(`CPP garantido: ${fmt(initial.cppGuaranteed, 'money')} → ${fmt(n.cppGuaranteed, 'money')}`);
    if (n.commitment !== initial.commitment) d.push(`compromisso: ${eur(initial.commitment)} → ${eur(n.commitment)}`);
    return d.join(' · ');
  };
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="Negociação">
        <div className="drawer-h">
          <div><div className="small muted">{n.media} · {n.year}</div><h2>{n.supplier || 'Nova negociação'}</h2></div>
          <button className="btn icon ghost" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="drawer-b">
          <section className="fsec sec-id">
            <div className="section-t">Acordo</div>
            <div className="form-grid">
              <Field label="Cliente"><select className="select" value={n.clientId} onChange={(e) => u({ clientId: e.target.value })}>{[...clients].sort((a, b) => a.number - b.number).map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}</select></Field>
              <Field label="Meio"><div className="seg">{(['TV', 'Rádio'] as const).map((m) => <button type="button" key={m} className={n.media === m ? 'on' : ''} onClick={() => u({ media: m })}>{m}</button>)}</div></Field>
              <Field label="Fornecedor"><select className="select" value={n.supplier} onChange={(e) => u({ supplier: e.target.value })}>{suppliers.map((s) => <option key={s}>{s}</option>)}</select></Field>
              <Field label="Ano"><input className="input num" type="number" value={n.year} onChange={(e) => u({ year: num(e.target.value) })} /></Field>
              <Field label="Estado"><select className="select" value={n.status} onChange={(e) => u({ status: e.target.value as NegotiationStatus })}>{STATUS.map((s) => <option key={s}>{s}</option>)}</select></Field>
            </div>
          </section>
          <section className="fsec sec-cost">
            <div className="section-t">Condições</div>
            <div className="form-grid three">
              <Field label="Desconto base (%)"><input className="input num" type="number" step={0.5} value={n.baseDiscount} onChange={(e) => u({ baseDiscount: num(e.target.value) })} /></Field>
              <Field label="Bónus (% GRP oferta)"><input className="input num" type="number" step={0.5} value={n.bonusPct} onChange={(e) => u({ bonusPct: num(e.target.value) })} /></Field>
              <Field label="Sobretaxa posição pref. (%)"><input className="input num" type="number" value={n.positionSurchargePct} onChange={(e) => u({ positionSurchargePct: num(e.target.value) })} /></Field>
              <Field label="CPP garantido (€ líq.)"><input className="input num" type="number" value={n.cppGuaranteed ?? ''} onChange={(e) => u({ cppGuaranteed: e.target.value === '' ? undefined : num(e.target.value) })} /></Field>
              <Field label="Target do CPP"><select className="select" value={n.target} onChange={(e) => u({ target: e.target.value })}>{TARGETS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></Field>
              <Field label="Compromisso anual (€ líq.)"><input className="input num" type="number" step={1000} value={n.commitment} onChange={(e) => u({ commitment: num(e.target.value) })} /></Field>
              <Field label="Quota mínima no meio (%)"><input className="input num" type="number" value={n.minSharePct ?? ''} onChange={(e) => u({ minSharePct: e.target.value === '' ? undefined : num(e.target.value) })} /></Field>
            </div>
          </section>
          <section className="fsec sec-breaks">
            <div className="section-t">Descontos por {n.media === 'TV' ? 'canal' : 'rádio'} e faixa horária (%)</div>
            {stations.length === 0 ? <p className="small muted" style={{ margin: 0 }}>Sem {n.media === 'TV' ? 'canais' : 'rádios'} deste fornecedor em Settings.</p> : (
              <table className="tbl neg-matrix">
                <thead><tr><th>{n.media === 'TV' ? 'Canal' : 'Rádio'}</th>{bands.map((b) => <th key={b} className="r">{b}</th>)}</tr></thead>
                <tbody>{stations.map((st) => (
                  <tr key={st}>
                    <td><b>{st}</b></td>
                    {bands.map((b) => (
                      <td key={b} className="r"><input className="input num" type="number" step={0.5} min={0} max={99} placeholder={String(n.baseDiscount)} aria-label={`Desconto ${st} ${b}`}
                        value={n.discountMatrix?.[st]?.[b] ?? ''} onChange={(e) => setCell(st, b, e.target.value)} /></td>
                    ))}
                  </tr>
                ))}</tbody>
              </table>
            )}
            <p className="small muted" style={{ margin: '6px 0 0' }}>Células vazias usam o desconto base ({n.baseDiscount}%). O escalão de volume atingido soma a estes valores. Cada spot usa o desconto do seu {n.media === 'TV' ? 'canal' : 'rádio'} e faixa.</p>
          </section>
          <section className="fsec sec-met">
            <div className="section-t">Escalões de desconto por volume</div>
            <div className="stack" style={{ gap: 6 }}>
              {n.tiers.map((t, i) => (
                <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
                  <span className="small muted">A partir de</span>
                  <input className="input num" type="number" step={10000} style={{ width: 140 }} value={t.minGross} aria-label="Investimento bruto anual mínimo" onChange={(e) => u({ tiers: n.tiers.map((x, j) => (j === i ? { ...x, minGross: num(e.target.value) } : x)) })} />
                  <span className="small muted">€ bruto/ano →</span>
                  <input className="input num" type="number" step={0.5} style={{ width: 80 }} value={t.extraDiscount} aria-label="Desconto adicional" onChange={(e) => u({ tiers: n.tiers.map((x, j) => (j === i ? { ...x, extraDiscount: num(e.target.value) } : x)) })} />
                  <span className="small muted">% adicional</span>
                  <button className="btn icon ghost" aria-label="Remover escalão" onClick={() => u({ tiers: n.tiers.filter((_, j) => j !== i) })}><Trash2 size={13} /></button>
                </div>
              ))}
              <button className="btn sm" style={{ justifySelf: 'start' }} onClick={() => u({ tiers: [...n.tiers, { minGross: 0, extraDiscount: 1 }] })}><Plus size={13} />Adicionar escalão</button>
            </div>
          </section>
          <section className="fsec sec-notes">
            <div className="section-t">Notas e histórico</div>
            <textarea className="input" rows={3} value={n.notes} onChange={(e) => u({ notes: e.target.value })} placeholder="Ponto de situação, contrapropostas, contactos…" />
            <div className="row" style={{ marginTop: 8, flexWrap: 'nowrap' }}>
              <input className="input" placeholder="Registar um passo da negociação (ex.: proposta recebida)" value={note} onChange={(e) => setNote(e.target.value)} />
              <button className="btn" disabled={!note.trim()} onClick={() => { setN({ ...n, log: [...n.log, { at: new Date().toISOString(), by: useStore.getState().currentUserId, text: note.trim() }] }); setNote(''); }}>Registar</button>
            </div>
            <div className="neg-log">
              {[...n.log].reverse().map((l, i) => (
                <div key={i}><span className="muted small">{new Date(l.at).toLocaleDateString('pt-PT')} · {users.find((x) => x.id === l.by)?.name ?? 'Equipa'}</span><div>{l.text}</div></div>
              ))}
              {n.log.length === 0 && <span className="small muted">Sem registos.</span>}
            </div>
          </section>
        </div>
        <div className="drawer-f">
          {exists && <ConfirmButton className="btn danger" label="Eliminar acordo?" onConfirm={() => { del(n.id); onClose(); }}><Trash2 size={14} />Eliminar</ConfirmButton>}
          <button className="btn" style={{ marginLeft: 'auto' }} onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={() => { const c = changes(); save(n, exists ? (c ? `Alterado: ${c}` : undefined) : 'Acordo criado'); onClose(); }}>Guardar</button>
        </div>
      </aside>
    </>
  );
}

export default function Negotiations() {
  const { client, campaigns, lines } = useClient();
  const all = useStore((s) => s.negotiations);
  const allClients = useStore((s) => s.clients);
  const [year, setYear] = useState(2027);
  const [media, setMedia] = useState<'Todos' | 'TV' | 'Rádio'>('Todos');
  const [editing, setEditing] = useState<Negotiation | null>(null);
  const list = useMemo(() => all.filter((n) => n.clientId === client?.id && n.year === year && (media === 'Todos' || n.media === media)), [all, client, year, media]);
  const rows = useMemo(() => list.map((n) => ({ n, u: negotiationUsage(n, campaigns, lines) })), [list, campaigns, lines]);
  if (!client) return null;
  const committed = rows.reduce((a, r) => a + r.n.commitment, 0);
  const planned = rows.reduce((a, r) => a + r.u.net, 0);
  const grossAll = rows.reduce((a, r) => a + r.u.gross, 0);
  const closed = rows.filter((r) => r.n.status === 'Fechado').length;

  return (
    <>
      <div className="page-head">
        <div><h1>Negociações TV & Rádio · {client.number} {client.name}</h1><p>Condições anuais com cada fornecedor. O investido é calculado a partir das inserções de TV e Rádio planeadas para este cliente no ano, e as condições são aplicadas no planeador de breaks.</p></div>
        <div className="actions">
          <select className="select" style={{ width: 'auto' }} aria-label="Cliente" value={client.id} onChange={(e) => useStore.setState({ activeClientId: e.target.value, activeCampaignId: '' })}>
            {[...allClients].sort((a, b) => a.number - b.number).map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}
          </select>
          <div className="seg">{[2026, 2027].map((y) => <button key={y} className={year === y ? 'on' : ''} onClick={() => setYear(y)}>{y}</button>)}</div>
          <div className="seg">{(['Todos', 'TV', 'Rádio'] as const).map((m) => <button key={m} className={media === m ? 'on' : ''} onClick={() => setMedia(m)}>{m}</button>)}</div>
          <button className="btn primary" onClick={() => setEditing({ id: uid('neg'), clientId: client.id, year, media: media === 'Rádio' ? 'Rádio' : 'TV', supplier: media === 'Rádio' ? RADIO_SUPPLIERS[0] : TV_SUPPLIERS[0], status: 'Em negociação', baseDiscount: 70, tiers: [], bonusPct: 0, target: 'A25-54', commitment: 0, positionSurchargePct: 15, notes: '', log: [] })}><Plus size={15} />Novo acordo</button>
        </div>
      </div>

      <div className="kpis" style={{ marginBottom: 16 }}>
        <div className="kpi hero"><div className="k">Compromisso {year}</div><div className="v">{eur(committed)}</div><div className="d">{rows.length} acordos · {closed} fechados</div></div>
        <div className="kpi"><div className="k">Investido (líquido)</div><div className="v">{eur(planned)}</div><div className={'meter' + (planned > committed ? '' : '')}><i style={{ width: `${Math.min(100, committed ? (planned / committed) * 100 : 0)}%` }} /></div><div className="d">{committed ? Math.round((planned / committed) * 100) : 0}% do compromisso</div></div>
        <div className="kpi"><div className="k">Bruto de tabela</div><div className="v">{eur(grossAll)}</div><div className="d">desconto médio {grossAll ? fmt((1 - planned / grossAll) * 100, 'pct') : '—'}</div></div>
        <div className="kpi"><div className="k">Por cumprir</div><div className="v">{eur(Math.max(0, committed - planned))}</div><div className="d">para atingir os compromissos</div></div>
      </div>

      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr>
            <th>Fornecedor</th><th>Meio</th><th>Estado</th><th className="r">Desconto</th><th className="r">Bónus</th>
            <th className="r">CPP garantido</th><th className="r">CPP real</th><th className="r">Compromisso</th><th>Consumo</th><th className="r">Quota</th>
          </tr></thead>
          <tbody>
            {rows.map(({ n, u }) => {
              const cppOk = n.cppGuaranteed === undefined || u.cpp === undefined || u.cpp <= n.cppGuaranteed;
              const shareOk = n.minSharePct === undefined || !u.mediaNet || u.share * 100 >= n.minSharePct;
              return (
                <tr key={n.id} className="clickable" onClick={() => setEditing(structuredClone(n))} {...rowKeys(() => setEditing(structuredClone(n)))}>
                  <td><b style={{ fontWeight: 600 }}>{n.supplier}</b>{n.notes && <div className="small muted" style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.notes}</div>}</td>
                  <td>{n.media}</td>
                  <td><span className={'pill ' + statusCls[n.status]}>{n.status}</span></td>
                  <td className="r"><b>{(() => { const vals = Object.values(n.discountMatrix ?? {}).flatMap((m) => Object.values(m)); const ex = u.tierReached?.extraDiscount ?? 0; return vals.length ? `${Math.min(...vals) + ex}–${Math.max(...vals) + ex}%` : fmt(u.effectiveDiscount, 'pct'); })()}</b><div className="small muted">{Object.keys(n.discountMatrix ?? {}).length ? 'por canal e faixa' : `base ${n.baseDiscount}%`}{u.tierReached ? ` + escalão ${u.tierReached.extraDiscount}%` : ''}</div></td>
                  <td className="r">{fmt(n.bonusPct, 'pct')}</td>
                  <td className="r">{n.cppGuaranteed ? `${eur(n.cppGuaranteed)}` : '—'}<div className="small muted">{TARGETS.find((t) => t.id === n.target)?.label}</div></td>
                  <td className="r" style={{ color: cppOk ? undefined : 'var(--bad)' }}>{u.cpp ? eur(u.cpp) : '—'}{!cppOk && <div className="small">acima do garantido</div>}</td>
                  <td className="r">{eur(n.commitment)}</td>
                  <td style={{ minWidth: 140 }}>
                    <div className={'meter' + (u.consumption > 1 ? '' : '')} style={{ marginTop: 0 }}><i style={{ width: `${Math.min(100, u.consumption * 100)}%`, background: u.consumption >= 1 ? 'var(--good)' : undefined }} /></div>
                    <div className="small muted num">{eur(u.net)} · {Math.round(u.consumption * 100)}%</div>
                  </td>
                  <td className="r" style={{ color: shareOk ? undefined : 'var(--warn)' }}>{u.mediaNet ? `${Math.round(u.share * 100)}%` : '—'}{n.minSharePct !== undefined && <div className="small muted">mín. {n.minSharePct}%</div>}</td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={10}><div className="empty"><h3>Sem acordos para {year}</h3>Crie o primeiro acordo com um canal ou grupo de rádio.</div></td></tr>}
          </tbody>
        </table>
      </div>
      <p className="small muted">Desconto efetivo = desconto base + escalão atingido pelo investimento bruto anual. Quota = peso do fornecedor no investimento líquido do cliente nesse meio. CPP real = investimento líquido ÷ GRP (incluindo bónus).</p>
      {editing && <Editor initial={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

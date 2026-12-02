import { useState } from 'react';
import { Lock, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useIsAdmin, useStore } from '../store/store';
import { RELATIONS, DEFAULT_INPUTS } from '../engine/calc';
import { LEVEL_LABELS } from '../engine/naming';
import { METRICS } from '../ui/format';
import { ConfirmButton, Field, TagInput } from '../ui/common';
import { TemplateEditor, TokenTemplateEditor } from '../ui/TemplateEditor';
import { UTM_PARAMS } from '../engine/utm';
import type { AccessLevel, NamingField, UserRole, UtmParam } from '../domain/types';
import AudienceBuilder from './AudienceBuilder';
import { uid } from '../domain/sampleData';
import type { Benchmark, Client, NamingLevel, Taxonomy } from '../domain/types';
import type { FormatSpec } from '../domain/specs';
import { ALL_MEDIA } from '../domain/media';

type Tab = 'audiences' | 'utm' | 'team' | 'clients' | 'taxonomy' | 'abbr' | 'templates' | 'metrics' | 'benchmarks' | 'integrations' | 'data';

export default function Settings() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const reset = useStore((s) => s.resetDemo);
  const notify = useStore((s) => s.notify);
  const admin = useIsAdmin();
  const [tab, setTab] = useState<Tab>(admin ? 'templates' : 'audiences');
  // Everything except the client's audiences is platform structure, owned by the IT team.
  const locked = !admin && tab !== 'audiences';
  const clients = useStore((s) => s.clients);
  const campaigns = useStore((s) => s.campaigns);
  const upsertClient = useStore((s) => s.upsertClient);
  const users = useStore((s) => s.users);
  const upsertUser = useStore((s) => s.upsertUser);
  const [newUser, setNewUser] = useState('');
  const activeClientId = useStore((s) => s.activeClientId);
  const lines = useStore((s) => s.lines);
  const allAudiences = useStore((s) => s.audiences);
  const deleteAudience = useStore((s) => s.deleteAudience);
  const [audBuilder, setAudBuilder] = useState(false);
  const activeClient = clients.find((c) => c.id === activeClientId);
  const clientAudiences = allAudiences.filter((a) => a.clientId === activeClientId);
  const setActiveClient = useStore((s) => s.setActiveClient);
  const [draft, setDraft] = useState<Client>({ id: '', number: 0, name: '', code: '', sector: '', brands: [] });
  const tx = settings.taxonomy;
  const setTx = (p: Partial<Taxonomy>) => setSettings({ ...settings, taxonomy: { ...tx, ...p } });
  const [newKey, setNewKey] = useState('');
  const [newVal, setNewVal] = useState('');
  const [abbrQ, setAbbrQ] = useState('');

  const tabs: [Tab, string][] = [['clients', 'Clientes'], ['audiences', 'Audiências do cliente'], ['utm', 'Regras de UTM'], ['team', 'Equipa'], ['taxonomy', 'Meios, canais e formatos'], ['abbr', 'Abreviaturas'], ['templates', 'Regras de naming'], ['metrics', 'Métricas e fórmulas'], ['benchmarks', 'Benchmarks'], ['integrations', 'Integrações'], ['data', 'Dados']];
  const setBm = (i: number, p: Partial<Benchmark>) => setSettings({ ...settings, benchmarks: settings.benchmarks.map((b, j) => (j === i ? { ...b, ...p } : b)) });

  return (
    <>
      <div className="page-head"><div><h1>Settings</h1><p>Clientes e as suas audiências, regras de naming e de UTM, equipa, listas de referência, abreviaturas e benchmarks.</p></div></div>
      <div className="tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{!admin && k !== 'audiences' && <Lock size={11} style={{ marginLeft: 5, verticalAlign: -1, opacity: 0.6 }} role="img" aria-label="só leitura" />}</button>)}</div>
      {locked && <div className="lock-note" role="note"><Lock size={14} />Só leitura. A estrutura da plataforma (clientes, regras de naming e UTM, listas, fórmulas, equipa e dados) só pode ser alterada pela equipa de IT. Pode criar e editar campanhas, inserções, negociações e audiências.</div>}
      <fieldset className="lock-fs" disabled={locked}>
        <legend className="sr-only">Estrutura da plataforma</legend>

      {tab === 'utm' && (() => {
        const utm = settings.utm;
        const setUtm = (p: Partial<typeof utm>) => setSettings({ ...settings, utm: { ...utm, ...p } });
        const UTM_FIELDS: NamingField[] = ['utmSource', 'utmMedium', 'campaignNumber', 'campaign', 'client', 'brand', 'year', 'quarter', 'media', 'channel', 'platform', 'objective', 'funnel', 'campaignType', 'theme', 'segment', 'audienceType', 'format', 'creative', 'version', 'startMonth', 'free'];
        const DESC: Record<UtmParam, string> = {
          utm_source: 'origem do tráfego (plataforma)', utm_medium: 'tipo de meio', utm_campaign: 'identifica a campanha',
          utm_content: 'distingue anúncios: formato, criatividade, versão e tema', utm_term: 'segmento / ad group ou keyword', utm_id: 'id da campanha',
        };
        const mapEditor = (k: 'sourceMap' | 'mediumMap', label: string, keys: string[]) => (
          <div className="card span-6"><div className="card-h"><h2>{label}</h2></div><div className="card-b">
            <table className="tbl"><tbody>{keys.map((key) => (
              <tr key={key}><td>{key}</td><td><input className="input mono" style={{ height: 26 }} value={utm[k][key] ?? ''} placeholder="(automático)" aria-label={`${label} ${key}`}
                onChange={(e) => setUtm({ [k]: { ...utm[k], [key]: e.target.value.toLowerCase().replace(/\s+/g, '_') } } as Partial<typeof utm>)} /></td></tr>
            ))}</tbody></table>
          </div></div>
        );
        return (
          <div className="grid">
            <div className="card span-12">
              <div className="card-h"><h2>Regras de UTM</h2><span className="sub">os UTMs são gerados para cada anúncio a partir dos campos da campanha e da inserção</span></div>
              <div className="card-b stack">
                {UTM_PARAMS.map((p) => (
                  <div key={p} className="utm-rule">
                    <div><code className="mono">{p}</code><div className="small muted">{DESC[p]}</div></div>
                    <TokenTemplateEditor compact template={utm.params[p]} fields={UTM_FIELDS} onChange={(patch) => setUtm({ params: { ...utm.params, [p]: { ...utm.params[p], ...patch } } })} />
                  </div>
                ))}
              </div>
            </div>
            {mapEditor('sourceMap', 'utm_source por plataforma', [...new Set(Object.values(tx.platforms).flat())].filter((x) => !['SIC', 'TVI', 'RTP1', 'RFM', 'Renascença', 'Rádio Comercial', 'Mega Hits', 'Antena 1', 'TSF', 'CNN Portugal', 'SIC Notícias', 'Rede Mupis Lisboa', 'Rede Mupis Porto', 'Abrigos Nacional', 'NOS Cinemas', 'Outdoors Nacional'].includes(x)))}
            {mapEditor('mediumMap', 'utm_medium por canal', tx.channels.Digital ?? [])}
          </div>
        );
      })()}

      {tab === 'audiences' && (
        <div className="card">
          <div className="card-h">
            <h2>Audiências · {activeClient?.number} {activeClient?.name}</h2>
            <span className="sub">criadas sempre com a mesma regra: TIPO_FONTE_REGRA_JANELA (ex.: RMK_SITE_VISITANTES_30D)</span>
            <div className="right"><button className="btn primary sm" onClick={() => setAudBuilder(true)}><Plus size={13} />Criar audiência</button></div>
          </div>
          <div className="card-b">
            <table className="tbl">
              <thead><tr><th>Nome</th><th>Tipo</th><th>Fonte</th><th>Regra</th><th>Janela / %</th><th>Usada em</th><th>Criada por</th><th><span className="sr-only">Ações</span></th></tr></thead>
              <tbody>{clientAudiences.map((a) => {
                const used = lines.filter((l) => l.targeting?.audienceIds.includes(a.id)).length;
                return (
                  <tr key={a.id}>
                    <td className="mono">{a.name}</td><td>{a.type}</td><td>{a.type === 'Lookalike' ? clientAudiences.find((x) => x.id === a.seedId)?.name ?? '—' : a.source || '—'}</td>
                    <td>{a.detail || '—'}</td><td>{a.windowDays ? `${a.windowDays} dias` : a.lookalikePct ? `${a.lookalikePct}%` : '—'}</td>
                    <td className="r">{used} inserções</td><td className="muted">{users.find((u) => u.id === a.createdBy)?.name ?? '—'}</td>
                    <td><ConfirmButton className="btn icon ghost" label="Eliminar?" onConfirm={() => deleteAudience(a.id)}><Trash2 size={14} /></ConfirmButton></td>
                  </tr>
                );
              })}</tbody>
            </table>
            <p className="small muted">As audiências são de cada cliente. Para ver as de outro cliente, mude o cliente no menu lateral.</p>
          </div>
          {audBuilder && <AudienceBuilder clientId={activeClientId} onClose={() => setAudBuilder(false)} />}
        </div>
      )}

      {tab === 'team' && (
        <div className="card" style={{ maxWidth: 900 }}>
          <div className="card-h"><h2>Equipa de planeamento</h2><span className="sub">os meios habituais definem o responsável por defeito em cada campanha (pode ser alterado nos Dados gerais)</span></div>
          <div className="card-b stack">
            <table className="tbl">
              <thead><tr><th>Nome</th><th>Iniciais</th><th>Função</th><th>Acesso</th><th>Meios habituais</th></tr></thead>
              <tbody>{users.map((u) => (
                <tr key={u.id}>
                  <td><input className="input" style={{ height: 28 }} aria-label="Nome" value={u.name} onChange={(e) => upsertUser({ ...u, name: e.target.value })} /></td>
                  <td><input className="input" style={{ height: 28, width: 64 }} aria-label="Iniciais" value={u.initials} maxLength={3} onChange={(e) => upsertUser({ ...u, initials: e.target.value.toUpperCase() })} /></td>
                  <td><select className="select" style={{ height: 28 }} aria-label="Função" value={u.role ?? ''} onChange={(e) => upsertUser({ ...u, role: (e.target.value || undefined) as UserRole | undefined })}>
                    <option value="">—</option>{(['Media planner', 'Account', 'Team Leader', 'Value', 'Research', 'Programmatic & AdOps', 'Financeiro', 'Direção', 'Equipa IT'] as UserRole[]).map((r) => <option key={r}>{r}</option>)}
                  </select></td>
                  <td><select className="select" style={{ height: 28 }} aria-label={`Acesso de ${u.name}`} value={u.access ?? 'user'} onChange={(e) => {
                    const access = e.target.value as AccessLevel;
                    if (access === 'user' && u.access === 'admin' && users.filter((x) => x.access === 'admin').length === 1) { notify('Tem de existir pelo menos um administrador.'); return; }
                    upsertUser({ ...u, access });
                  }}><option value="user">Utilizador</option><option value="admin">Administrador (IT)</option></select></td>
                  <td style={{ whiteSpace: 'normal', minWidth: 280 }}><TagInput label={`meios de ${u.name}`} value={u.media} onChange={(media) => upsertUser({ ...u, media })} suggestions={tx.media} /></td>
                </tr>
              ))}</tbody>
            </table>
            <form className="row" onSubmit={(e) => { e.preventDefault(); const n = newUser.trim(); if (!n) return; upsertUser({ id: uid('usr'), name: n, initials: n.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase(), access: 'user', media: [] }); setNewUser(''); }}>
              <input className="input" style={{ maxWidth: 280 }} placeholder="Nome da nova pessoa" value={newUser} onChange={(e) => setNewUser(e.target.value)} />
              <button className="btn primary" type="submit" disabled={!newUser.trim()}><Plus size={14} />Adicionar</button>
            </form>
            <p className="small muted" style={{ margin: 0 }}>Neste protótipo, o utilizador ativo escolhe-se no fundo do menu lateral. Numa versão com servidor, cada pessoa entra com a sua conta e vê as alterações dos colegas em tempo real.</p>
          </div>
        </div>
      )}

      {tab === 'clients' && (
        <div className="grid">
          <div className="card span-8">
            <div className="card-h"><h2>Clientes</h2><span className="sub">o número é atribuído automaticamente; o código entra nos namings</span></div>
            <div className="card-b">
              <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Tabela" style={{ boxShadow: 'none' }}>
                <table className="tbl">
                  <thead><tr><th>Nº</th><th>Nome</th><th>Código</th><th>Setor</th><th>Marcas</th><th className="r">Campanhas</th><th><span className="sr-only">Ações</span></th></tr></thead>
                  <tbody>{clients.map((c) => (
                    <tr key={c.id}>
                      <td className="num muted">{c.number}</td>
                      <td><input className="input" style={{ height: 28 }} aria-label="Nome do cliente" value={c.name} onChange={(e) => upsertClient({ ...c, name: e.target.value })} /></td>
                      <td><input className="input mono" style={{ height: 28, width: 80 }} aria-label="Código" value={c.code} onChange={(e) => upsertClient({ ...c, code: e.target.value.toUpperCase() })} /></td>
                      <td><input className="input" style={{ height: 28, width: 140 }} aria-label="Setor" value={c.sector} onChange={(e) => upsertClient({ ...c, sector: e.target.value })} /></td>
                      <td style={{ whiteSpace: 'normal', minWidth: 260 }}><TagInput label={`marcas de ${c.name}`} value={c.brands} onChange={(brands) => upsertClient({ ...c, brands })} /></td>
                      <td className="r">{campaigns.filter((x) => x.clientId === c.id).length}</td>
                      <td><button className="btn sm" onClick={() => setActiveClient(c.id)}>Abrir</button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
          </div>
          <form className="card span-4" onSubmit={(e) => {
            e.preventDefault();
            if (!draft.name.trim() || !draft.code.trim()) return;
            const c = { ...draft, id: uid('cli'), brands: draft.brands.length ? draft.brands : [draft.name] };
            upsertClient(c); setDraft({ id: '', number: 0, name: '', code: '', sector: '', brands: [] }); notify(`Cliente ${c.name} criado`); setActiveClient(c.id);
          }}>
            <div className="card-h"><h2>Novo cliente</h2></div>
            <div className="card-b stack">
              <label className="field"><span>Nome</span><input id="nc-name" className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
              <label className="field"><span>Código para namings</span><input id="nc-code" className="input mono" value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} placeholder="Ex.: ABC" /></label>
              <label className="field"><span>Setor</span><input id="nc-sector" className="input" value={draft.sector} onChange={(e) => setDraft({ ...draft, sector: e.target.value })} /></label>
              <div className="field"><span>Marcas</span><TagInput label="marcas" value={draft.brands} onChange={(brands) => setDraft({ ...draft, brands })} placeholder="Enter para adicionar" /></div>
              <button className="btn primary" type="submit" disabled={!draft.name.trim() || !draft.code.trim()}><Plus size={14} />Criar cliente</button>
            </div>
          </form>
        </div>
      )}

      {tab === 'taxonomy' && (
        <div className="grid">
          <div className="card span-6"><div className="card-h"><h2>Meios</h2></div><div className="card-b"><TagInput label="meios" value={tx.media} onChange={(media) => setTx({ media, channels: Object.fromEntries(media.map((m) => [m, tx.channels[m] ?? []])) })} /></div></div>
          <div className="card span-6"><div className="card-h"><h2>Formatos publicitários</h2></div><div className="card-b"><TagInput label="formatos" value={tx.formats} onChange={(formats) => setTx({ formats })} /></div></div>
          <div className="card span-6">
            <div className="card-h"><h2>Canais por meio</h2></div>
            <div className="card-b stack">{tx.media.map((m) => (
              <div key={m} className="field"><span>{m}</span><TagInput label={`canais de ${m}`} value={tx.channels[m] ?? []} onChange={(v) => setTx({ channels: { ...tx.channels, [m]: v } })} /></div>
            ))}</div>
          </div>
          <div className="card span-6">
            <div className="card-h"><h2>Fornecedores e plataformas / publishers</h2></div>
            <div className="card-b stack">
              <div className="field"><span>Fornecedores</span><TagInput label="fornecedores" value={tx.suppliers} onChange={(suppliers) => setTx({ suppliers, platforms: Object.fromEntries(suppliers.map((s) => [s, tx.platforms[s] ?? []])) })} /></div>
              {tx.suppliers.map((s) => <div key={s} className="field"><span>{s}</span><TagInput label={`plataformas de ${s}`} value={tx.platforms[s] ?? []} onChange={(v) => setTx({ platforms: { ...tx.platforms, [s]: v } })} /></div>)}
            </div>
          </div>
          <div className="card span-4"><div className="card-h"><h2>Objetivos</h2></div><div className="card-b"><TagInput label="objetivos" value={tx.objectives} onChange={(objectives) => setTx({ objectives })} /></div></div>
          <div className="card span-4"><div className="card-h"><h2>Temas editoriais</h2></div><div className="card-b"><TagInput label="temas" value={tx.themes} onChange={(themes) => setTx({ themes })} /></div></div>
          <div className="card span-4"><div className="card-h"><h2>Segmentações</h2></div><div className="card-b"><TagInput label="segmentações" value={tx.segments} onChange={(segments) => setTx({ segments })} /></div></div>
        </div>
      )}

      {tab === 'abbr' && (
        <div className="card">
          <div className="card-h"><h2>Dicionário de abreviaturas</h2><span className="sub">{Object.keys(settings.abbreviations).length} entradas · usadas nos campos marcados "ABR" dos templates</span>
            <div className="right"><input className="input" style={{ width: 220 }} placeholder="Procurar…" value={abbrQ} onChange={(e) => setAbbrQ(e.target.value)} aria-label="Procurar abreviatura" /></div></div>
          <div className="card-b stack">
            <form className="row" onSubmit={(e) => { e.preventDefault(); if (!newKey.trim() || !newVal.trim()) return; setSettings({ ...settings, abbreviations: { ...settings.abbreviations, [newKey.trim()]: newVal.trim() } }); setNewKey(''); setNewVal(''); }}>
              <input className="input" style={{ flex: 2, minWidth: 160 }} placeholder="Valor (ex.: Awareness)" value={newKey} onChange={(e) => setNewKey(e.target.value)} />
              <input className="input mono" style={{ flex: 1, minWidth: 100 }} placeholder="Código (ex.: AWR)" value={newVal} onChange={(e) => setNewVal(e.target.value.toUpperCase())} />
              <button className="btn primary" type="submit"><Plus size={14} />Adicionar</button>
            </form>
            <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Abreviaturas" style={{ maxHeight: locked ? undefined : 480, boxShadow: 'none' }}>
              <table className="tbl">
                <thead><tr><th>Valor</th><th>Código</th><th><span className="sr-only">Ações</span></th></tr></thead>
                <tbody>
                  {Object.entries(settings.abbreviations).filter(([k, v]) => !abbrQ || (k + v).toLowerCase().includes(abbrQ.toLowerCase())).map(([k, v]) => (
                    <tr key={k}>
                      <td>{k}</td>
                      <td><input className="input mono" style={{ height: 28, maxWidth: 200 }} value={v} aria-label={`Código para ${k}`} onChange={(e) => setSettings({ ...settings, abbreviations: { ...settings.abbreviations, [k]: e.target.value } })} /></td>
                      <td style={{ width: 40 }}><button className="btn icon ghost" aria-label={`Remover ${k}`} onClick={() => { const a = { ...settings.abbreviations }; delete a[k]; setSettings({ ...settings, abbreviations: a }); }}><Trash2 size={14} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'templates' && (
        <div className="stack" style={{ gap: 16 }}>
          {(['campaign', 'adgroup', 'ad', 'offline', 'offlinePiece'] as NamingLevel[]).map((l) => (
            <div key={l} className="card"><div className="card-h"><h2>{LEVEL_LABELS[l]}</h2><span className="sub">{l === 'offline' || l === 'offlinePiece' ? 'meios offline: TV, Rádio, Imprensa, Exterior, Cinema' : 'Digital'}</span></div><div className="card-b"><TemplateEditor level={l} /></div></div>
          ))}
        </div>
      )}

      {tab === 'metrics' && (
        <div className="grid">
          <div className="card span-7">
            <div className="card-h"><h2>Fórmulas do motor de cálculo</h2><span className="sub">{RELATIONS.length} relações, aplicadas em todas as direções possíveis</span></div>
            <div className="card-b">
              <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Métricas e fórmulas" style={{ maxHeight: locked ? undefined : 520, boxShadow: 'none' }}>
                <table className="tbl"><thead><tr><th>Calcula</th><th>Fórmula</th></tr></thead>
                  <tbody>{RELATIONS.map((r, i) => <tr key={i}><td><b>{METRICS[r.target].label}</b></td><td className="mono" style={{ fontSize: 11.5 }}>{r.label}</td></tr>)}</tbody></table>
              </div>
            </div>
          </div>
          <div className="card span-5">
            <div className="card-h"><h2>Inputs por tipo de compra</h2><span className="sub">valores que o planeador introduz por defeito</span></div>
            <div className="card-b">
              <table className="tbl"><thead><tr><th>Compra</th><th>Inputs manuais</th></tr></thead>
                <tbody>{Object.entries(DEFAULT_INPUTS).map(([b, ks]) => <tr key={b}><td><b>{b}</b></td><td style={{ whiteSpace: 'normal' }}>{ks.map((k) => METRICS[k].short).join(', ')}</td></tr>)}</tbody></table>
              <p className="small muted">Qualquer métrica pode passar de automática a manual no editor da linha. Se os valores introduzidos forem incompatíveis entre si, a linha é assinalada.</p>
            </div>
          </div>
        </div>
      )}

      {tab === 'benchmarks' && (
        <div className="card">
          <div className="card-h"><h2>Benchmarks por plataforma</h2><span className="sub">pré-preenchem CPM, CTR, VTR e CVR em novas linhas</span>
            <div className="right"><button className="btn sm" onClick={() => setSettings({ ...settings, benchmarks: [...settings.benchmarks, { platform: 'Nova plataforma' }] })}><Plus size={13} />Adicionar</button></div></div>
          <div className="card-b">
            <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Tabela" style={{ boxShadow: 'none' }}>
              <table className="tbl">
                <thead><tr><th>Plataforma</th><th className="r">CPM (€)</th><th className="r">CTR (%)</th><th className="r">VTR (%)</th><th className="r">CVR (%)</th><th><span className="sr-only">Ações</span></th></tr></thead>
                <tbody>{settings.benchmarks.map((b, i) => (
                  <tr key={i}>
                    <td><input className="input" style={{ height: 28 }} value={b.platform} aria-label="Plataforma" onChange={(e) => setBm(i, { platform: e.target.value })} /></td>
                    {(['cpm', 'ctr', 'vtr', 'cvr'] as const).map((k) => (
                      <td key={k} className="r"><input className="input num" style={{ height: 28, width: 90, textAlign: 'right' }} type="number" step="0.01" aria-label={k} value={b[k] ?? ''} onChange={(e) => setBm(i, { [k]: e.target.value === '' ? undefined : Number(e.target.value) })} /></td>
                    ))}
                    <td style={{ width: 40 }}><button className="btn icon ghost" aria-label="Remover benchmark" onClick={() => setSettings({ ...settings, benchmarks: settings.benchmarks.filter((_, j) => j !== i) })}><Trash2 size={14} /></button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        </div>
      )}


      {tab === 'integrations' && (
        <div className="card" style={{ maxWidth: 760 }}>
          <div className="card-h"><h2>CSBuilder da agência</h2><span className="sub">abre dentro da ferramenta CSBuilder do Planwise</span></div>
          <div className="card-b form-grid">
            <Field label="Endereço (URL)" hint={settings.integrations?.csbuilderUrl && !/^https:\/\//i.test(settings.integrations.csbuilderUrl) ? 'tem de começar por https://' : undefined} className="full">
              <input className="input mono" type="url" placeholder="https://csbuilder.agencia.pt/…" value={settings.integrations?.csbuilderUrl ?? ''} onChange={(e) => setSettings({ ...settings, integrations: { ...settings.integrations, csbuilderUrl: e.target.value.trim() || undefined } })} />
            </Field>
            <Field label="Nome no menu"><input className="input" placeholder="CSBuilder da agência" value={settings.integrations?.csbuilderName ?? ''} onChange={(e) => setSettings({ ...settings, integrations: { ...settings.integrations, csbuilderName: e.target.value || undefined } })} /></Field>
            <p className="small muted full" style={{ margin: 0 }}>Se o CSBuilder não permitir ser aberto dentro de outra página, aparece um botão para o abrir numa janela nova. O login é o do próprio CSBuilder.</p>
          </div>
        </div>
      )}

      {tab === 'data' && (
        <div className="card" style={{ maxWidth: 640 }}>
          <div className="card-h"><h2>Dados do protótipo</h2></div>
          <div className="card-b stack">
            <p className="small" style={{ margin: 0, color: 'var(--ink-2)' }}>Os dados ficam guardados neste browser. Os dados de exemplo usam 3 clientes fictícios. Para mover os dados entre computadores use, numa campanha, Resumo & exportação › Plano completo (JSON).</p>
            <ConfirmButton className="btn" label="Confirmar: repor dados de exemplo" onConfirm={() => { reset(); notify('Dados de exemplo repostos'); }}><RotateCcw size={14} />Repor dados de exemplo</ConfirmButton>
          </div>
        </div>
      )}
      </fieldset>
    </>
  );
}

/** CSBuilder › Especificações técnicas: everyone consults the library, IT edits it. */
export function SpecsPage() {
  const admin = useIsAdmin();
  return (
    <>
      <div className="page-head"><div><h1>Especificações técnicas</h1><p>Biblioteca de formatos usada nos pedidos de materiais</p></div></div>
      {!admin && <div className="lock-note" role="note"><Lock size={14} />Só leitura. A biblioteca de especificações é mantida pela equipa de IT.</div>}
      <SpecsLibrary readOnly={!admin} />
    </>
  );
}

/** Library of technical specs per format, used by the material requests (edited by IT). */
function SpecsLibrary({ readOnly = false }: { readOnly?: boolean }) {
  const specs = useStore((s) => s.specs);
  const setSpecs = useStore((s) => s.setSpecs);
  const [media, setMedia] = useState('Digital');
  const list = specs.filter((s) => s.media === media);
  const set = (id: string, p: Partial<FormatSpec>) => setSpecs(specs.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const cols: [keyof FormatSpec, string, number][] = [['format', 'Formato', 150], ['vehicle', 'Suporte (vazio = todos)', 150], ['dimensions', 'Dimensões', 200], ['fileType', 'Ficheiro', 180], ['maxWeight', 'Peso máx.', 110], ['duration', 'Duração', 130], ['copy', 'Texto / copy', 220], ['notes', 'Notas', 240], ['deliverTo', 'Entregar a', 160]];
  return (
    <div className="card">
      <div className="card-h"><h2>Especificações técnicas</h2><span className="sub">usadas nos pedidos de materiais; valores de referência a confirmar com as fichas de cada fornecedor</span></div>
      <div className="card-b stack">
        <div className="seg" role="group" aria-label="Meio">{ALL_MEDIA.map((m) => <button key={m} className={media === m ? 'on' : ''} onClick={() => setMedia(m)}>{m}</button>)}</div>
        <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Especificações técnicas" style={{ boxShadow: 'none' }}>
          <table className="tbl">
            <thead><tr>{cols.map(([, l]) => <th key={l}>{l}</th>)}<th className="r">Dias úteis</th><th><span className="sr-only">Ações</span></th></tr></thead>
            <tbody>{list.map((s) => (
              <tr key={s.id}>
                {readOnly ? <>{cols.map(([k, , w]) => <td key={k} className="small" style={{ minWidth: Math.min(w, 180) }}>{(s[k] as string | undefined) || '—'}</td>)}<td className="r">{s.leadDays}</td><td /></> : <>
                {cols.map(([k, l, w]) => <td key={k}><input className="input" style={{ height: 28, minWidth: w }} aria-label={`${l} de ${s.format}`} value={(s[k] as string | undefined) ?? ''} onChange={(e) => set(s.id, { [k]: e.target.value || undefined })} /></td>)}
                <td className="r"><input className="input num" type="number" min={0} style={{ height: 28, width: 70 }} aria-label={`Antecedência de ${s.format}`} value={s.leadDays} onChange={(e) => set(s.id, { leadDays: Number(e.target.value) || 0 })} /></td>
                <td><button className="btn icon ghost" aria-label={`Remover ${s.format}`} onClick={() => setSpecs(specs.filter((x) => x.id !== s.id))}><Trash2 size={13} /></button></td>
                </>}
              </tr>
            ))}</tbody>
          </table>
        </div>
        {!readOnly && <button className="btn sm" style={{ justifySelf: 'start' }} onClick={() => setSpecs([...specs, { id: uid('spec'), media, format: 'Novo formato', dimensions: '', fileType: '', leadDays: 5 }])}><Plus size={13} />Adicionar especificação</button>}
      </div>
    </div>
  );
}

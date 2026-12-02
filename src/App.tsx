import { useEffect, useMemo, useState } from 'react';
import { BarChart3, CalendarDays, Handshake, Check, ChevronsUpDown, Contact, FolderKanban, KanbanSquare, Moon, Plus, Receipt, Search, Settings as Cog, Landmark, Gem, Megaphone, PackageOpen, FileSignature, PanelLeftClose, PanelLeftOpen, ChevronRight, LayoutGrid, Ruler, Pickaxe, Radar, ServerCog, Users } from 'lucide-react';
import { hashToPage, spaceForPage, useClient, useStore, type Page } from './store/store';
import { Toast, useOutside } from './ui/common';
import { FolderControl } from './ui/FolderControl';
import { UserSwitcher } from './ui/UserSwitcher';
import Home from './pages/Home';
import { SpecsPage } from './pages/Settings';
import { CLIENT_SPACES, TOOLS, toolOf, type Tool } from './domain/teams';
import { CommandPalette } from './ui/CommandPalette';
import OrdersPage from './pages/Orders';
import { onSaved } from './export/download';

// tell the user where each file was written when an export folder is in use
onSaved((text) => useStore.getState().notify(text));
import ClientDashboard from './pages/ClientDashboard';
import ClientCampaigns from './pages/ClientCampaigns';
import CampaignWorkspace from './pages/CampaignWorkspace';
import Settings from './pages/Settings';
import Negotiations from './pages/Negotiations';
import ClientFile from './pages/ClientFile';
import Tasks from './pages/Tasks';
import MediaSpace from './pages/MediaSpace';
import AdOpsSpace from './pages/AdOpsSpace';
import FinanceSpace from './pages/FinanceSpace';
import ValueSpace from './pages/ValueSpace';
import Miner from './pages/Miner';
import Materials from './pages/Materials';
import { spacesFor, type Space } from './domain/teams';
import Billing from './pages/Billing';
import type { Campaign } from './domain/types';

function toggleTheme() {
  const root = document.documentElement;
  const cur = root.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  root.dataset.theme = cur === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('planwise-theme', root.dataset.theme); } catch { /* ignore */ }
}

function ClientSwitcher() {
  const clients = useStore((s) => s.clients);
  const activeId = useStore((s) => s.activeClientId);
  const setActive = useStore((s) => s.setActiveClient);
  const go = useStore((s) => s.go);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const me = useStore((s) => s.currentUserId);
  const mineCount = clients.filter((c) => c.accountOwnerId === me).length;
  const [mine, setMine] = useState(false);
  const ref = useOutside<HTMLDivElement>(() => setOpen(false));
  const client = clients.find((c) => c.id === activeId) ?? clients[0];
  const list = [...clients].sort((a, b) => a.name.localeCompare(b.name, 'pt'))
    .filter((c) => (!mine || c.accountOwnerId === me) && (!q || `${c.number} ${c.name} ${c.code} ${c.brands.join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <div className="client-switch" ref={ref}>
      <div className="nav-label" style={{ paddingTop: 0 }}>Cliente</div>
      <button className="cs-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Escolher cliente">
        <span className="cs-num num">{client?.number}</span>
        <span className="cs-name" style={{ flex: 1, minWidth: 0 }}>{client?.name}</span>
        <ChevronsUpDown size={14} />
      </button>
      {open && (
        <div className="cs-menu">
          <input autoFocus className="input" placeholder="Nome, nº ou marca do cliente…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Procurar cliente"
            onKeyDown={(e) => { if (e.key === 'Enter' && list[0]) { setActive(list[0].id); setOpen(false); setQ(''); } if (e.key === 'Escape') setOpen(false); }} />
          {mineCount > 0 && (
            <div className="seg" role="group" aria-label="Que clientes mostrar" style={{ justifySelf: 'start' }}>
              <button className={!mine ? 'on' : ''} onClick={() => setMine(false)}>Todos ({clients.length})</button>
              <button className={mine ? 'on' : ''} onClick={() => setMine(true)}>Os meus ({mineCount})</button>
            </div>
          )}
          <div className="cs-list" role="listbox">
            {list.map((c) => (
              <button key={c.id} role="option" aria-selected={c.id === client?.id} className={'cs-item' + (c.id === client?.id ? ' on' : '')} onClick={() => { setActive(c.id); setOpen(false); setQ(''); }}>
                <span className="cs-num num">{c.number}</span>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                {c.id === client?.id && <Check size={13} />}
              </button>
            ))}
            {list.length === 0 && <div className="small muted" style={{ padding: 8 }}>Nenhum cliente encontrado.</div>}
          </div>
          <button className="cs-item cs-manage" onClick={() => { setOpen(false); go('settings'); }}><Plus size={13} />Gerir / criar clientes</button>
        </div>
      )}
    </div>
  );
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addMonths = (d: Date, n: number) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; };

function CampaignList() {
  const { campaigns } = useClient();
  const activeId = useStore((s) => s.activeCampaignId);
  const page = useStore((s) => s.page);
  const open = useStore((s) => s.openCampaign);
  const create = useStore((s) => s.createCampaign);
  const [q, setQ] = useState('');
  const [period, setPeriod] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [limit, setLimit] = useState(60);
  const years = useMemo(() => [...new Set(campaigns.map((c) => c.year))].sort((a, b) => b - a), [campaigns]);

  const range = useMemo((): [string, string] | null => {
    const today = new Date();
    if (period === 'all') return null;
    if (period === 'now') return [iso(today), iso(today)];
    if (period === 'next3') return [iso(today), iso(addMonths(today, 3))];
    if (period === 'last3') return [iso(addMonths(today, -3)), iso(today)];
    if (period === 'custom') return from || to ? [from || '0000-01-01', to || '9999-12-31'] : null;
    return [`${period}-01-01`, `${period}-12-31`];
  }, [period, from, to]);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase().replace(/^#/, '');
    return campaigns
      .filter((c) => (!range || (c.start <= range[1] && c.end >= range[0])) && (!ql || `${c.number} ${c.name} ${c.code}`.toLowerCase().includes(ql)))
      .sort((a, b) => b.start.localeCompare(a.start) || b.number - a.number);
  }, [campaigns, range, q]);

  return (
    <div className="camp-list">
      <div className="nav-label" style={{ display: 'flex', alignItems: 'center' }}>Campanhas<button className="side-add" onClick={create} title="Nova campanha" aria-label="Nova campanha"><Plus size={14} /></button></div>
      <div className="side-search"><Search size={13} /><input placeholder="Nome ou nº da campanha…" value={q} onChange={(e) => { setQ(e.target.value); setLimit(60); }} aria-label="Procurar campanha por nome ou número" /></div>
      <div className="side-search side-select">
        <CalendarDays size={13} />
        <select value={period} onChange={(e) => { setPeriod(e.target.value); setLimit(60); }} aria-label="Filtrar por data">
          <option value="all">Todas as datas</option>
          <option value="now">A decorrer hoje</option>
          <option value="next3">Próximos 3 meses</option>
          <option value="last3">Últimos 3 meses</option>
          {years.map((y) => <option key={y} value={String(y)}>{y}</option>)}
          <option value="custom">Escolher datas…</option>
        </select>
      </div>
      {period === 'custom' && (
        <div className="side-dates">
          <label><span>De</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label><span>Até</span><input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
      )}
      <div className="side-count">{list.length} {list.length === 1 ? 'campanha' : 'campanhas'}</div>
      <div className="camp-items">
        {list.slice(0, limit).map((c) => <CampaignItem key={c.id} c={c} on={page === 'campaign' && c.id === activeId} onClick={() => open(c.id)} />)}
        {list.length > limit && <button className="side-more" onClick={() => setLimit(limit + 100)}>Mostrar mais ({list.length - limit})</button>}
        {list.length === 0 && <div className="side-empty">Nenhuma campanha para esta pesquisa ou período.</div>}
      </div>
    </div>
  );
}

function CampaignItem({ c, on, onClick }: { c: Campaign; on: boolean; onClick: () => void }) {
  return (
    <button className={'camp-item' + (on ? ' active' : '')} onClick={onClick} title={`Nº ${c.number} · ${c.name} · ${c.brand} · ${c.status}`}>
      <span className="ci-name">{c.name || 'Nova campanha'}</span>
    </button>
  );
}

const SIDE_MIN = 180, SIDE_MAX = 440, SIDE_DEFAULT = 224;
const readSideW = () => { try { const v = Number(localStorage.getItem('planwise-side-w')); return v >= SIDE_MIN && v <= SIDE_MAX ? v : SIDE_DEFAULT; } catch { return SIDE_DEFAULT; } };

/** Drag the sidebar edge to resize; double-click resets. Arrow keys work when the handle has focus. */
function useSidebarWidth() {
  const [w, setW] = useState(readSideW);
  useEffect(() => { try { localStorage.setItem('planwise-side-w', String(w)); } catch { /* ignore */ } }, [w]);
  const clamp = (n: number) => Math.min(SIDE_MAX, Math.max(SIDE_MIN, n));
  const onPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX, startW = w;
    const move = (ev: PointerEvent) => setW(clamp(startW + ev.clientX - startX));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('resizing'); };
    document.body.classList.add('resizing');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') setW((x) => clamp(x - 16));
    if (e.key === 'ArrowRight') setW((x) => clamp(x + 16));
  };
  return { w, onPointerDown, onKeyDown, reset: () => setW(SIDE_DEFAULT) };
}

const SPACE_ICON: Record<Space, typeof BarChart3> = { clients: Users, media: Megaphone, adops: Radar, value: Gem, finance: Landmark, miner: Pickaxe, it: ServerCog, csbuilder: PackageOpen };
const TOOL_LABEL = Object.fromEntries(TOOLS.map((t) => [t.id, t.label])) as Record<Tool, string>;

/** Team spaces: each person sees the spaces of their team (the client view is for everyone). */
/** Less frequent client pages, grouped so the menu stays light: opened with one click (remembered). */
const MORE_PAGES: { page: Page; label: string; icon: typeof BarChart3 }[] = [
  { page: 'orders', label: 'Ordens de publicidade', icon: FileSignature },
  { page: 'client-file', label: 'Ficha de cliente', icon: Contact },
  { page: 'billing', label: 'Faturação', icon: Receipt },
  { page: 'negotiations', label: 'Negociações TV & Rádio', icon: Handshake },
];
function MoreNav() {
  const page = useStore((s) => s.page);
  const go = useStore((s) => s.go);
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('planwise-more-open') === '1'; } catch { return false; } });
  const toggle = () => { const v = !open; setOpen(v); try { localStorage.setItem('planwise-more-open', v ? '1' : '0'); } catch { /* per visit */ } };
  // closed: still show the page the user is on, so it is clear where they are
  const shown = open ? MORE_PAGES : MORE_PAGES.filter((x) => x.page === page);
  return (
    <>
      <button className="nav-item nav-more" onClick={toggle} aria-expanded={open}>
        <ChevronRight size={15} style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} />{open ? 'Menos' : 'Mais'}
        {!open && <span className="count">{MORE_PAGES.length}</span>}
      </button>
      {shown.map(({ page: pg, label, icon: I }) => (
        <button key={pg} className={'nav-item nav-sub' + (page === pg ? ' active' : '')} onClick={() => { if (pg === 'materials') useStore.setState({ pmOpen: '' }); go(pg); }}><I size={15} />{label}</button>
      ))}
    </>
  );
}

function SpaceSwitcher() {
  const space = useStore((s) => s.space);
  const setSpace = useStore((s) => s.setSpace);
  const me = useStore((s) => s.users.find((u) => u.id === s.currentUserId));
  // inside the Clientes tool: the client view and the team spaces
  const spaces = spacesFor(me).filter((s) => CLIENT_SPACES.includes(s.id));
  if (spaces.length < 2) return null;
  return (
    <div className="space-switch" role="tablist" aria-label="Espaço de trabalho">
      {spaces.map((s) => { const I = SPACE_ICON[s.id]; return <button key={s.id} role="tab" aria-selected={space === s.id} className={space === s.id ? 'on' : ''} onClick={() => setSpace(s.id)} title={s.label}><I size={13} /><span>{s.label}</span></button>; })}
    </div>
  );
}

function TeamNav() {
  const space = useStore((s) => s.space);
  const setSpace = useStore((s) => s.setSpace);
  const label = { clients: '', media: 'Media · visão da agência', adops: 'Programmatic & AdOps', value: 'Value', finance: 'Finance', miner: 'Miner', it: 'IT · estrutura e acessos', csbuilder: 'CSBuilder' }[space];
  if (space === 'csbuilder') return <CSBuilderNav />;
  return (
    <div className="team-nav">
      <div className="nav-label">{label}</div>
      <button className="nav-item active" onClick={() => setSpace(space)}><BarChart3 size={15} />{space === 'it' ? 'Estrutura, regras e equipa' : 'Visão geral'}</button>
    </div>
  );
}

/** CSBuilder: material requests of every client, and the technical specifications library. */
function CSBuilderNav() {
  const page = useStore((s) => s.page);
  const go = useStore((s) => s.go);
  return (
    <div className="team-nav">
      <div className="nav-label">CSBuilder</div>
      <button className={'nav-item' + (page === 'materials' ? ' active' : '')} onClick={() => { useStore.setState({ pmOpen: '' }); go('materials'); }}><PackageOpen size={15} />Pedidos de materiais</button>
      <button className={'nav-item' + (page === 'specs' ? ' active' : '')} onClick={() => go('specs')}><Ruler size={15} />Especificações técnicas</button>
    </div>
  );
}

function NoAccess() {
  return <div className="empty" style={{ paddingTop: 80 }}><h3>Sem acesso a este espaço</h3>Este espaço é da equipa responsável. Peça acesso à equipa de IT.</div>;
}

export default function App() {
  const page = useStore((s) => s.page);
  const go = useStore((s) => s.go);
  const space = useStore((s) => s.space);
  const meUser = useStore((s) => s.users.find((u) => u.id === s.currentUserId));
  const allowed = (sp: Space) => spacesFor(meUser).some((x) => x.id === sp);
  const activeCampaignId = useStore((s) => s.activeCampaignId);
  const activeClientId = useStore((s) => s.activeClientId);
  const clients = useStore((s) => s.clients);
  const setActiveClient = useStore((s) => s.setActiveClient);
  const { campaigns } = useClient();
  const [hydrated, setHydrated] = useState(() => useStore.persist.hasHydrated());
  const side = useSidebarWidth();
  // the sidebar can be hidden to give the plan the whole screen (remembered on this browser)
  const [sideHidden, setSideHidden] = useState(() => { try { return localStorage.getItem('planwise-side-hidden') === '1'; } catch { return false; } });
  const toggleSide = (v: boolean) => { setSideHidden(v); try { localStorage.setItem('planwise-side-hidden', v ? '1' : '0'); } catch { /* private mode */ } };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === '[' && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) setSideHidden((v) => { try { localStorage.setItem('planwise-side-hidden', v ? '0' : '1'); } catch { /* ignore */ } return !v; });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const unsub = useStore.persist.onFinishHydration(() => setHydrated(true));
    const t = setTimeout(() => setHydrated(true), 4000); // never block the UI on storage
    try { const th = localStorage.getItem('planwise-theme'); if (th) document.documentElement.dataset.theme = th; } catch { /* ignore */ }
    const fromHash = () => { const p = hashToPage(location.hash.slice(1)); if (p) useStore.setState((st) => ({ page: p, space: spaceForPage(p, st.space) })); };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => { unsub(); clearTimeout(t); window.removeEventListener('hashchange', fromHash); };
  }, []);

  if (!hydrated) return <div className="empty" style={{ paddingTop: 120 }}><h3>A carregar o portefólio…</h3></div>;
  if (page === 'home') return <><Home /><Toast /><CommandPalette /></>;
  const tool = toolOf(space);

  return (
    <div className={'app' + (sideHidden ? ' side-hidden' : '')} style={{ ['--side-w' as string]: sideHidden ? '0px' : `${side.w}px` }}>
      {sideHidden && <button className="side-show" onClick={() => toggleSide(false)} aria-label="Mostrar menu lateral" title="Mostrar menu ( [ )"><PanelLeftOpen size={16} /></button>}
      <nav className="side" aria-label="Navegação principal" hidden={sideHidden}>
        <div className="side-resize" role="separator" aria-orientation="vertical" aria-label="Redimensionar menu lateral" aria-valuenow={side.w} aria-valuemin={SIDE_MIN} aria-valuemax={SIDE_MAX} tabIndex={0}
          onPointerDown={side.onPointerDown} onKeyDown={side.onKeyDown} onDoubleClick={side.reset} title="Arraste para ajustar a largura · duplo clique repõe" />
        <div className="side-brand">
          <button className="brand-home" onClick={() => go('home')} title="Voltar ao menu inicial" aria-label={`Menu inicial (está em ${TOOL_LABEL[tool]})`}>
            <div className="brand-mark"><LayoutGrid size={14} /></div>
            <div className="brand-name">Planwise<span className="brand-tool">{TOOL_LABEL[tool]}</span></div>
          </button>
          <button className="side-hide" onClick={() => toggleSide(true)} aria-label="Esconder menu lateral" title="Esconder menu ( [ )"><PanelLeftClose size={15} /></button>
        </div>
        <button className="side-find" onClick={() => window.dispatchEvent(new Event('planwise:search'))} aria-label="Pesquisar em toda a agência (Ctrl+K)"><Search size={13} /><span>Pesquisar na agência…</span><kbd>Ctrl K</kbd></button>
        <div className="side-body">
        {tool === 'clients' && <SpaceSwitcher />}
        {space === 'clients' ? <>
        <ClientSwitcher />
        <button className={'nav-item' + (page === 'client-dashboard' ? ' active' : '')} onClick={() => go('client-dashboard')}><BarChart3 size={15} />Dashboard do cliente</button>
        <button className={'nav-item' + (page === 'client-campaigns' ? ' active' : '')} onClick={() => go('client-campaigns')}><FolderKanban size={15} />Todas as campanhas<span className="count">{campaigns.length}</span></button>
        <button className={'nav-item' + (page === 'tasks' ? ' active' : '')} onClick={() => go('tasks')}><KanbanSquare size={15} />Gestão de campanhas</button>
        <MoreNav />
        <CampaignList />
        </> : <TeamNav />}
        </div>
        <div className="side-foot">
          <FolderControl compact />
          <UserSwitcher />
          <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
            <button className={'nav-item' + (page === 'settings' ? ' active' : '')} style={{ border: 0 }} onClick={() => go('settings')}><Cog size={14} />Settings</button>
            <button className="icon-foot" onClick={toggleTheme} aria-label="Alternar tema claro/escuro" title="Tema claro/escuro"><Moon size={13} /></button>
          </div>
        </div>
      </nav>
      <div className="main">
        <nav className="mobile-nav" aria-label="Navegação">
          <button onClick={() => go('home')}>Menu inicial</button>
          <select className="mobile-client" aria-label="Utilizador (telemóvel)" value={meUser?.id ?? ''} onChange={(e) => useStore.getState().setCurrentUser(e.target.value)}>{useStore.getState().users.map((u) => <option key={u.id} value={u.id}>{u.initials} · {u.name}</option>)}</select>
          {tool === 'clients' && spacesFor(meUser).filter((x) => CLIENT_SPACES.includes(x.id)).length > 1 && <select className="mobile-client" aria-label="Espaço de trabalho" value={space} onChange={(e) => useStore.getState().setSpace(e.target.value as Space)}>{spacesFor(meUser).filter((x) => CLIENT_SPACES.includes(x.id)).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>}
          {tool === 'clients' && space === 'clients' && <>
          <select className="mobile-client" aria-label="Cliente" value={activeClientId} onChange={(e) => setActiveClient(e.target.value)}>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}
          </select>
          <button className={page === 'client-dashboard' ? 'active' : ''} onClick={() => go('client-dashboard')}>Dashboard</button>
          <button className={page === 'client-campaigns' ? 'active' : ''} onClick={() => go('client-campaigns')}>Campanhas</button>
          <button className={page === 'tasks' ? 'active' : ''} onClick={() => go('tasks')}>Tarefas</button>
          <button className={page === 'orders' ? 'active' : ''} onClick={() => go('orders')}>OPs</button>
          <button className={page === 'client-file' ? 'active' : ''} onClick={() => go('client-file')}>Ficha</button>
          <button className={page === 'billing' ? 'active' : ''} onClick={() => go('billing')}>Faturação</button>
          <button className={page === 'negotiations' ? 'active' : ''} onClick={() => go('negotiations')}>Negociações</button>
          {activeCampaignId && <button className={page === 'campaign' ? 'active' : ''} onClick={() => go('campaign')}>Campanha aberta</button>}
          </>}
          {tool === 'csbuilder' && <><button className={page === 'materials' ? 'active' : ''} onClick={() => { useStore.setState({ pmOpen: '' }); go('materials'); }}>Pedidos</button><button className={page === 'specs' ? 'active' : ''} onClick={() => go('specs')}>Especificações</button></>}
          <button className={page === 'settings' ? 'active' : ''} onClick={() => go('settings')}>Settings</button>
        </nav>
        <main className="content">
          {page === 'client-dashboard' && <ClientDashboard />}
          {page === 'client-campaigns' && <ClientCampaigns />}
          {page === 'campaign' && <CampaignWorkspace key={activeCampaignId} />}
          {page === 'negotiations' && <Negotiations />}
          {page === 'tasks' && <Tasks />}
          {page === 'materials' && (allowed('csbuilder') ? <Materials /> : <NoAccess />)}
          {page === 'specs' && (allowed('csbuilder') ? <SpecsPage /> : <NoAccess />)}
          {page === 'orders' && <OrdersPage />}
          {page === 'team-media' && (allowed('media') ? <MediaSpace /> : <NoAccess />)}
          {page === 'team-adops' && (allowed('adops') ? <AdOpsSpace /> : <NoAccess />)}
          {page === 'team-value' && (allowed('value') ? <ValueSpace /> : <NoAccess />)}
          {page === 'team-finance' && (allowed('finance') ? <FinanceSpace /> : <NoAccess />)}
          {page === 'team-it' && (allowed('it') ? <Settings /> : <NoAccess />)}
          {page === 'miner' && (allowed('miner') ? <Miner /> : <NoAccess />)}
          {page === 'client-file' && <ClientFile />}
          {page === 'billing' && <Billing />}
          {page === 'settings' && <Settings />}
        </main>
      </div>
      <Toast />
      <CommandPalette />
    </div>
  );
}

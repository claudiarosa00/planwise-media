import { ArrowRight, Gem, Landmark, Lock, PackageOpen, Pickaxe, Search, Users } from 'lucide-react';
import { useStore } from '../store/store';
import { TOOLS, toolsFor, type Tool } from '../domain/teams';
import { negotiationUsage } from '../domain/negotiations';
import { UserSwitcher } from '../ui/UserSwitcher';

const pl = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const ICON: Record<Tool, typeof Users> = { clients: Users, value: Gem, finance: Landmark, miner: Pickaxe, csbuilder: PackageOpen };
const TONE: Record<Tool, string> = { clients: 'var(--accent)', value: 'var(--good)', finance: 'var(--warn)', miner: 'var(--s2, #7a5af8)', csbuilder: 'var(--s3, #e8590c)' };

/** Home menu: the tools of Planwise. Each tile opens a tool; inside it, the logo brings you back here. */
export default function Home() {
  const me = useStore((s) => s.users.find((u) => u.id === s.currentUserId));
  const clients = useStore((s) => s.clients);
  const campaigns = useStore((s) => s.campaigns);
  const lines = useStore((s) => s.lines);
  const negotiations = useStore((s) => s.negotiations);
  const pms = useStore((s) => s.pms);
  const setSpace = useStore((s) => s.setSpace);
  const mine = toolsFor(me).map((t) => t.id);
  const year = new Date().getFullYear();
  const live = campaigns.filter((c) => c.status === 'Em curso' || c.status === 'Aprovada').length;
  const below = negotiations.filter((n) => n.year === year && n.commitment > 0 && negotiationUsage(n, campaigns, lines).consumption < 0.9).length;
  const openPms = pms.filter((p) => p.status !== 'Fechado').length;
  const pos = useStore((s) => s.pos);
  const poWaiting = pos.filter((p) => p.status === 'Pedida ao cliente').length;
  const stat: Record<Tool, string> = {
    clients: `${pl(clients.length, 'cliente', 'clientes')} · ${pl(live, 'campanha aprovada ou em curso', 'campanhas aprovadas ou em curso')}`,
    value: `${pl(negotiations.filter((n) => n.year === year).length, 'acordo', 'acordos')} em ${year} · ${below} abaixo do compromisso`,
    finance: `${pl(pos.length, 'pedido de compra', 'pedidos de compra')} · ${poWaiting} por receber do cliente`,
    miner: `${pl(lines.length, 'inserção', 'inserções')} · ${pl(campaigns.length, 'campanha', 'campanhas')}`,
    csbuilder: `${pl(pms.length, 'pedido', 'pedidos')} · ${openPms} em aberto`,
  };
  const hour = new Date().getHours();
  return (
    <div className="home">
      <header className="home-top">
        <div className="row" style={{ gap: 10 }}><div className="brand-mark">P</div><b className="home-brand">Planwise</b></div>
        <button className="home-find" onClick={() => window.dispatchEvent(new Event('planwise:search'))}><Search size={14} /><span>Pesquisar na agência…</span><kbd>Ctrl K</kbd></button>
        <div className="home-user"><UserSwitcher /></div>
      </header>
      <main className="home-main">
        <h1>{hour < 13 ? 'Bom dia' : hour < 20 ? 'Boa tarde' : 'Boa noite'}{me ? `, ${me.name.split(' ')[0]}` : ''}</h1>
        <p className="muted">Escolha a ferramenta com que quer trabalhar.</p>
        <div className="home-grid">
          {TOOLS.map((t) => {
            const I = ICON[t.id];
            const ok = mine.includes(t.id);
            return (
              <button key={t.id} className={'tool-tile' + (ok ? '' : ' locked')} disabled={!ok} onClick={() => setSpace(t.space)} aria-label={`Abrir ${t.label}`} style={{ ['--tone' as string]: TONE[t.id] }}>
                <span className="tool-ico"><I size={22} /></span>
                <span className="tool-name">{t.label}</span>
                <span className="tool-desc">{t.desc}</span>
                <span className="tool-stat">{ok ? stat[t.id] : <><Lock size={12} /> Sem acesso: peça à equipa de IT</>}</span>
                {ok && <span className="tool-go"><ArrowRight size={16} /></span>}
              </button>
            );
          })}
        </div>
      </main>
    </div>
  );
}

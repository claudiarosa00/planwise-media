import { ArrowRight, FolderKanban, Gem, KanbanSquare, Landmark, Lock, PackageOpen, Pickaxe, Search, Users } from 'lucide-react';
import { useStore } from '../store/store';
import { TOOLS, toolsFor, type Tool } from '../domain/teams';
import { UserSwitcher } from '../ui/UserSwitcher';
import { LangSwitch } from '../ui/LangSwitch';

const ICON: Record<Tool, typeof Users> = { clients: Users, campaigns: FolderKanban, workflow: KanbanSquare, value: Gem, finance: Landmark, miner: Pickaxe, csbuilder: PackageOpen };
const TONE: Record<Tool, string> = { clients: 'var(--accent)', campaigns: '#3b82c4', workflow: '#0e9f9a', value: 'var(--good)', finance: 'var(--warn)', miner: 'var(--s2, #7a5af8)', csbuilder: 'var(--s3, #e8590c)' };

/** Home menu: the tools of Planwise. Each tile opens a tool; inside it, the logo brings you back here. */
export default function Home() {
  const me = useStore((s) => s.users.find((u) => u.id === s.currentUserId));
  const setSpace = useStore((s) => s.setSpace);
  const mine = toolsFor(me).map((t) => t.id);
  const hour = new Date().getHours();
  return (
    <div className="home">
      <header className="home-top">
        <div className="row" style={{ gap: 10 }}><div className="brand-mark">P</div><b className="home-brand">Planwise</b></div>
        <button className="home-find" onClick={() => window.dispatchEvent(new Event('planwise:search'))}><Search size={14} /><span>Pesquisar na agência…</span><kbd>Ctrl K</kbd></button>
        <div className="home-user row" style={{ gap: 8 }}><LangSwitch /><UserSwitcher /></div>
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
                {!ok && <span className="tool-stat"><Lock size={12} /> Sem acesso: peça à equipa de IT</span>}
                {ok && <span className="tool-go"><ArrowRight size={16} /></span>}
              </button>
            );
          })}
        </div>
      </main>
    </div>
  );
}

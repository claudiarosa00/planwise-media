import { ClipboardCopy, Download, Settings2 } from 'lucide-react';
import { useStore } from '../store/store';
import { finalName, toTSV, type NamingTree } from '../engine/naming';
import { copyText, saveFile } from '../export/download';
import { ADAPTERS } from '../integrations/adapters';
import { NamingBrowser } from './NamingBrowser';
import type { Campaign, PlanLine } from '../domain/types';

export default function CampaignNamings({ campaign, lines, tree }: { campaign: Campaign; lines: PlanLine[]; tree: NamingTree }) {
  const settings = useStore((s) => s.settings);
  const notify = useStore((s) => s.notify);
  const go = useStore((s) => s.go);
  const errors = new Set(tree.issues.filter((i) => i.severity === 'error').map((i) => i.nodeId)).size;
  const warnings = new Set(tree.issues.filter((i) => i.severity === 'warning').map((i) => i.nodeId)).size;
  const d2020 = ADAPTERS.find((a) => a.id === 'digital2020')!;
  const rows = toTSV(tree).split('\n').length - 1;

  return (
    <div className="builder-grid">
      <div className="card" style={{ minWidth: 0 }}>
        <div className="card-h">
          <h2>Namings da campanha</h2>
          <span className="sub">Digital: {tree.byLevel.campaign.length} campaigns · {tree.byLevel.adgroup.length} ad groups · {tree.byLevel.ad.length} ads · Offline: {tree.byLevel.offline.length} inserções · {tree.byLevel.offlinePiece.length} peças · gerados a partir dos dados gerais e das {lines.length} inserções</span>
        </div>
        <div className="card-b"><NamingBrowser tree={tree} /></div>
      </div>
      <aside className="stack builder-side" style={{ gap: 16 }}>
        <div className="card">
          <div className="card-h"><h2>Validação</h2></div>
          <div className="card-b stack">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 10 }}>
              <div><div className="small muted">Erros</div><div style={{ font: '800 19px var(--f-display)', color: errors ? 'var(--bad)' : 'var(--ink)' }}>{errors}</div></div>
              <div><div className="small muted">Alertas</div><div style={{ font: '800 19px var(--f-display)', color: warnings ? 'var(--warn)' : 'var(--ink)' }}>{warnings}</div></div>
              <div><div className="small muted">Namings</div><div style={{ font: '800 19px var(--f-display)' }}>{tree.nodes.length}</div></div>
            </div>
            {tree.issues.length > 0 && (
              <div className="stack" style={{ gap: 6, maxHeight: 260, overflow: 'auto' }}>
                {tree.issues.slice(0, 30).map((i, k) => (
                  <div key={k} className={'warn-row ' + i.severity} style={{ display: 'grid', gap: 2 }}>
                    <span className="mono" style={{ fontSize: 11, wordBreak: 'break-all' }}>{finalName(tree.nodes.find((n) => n.id === i.nodeId)!) || '(vazio)'}</span>
                    <span>{i.message}</span>
                  </div>
                ))}
              </div>
            )}
            <span className="small muted">Os namings não se editam à mão: são sempre gerados pelas regras (Settings › Regras de naming). Para corrigir um nome, altere os campos da campanha ou da inserção.</span>
          </div>
        </div>
        <div className="card">
          <div className="card-h"><h2>Exportar</h2></div>
          <div className="card-b stack" style={{ gap: 8 }}>
            <button className="btn" onClick={async () => notify((await copyText(toTSV(tree))) ? `${rows} linhas copiadas para colar no Excel` : 'Não foi possível copiar. Use a exportação.')}><ClipboardCopy size={14} />Copiar tabela de namings (digital e offline)</button>
            <button className="btn" onClick={async () => {
              const p = d2020.toPayload!({ campaign, lines, settings });
              const r = await saveFile(p.filename, p.content, p.mime);
              notify(r === 'saved' ? 'Estrutura exportada' : r === 'declined' ? 'Exportação cancelada' : 'Não foi possível exportar');
            }}><Download size={14} />Estrutura para Digital2020 (JSON)</button>
            <button className="btn ghost" onClick={() => go('settings')}><Settings2 size={14} />Editar regras de naming</button>
          </div>
        </div>
      </aside>
    </div>
  );
}

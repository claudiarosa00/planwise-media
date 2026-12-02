import { ExternalLink, Settings as Cog } from 'lucide-react';
import { useIsAdmin, useStore } from '../store/store';

/**
 * The agency's own CSBuilder, linked inside the CSBuilder tool. IT sets the address in
 * Settings › Integrações. If the site does not allow being shown inside another page, the button
 * opens it in a new window.
 */
export default function CSBuilderExternal() {
  const cfg = useStore((s) => s.settings.integrations);
  const go = useStore((s) => s.go);
  const admin = useIsAdmin();
  const url = cfg?.csbuilderUrl && /^https:\/\//i.test(cfg.csbuilderUrl) ? cfg.csbuilderUrl : undefined;
  const name = cfg?.csbuilderName || 'CSBuilder da agência';
  if (!url) {
    return (
      <>
      <div className="page-head"><div><h1>{name}</h1></div></div>
      <div className="empty" style={{ paddingTop: 40 }}>
        <h3>Ainda não está ligado</h3>
        <p>Para o abrir aqui dentro, a equipa de IT indica o endereço em Settings › Integrações.</p>
        {admin && <button className="btn primary" onClick={() => go('settings')}><Cog size={14} />Ir para Settings</button>}
      </div>
      </>
    );
  }
  return (
    <div className="stack" style={{ gap: 10, height: 'calc(100vh - 64px)' }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div><h1>{name}</h1><p className="mono small">{url}</p></div>
        <div className="actions"><a className="btn" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />Abrir numa janela nova</a></div>
      </div>
      <iframe className="ext-frame" title={name} src={url} referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads" />
    </div>
  );
}

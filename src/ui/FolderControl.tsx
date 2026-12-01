import { useEffect, useSyncExternalStore } from 'react';
import { FolderOpen, FolderSync, X } from 'lucide-react';
import { chooseFolder, folderState, forgetFolder, initFolder, onFolderChange, reconnectFolder, setSubfolders } from '../export/folder';
import { useStore } from '../store/store';

let started = false;
export function useFolder() {
  useEffect(() => { if (!started) { started = true; void initFolder(); } }, []);
  return useSyncExternalStore(onFolderChange, folderState);
}

/**
 * Where exports are saved: a folder on the computer chosen by the user (remembered between
 * visits), organised in Cliente / Campanha / Tipo sub-folders, or the browser's downloads.
 */
export function FolderControl({ compact = false }: { compact?: boolean }) {
  const f = useFolder();
  const notify = useStore((s) => s.notify);
  if (!f.supported) {
    return compact ? null : <p className="small muted" style={{ margin: 0 }}>Os ficheiros vão para a pasta de transferências. Para escolher uma pasta do computador, abra a plataforma no Chrome ou no Edge.</p>;
  }
  const pick = async () => { if (await chooseFolder()) notify('Pasta de exportação definida'); };
  if (compact) {
    return (
      <button className="folder-pill" onClick={f.name && !f.ready ? () => void reconnectFolder() : pick} title={f.name ? (f.ready ? `As exportações são guardadas em ${f.name}. Clique para mudar.` : 'Clique para voltar a dar acesso à pasta') : 'Escolher a pasta onde ficam as exportações'}>
        {f.name && !f.ready ? <FolderSync size={13} /> : <FolderOpen size={13} />}
        <span>{f.name ? (f.ready ? f.name : `${f.name} · reativar`) : 'Escolher pasta de exportação'}</span>
      </button>
    );
  }
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span className="small"><b>Guardar em:</b> {f.name ? <>{f.name}{!f.ready && <span className="muted"> (sem acesso nesta sessão)</span>}</> : <span className="muted">transferências do browser</span>}</span>
        <button className="btn sm" onClick={pick}><FolderOpen size={13} />{f.name ? 'Mudar pasta' : 'Escolher pasta'}</button>
        {f.name && !f.ready && <button className="btn sm primary" onClick={() => void reconnectFolder()}><FolderSync size={13} />Reativar acesso</button>}
        {f.name && <button className="btn sm ghost" onClick={() => void forgetFolder()}><X size={13} />Usar transferências</button>}
      </div>
      {f.name && (
        <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={f.subfolders} onChange={(e) => setSubfolders(e.target.checked)} />Organizar em subpastas: Cliente › Campanha › Planos, OPs, Reporting, Materiais</label>
      )}
    </div>
  );
}

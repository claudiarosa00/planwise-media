import { writeToFolder } from './folder';

/**
 * Save a generated file. Inside a claude.ai artifact the page cannot start downloads
 * itself, so it goes through the host's `downloads` capability; in a normal browser it
 * falls back to a blob link.
 */
type DownloadsNS = { save: (a: { filename: string; data: Blob | Uint8Array | string }) => Promise<unknown> };
type ClaudeHost = { use?: (name: string) => Promise<unknown> };

let downloadsPromise: Promise<DownloadsNS | null> | null = null;
function hostDownloads(): Promise<DownloadsNS | null> {
  const c = (window as unknown as { claude?: ClaudeHost }).claude;
  if (!c?.use) return Promise.resolve(null);
  downloadsPromise ??= c.use('downloads').then((d) => (d as DownloadsNS) ?? null).catch(() => null);
  return downloadsPromise;
}
// warm up so the click handler doesn't wait
setTimeout(() => { void hostDownloads(); }, 0);

let notifier: ((text: string) => void) | null = null;
/** The app registers how to tell the user where a file was written. */
export function onSaved(fn: (text: string) => void) { notifier = fn; }

/**
 * @param where sub-folders inside the export folder, e.g. [cliente, campanha, 'OPs'].
 */
export async function saveFile(filename: string, data: Uint8Array | string, mime: string, where: string[] = []): Promise<'saved' | 'declined' | 'failed'> {
  const written = await writeToFolder(filename, new Blob([data], { type: mime }), where);
  if (written) {
    // after the caller's own message, so the user sees the real location
    setTimeout(() => notifier?.(`Guardado em ${written}`), 40);
    return 'saved';
  }
  const host = await hostDownloads();
  if (host) {
    try {
      await host.save({ filename, data: typeof data === 'string' ? new Blob([data], { type: mime }) : new Blob([data], { type: mime }) });
      return 'saved';
    } catch (e) {
      return (e as { code?: string })?.code === 'declined' ? 'declined' : 'failed';
    }
  }
  try {
    const blob = new Blob([data], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return 'saved';
  } catch {
    return 'failed';
  }
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}

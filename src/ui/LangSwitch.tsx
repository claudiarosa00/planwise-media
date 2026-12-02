import { Globe } from 'lucide-react';
import { LANGS, setLang, useLang, type Lang } from '../i18n';

/** Interface language: Português (PT) or English (US). Remembered on this browser. */
export function LangSwitch({ compact = false }: { compact?: boolean }) {
  const lang = useLang();
  return (
    <label className={'lang-switch' + (compact ? ' compact' : '')} title="Idioma / Language" data-no-translate>
      <Globe size={13} />
      <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Idioma / Language">
        {LANGS.map((l) => <option key={l.id} value={l.id}>{compact ? l.id.slice(0, 2).toUpperCase() : l.label}</option>)}
      </select>
    </label>
  );
}

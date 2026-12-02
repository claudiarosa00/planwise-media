// web fonts load after the first paint; system fonts are used meanwhile
{
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Manrope:wght@600;700;800&family=JetBrains+Mono:wght@400;500&display=swap';
  document.head.appendChild(l);
}
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import { useLang } from './i18n';
import { installTranslator } from './i18n/dom';

installTranslator();

/** Re-renders the whole app when the language changes, so numbers and dates follow it. */
function Root() {
  const lang = useLang();
  return <App key={lang} />;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);

import { useStore } from '../store/store';

/** Active user (simulates the login in the prototype). */
export function UserSwitcher() {
  const users = useStore((s) => s.users);
  const current = useStore((s) => s.currentUserId);
  const setCurrent = useStore((s) => s.setCurrentUser);
  const me = users.find((u) => u.id === current);
  return (
    <label className="user-switch" title="Utilizador ativo (no protótipo simula o login): só os administradores da equipa de IT alteram a estrutura">
      <span className="avatar me">{me?.initials}</span>
      <select value={current} onChange={(e) => setCurrent(e.target.value)} aria-label="Utilizador ativo">
        {users.map((u) => <option key={u.id} value={u.id}>{u.name}{u.role ? ` · ${u.role}` : ''}{u.access === 'admin' ? ' · admin' : ''}</option>)}
      </select>
    </label>
  );
}


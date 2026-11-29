import { useStore } from '../store/store';
import type { Campaign } from '../domain/types';

/** People who have edited this plan, from the author stamp on each insertion. */
export default function TeamAvatars({ campaign }: { campaign: Campaign }) {
  const users = useStore((s) => s.users);
  const me = useStore((s) => s.currentUserId);
  const lines = useStore((s) => s.lines);
  const byUser = new Map<string, Set<string>>();
  lines.filter((l) => l.campaignId === campaign.id && l.updatedBy).forEach((l) => byUser.set(l.updatedBy!, (byUser.get(l.updatedBy!) ?? new Set()).add(l.media)));
  if (!byUser.size) return null;
  return (
    <div className="team-avatars" aria-label="Quem editou este plano">
      {[...byUser.entries()].map(([id, media]) => {
        const u = users.find((x) => x.id === id);
        if (!u) return null;
        return <span key={id} className={'avatar' + (id === me ? ' me' : '')} title={`${u.name}${id === me ? ' (você)' : ''} editou: ${[...media].join(', ')}`}>{u.initials}</span>;
      })}
    </div>
  );
}

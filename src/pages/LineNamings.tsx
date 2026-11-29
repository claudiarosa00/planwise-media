import { useStore } from '../store/store';
import { NamingBrowser, useCampaignTree } from './NamingBrowser';

/** Namings produced by one insertion, regenerated live as its fields change. */
export default function LineNamings({ lineId }: { lineId: string }) {
  const campaignId = useStore((s) => s.lines.find((l) => l.id === lineId)?.campaignId);
  const campaign = useStore((s) => s.campaigns.find((c) => c.id === campaignId));
  const tree = useCampaignTree(campaign);
  if (!tree) return null;
  return <NamingBrowser tree={tree} lineId={lineId} maxHeight={320} />;
}

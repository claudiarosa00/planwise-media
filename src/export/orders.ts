import { useStore } from '../store/store';
import { campaignFolder, orderFileName, type OrderGrouping } from '../domain/orders';
import { saveFile } from './download';

const PDF = 'application/pdf';

/**
 * Issues the OPs for the chosen lines and saves one PDF per OP (in Cliente / Campanha / OPs when
 * an export folder is chosen). Returns how many files were saved.
 */
export async function exportOrders(campaignId: string, lineIds: string[], grouping: OrderGrouping = 'supplier'): Promise<{ saved: number; total: number }> {
  const st = useStore.getState();
  const campaign = st.campaigns.find((c) => c.id === campaignId);
  const client = st.clients.find((c) => c.id === campaign?.clientId);
  if (!campaign || !client || !lineIds.length) return { saved: 0, total: 0 };
  const orders = st.issueOrders(campaignId, lineIds, grouping);
  return saveOrders(orders.map((o) => o.id));
}

/** Saves (again) the files of existing OPs, e.g. a bulk export from the OP list. */
export async function saveOrders(orderIds: string[]): Promise<{ saved: number; total: number }> {
  const st = useStore.getState();
  let saved = 0;
  // the PDF library is only loaded when an OP is exported
  const { orderPdfBytes } = await import('./opPdf');
  for (const id of orderIds) {
    const o = st.orders.find((x) => x.id === id);
    if (!o) continue;
    const campaign = st.campaigns.find((c) => c.id === o.campaignId);
    const client = st.clients.find((c) => c.id === o.clientId);
    if (!campaign || !client) continue;
    const lines = o.lineIds.map((lid) => st.lines.find((l) => l.id === lid)).filter((l): l is NonNullable<typeof l> => !!l);
    const po = st.pos.find((p) => p.id === o.poId);
    const bytes = orderPdfBytes({ order: o, lines, client, campaign, agency: st.settings.agency, po, costCenter: ((cc) => (cc ? `${cc.code} · ${cc.name}` : undefined))(client.costCenters?.find((c) => c.id === po?.costCenterId)), issuer: st.users.find((u) => u.id === o.issuedBy)?.name });
    const r = await saveFile(orderFileName(o, campaign), bytes, PDF, campaignFolder(client, campaign, 'OPs'));
    if (r === 'saved') saved++;
  }
  return { saved, total: orderIds.length };
}

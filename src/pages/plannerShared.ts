import type { PlanLine, Taxonomy } from '../domain/types';

export type AudienceTypeOpt = PlanLine['audienceType'];
export const AUDIENCE_TYPES: AudienceTypeOpt[] = ['1st Party', '3rd Party', 'Contextual', 'Broad'];
export const platformOptions = (tx: Taxonomy) => [...new Set(Object.values(tx.platforms).flat())];

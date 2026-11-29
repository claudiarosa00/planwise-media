import type { BreakPlan, PlanLine } from './types';
import { recalc } from '../engine/calc';
import { breakTotals } from './audiences';

/** Write a break plan into a TV/Radio insertion: spots, GRP, reach and gross come from the plan; CPP and net are recalculated. */
export function withBreakPlan(l: PlanLine, plan: BreakPlan | undefined, discountPct: number): PlanLine {
  if (!plan) return recalc({ ...l, breakPlan: undefined });
  const t = breakTotals({ ...l, breakPlan: plan });
  return recalc({
    ...l, breakPlan: plan,
    values: { ...l.values, gross: Math.round(t.gross), discountPct, grp: Math.round(t.grp * 10) / 10, reachPct: Math.round(t.reach * 10) / 10, insertions: t.spots },
    manual: ['gross', 'discountPct', 'grp', 'reachPct', 'insertions', 'techCost', 'otherCost'],
  });
}


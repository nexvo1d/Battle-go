import { COMBAT } from '../config';

export type AtkPhase = 'none' | 'windup' | 'active' | 'recover';

export interface Fighter {
  x: number;
  y: number;
  face: 1 | -1;
  atkPhase: AtkPhase;
  atkT: number;
  /** this swing already connected (or was parried) */
  struck: boolean;
  /** > 0 while the parry window is open */
  blockT: number;
  invuln: number;
}

export type StrikeResult = 'none' | 'hit' | 'parried' | 'immune';

/** Is the defender inside the attacker's sword arc right now? */
export function inReach(a: Fighter, d: Fighter): boolean {
  const dx = d.x - a.x;
  if (Math.abs(d.y - a.y) > COMBAT.verticalTolerance) return false;
  if (Math.sign(dx) !== a.face && Math.abs(dx) > 2) return false;
  return Math.abs(dx) <= COMBAT.reach;
}

/**
 * Called every step while the attacker's swing is in its active frames.
 * A swing connects at most once. A defender facing the attacker with the parry window
 * open turns the hit into a parry.
 */
export function resolveStrike(a: Fighter, d: Fighter): StrikeResult {
  if (a.atkPhase !== 'active' || a.struck) return 'none';
  if (!inReach(a, d)) return 'none';
  a.struck = true;
  if (d.blockT > 0 && d.face === -a.face) return 'parried';
  if (d.invuln > 0) return 'immune';
  return 'hit';
}

/** Advance a swing through windup → active → recover. Returns the phase it entered this step, if any. */
export function advanceAttack(f: Fighter, dt: number, windup: number, active: number, recover: number): AtkPhase | null {
  if (f.atkPhase === 'none') return null;
  f.atkT += dt;
  if (f.atkPhase === 'windup' && f.atkT >= windup) { f.atkPhase = 'active'; f.atkT = 0; return 'active'; }
  if (f.atkPhase === 'active' && f.atkT >= active) { f.atkPhase = 'recover'; f.atkT = 0; return 'recover'; }
  if (f.atkPhase === 'recover' && f.atkT >= recover) { f.atkPhase = 'none'; f.atkT = 0; return 'none'; }
  return null;
}

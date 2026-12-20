export type Lang = 'ar' | 'en';
export type Text = { ar: string; en: string };

export type HintId =
  | 'move' | 'run' | 'jump' | 'jumpUp' | 'careful' | 'climbDown' | 'crouch'
  | 'checkpoint' | 'exit' | 'loose' | 'plate' | 'timed' | 'spikes' | 'slicer'
  | 'sword' | 'fight' | 'block' | 'key' | 'potion' | 'longJump' | 'boss';

/**
 * Special characters a level can define for itself (anything not in the built-in list).
 */
export type LegendObj =
  | { type: 'plate'; gates: string[]; /** seconds the gate stays open; leave out = stays open for good */ hold?: number }
  | { type: 'gate'; id: string; open?: boolean }
  | { type: 'hint'; id: HintId }
  | { type: 'spikes'; offset?: number }
  | { type: 'slicer'; offset?: number }
  | { type: 'guard'; kind: 'normal' | 'fast' | 'boss'; face?: 1 | -1 };

export type Theme = 'dungeon' | 'palace' | 'tower' | 'gate';

export interface LevelDef {
  name: Text;
  subtitle: Text;
  theme: Theme;
  /** One string per row of tiles. All rows are padded to the longest one. */
  map: string[];
  legend?: Record<string, LegendObj>;
}

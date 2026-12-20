/** What the player is asking for this step, from touch buttons or keys. */
export interface Input {
  left: boolean;
  right: boolean;
  /** jump / climb */
  jump: boolean;
  /** crouch / let go of a ledge / climb down */
  down: boolean;
  attack: boolean;
  /** block in a fight, careful walk otherwise */
  block: boolean;
}

export const noInput = (): Input => ({ left: false, right: false, jump: false, down: false, attack: false, block: false });

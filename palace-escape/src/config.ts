/**
 * Game tuning. Every number that shapes how the game *feels* lives here.
 * Units: pixels (1 tile = 16 px) and seconds.
 * Floors in the levels are 4 tiles (64 px) apart: 1 tile of stone + 3 tiles of air.
 */
export const TILE = 16;

/** The simulation always advances in fixed steps of this size, whatever the frame rate. */
export const SIM_STEP = 1 / 120;
/** If a frame takes longer than this (tab hiccup), the extra time is dropped. */
export const MAX_FRAME_TIME = 0.25;

export const PLAYER = {
  width: 10,
  height: 28,
  crouchHeight: 14,

  gravity: 1400,
  maxFallSpeed: 600,

  walkSpeed: 60,
  runSpeed: 138,
  carefulSpeed: 26,
  crawlSpeed: 28,
  combatSpeed: 46,
  /** Hold a direction this long while walking to break into a run. */
  runDelay: 0.28,
  groundAccel: 520,
  groundDecel: 900,
  /** Holding the opposite direction in the air can only slow you down, never steer. */
  airBrake: 160,

  /** Straight-up jump (no direction held). Reaches a ledge one floor up. */
  jumpUpVy: 362,
  /** Jump from standing/walking with a direction held: short hop (clears a 1-tile gap). */
  standJumpVx: 80,
  standJumpVy: 225,
  /** Jump while running: a long flat leap (clears 2 tiles, catches the ledge across a 3-tile gap).
   *  Kept low so it fits under the 3-tile corridor ceilings. */
  runJumpVx: 146,
  runJumpVy: 205,

  /** Grace time to still jump after walking off an edge. */
  coyoteTime: 0.1,
  /** A jump pressed this long before landing still happens on landing. */
  jumpBuffer: 0.14,

  /** Ledge catching: how far (px) the hands may be above / below the ledge top. */
  grabAbove: 12,
  grabBelow: 9,
  /** Max horizontal gap between the body and the wall face for a catch. */
  grabReach: 7,
  /** When jumping straight up, a ledge this far ahead pulls you in. */
  jumpUpAssist: 14,
  /** No catch while still rising faster than this. */
  grabMaxRise: 110,
  /** While hanging, the feet are this far below the ledge top. */
  hangDepth: 30,
  climbTime: 0.52,
  climbDownTime: 0.4,
  /** How close to an edge "down" has to be pressed to climb down onto it. */
  edgeClimbRange: 9,

  /** Fall damage, measured from the highest point of the fall to the landing. */
  safeFall: 104, // up to 1 floor, or hang-and-drop 2 floors: harmless
  lethalFall: 176, // 2 floors straight down hurts, 3 floors kills
  landStun: 0.18,
  hurtStun: 0.4,
  invulnTime: 0.85,

  startHp: 3,
  maxHpCap: 6,
};

export const COMBAT = {
  /** Centre-to-centre distance at which a sword strike connects. */
  reach: 27,
  minSeparation: 15,
  verticalTolerance: 14,
  playerWindup: 0.17,
  playerActive: 0.09,
  playerRecover: 0.3,
  parryWindow: 0.3,
  blockCooldown: 0.28,
  /** A parried attacker is staggered and open for a counter. */
  parryStagger: 0.55,
  knockback: 70,
  /** Guards notice the player this far in front (and much less behind). */
  sightFront: 150,
  sightBack: 36,
  engageRange: 110,
  disengageRange: 170,
};

export interface GuardKind {
  hp: number;
  speed: number;
  windup: number;
  active: number;
  recover: number;
  blockChance: number;
  /** Seconds between decisions when in range. */
  think: number;
  combo: number;
}

export const GUARDS: Record<'normal' | 'fast' | 'boss', GuardKind> = {
  normal: { hp: 3, speed: 34, windup: 0.5, active: 0.1, recover: 0.5, blockChance: 0.22, think: 0.55, combo: 1 },
  fast: { hp: 3, speed: 56, windup: 0.32, active: 0.09, recover: 0.38, blockChance: 0.42, think: 0.38, combo: 1 },
  boss: { hp: 7, speed: 46, windup: 0.36, active: 0.1, recover: 0.42, blockChance: 0.55, think: 0.34, combo: 2 },
};

export const TRAPS = {
  looseShake: 0.55,
  debrisGravity: 1200,
  spikeDown: 1.5,
  spikeWarn: 0.55,
  spikeUp: 0.9,
  slicerOpen: 1.5,
  slicerWarn: 0.35,
  slicerShut: 0.22,
  gateOpenSpeed: 2.2, // fraction per second
  gateCloseSpeed: 0.55,
  doorOpenSpeed: 1.4,
};

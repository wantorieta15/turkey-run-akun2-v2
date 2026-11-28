// Tunables for Turkey Run — Midnight Corn Maze v2 (top-down moonlit escape).
// One file, one job: every number the world, the enemies and the renderer
// share lives here, so a level can be retuned without touching the logic.
//
// v2 direction — "moonlit, not pitch black": the first version's night was
// so heavy the maze went nearly black on a shrunk contact sheet. The
// player's moonlight pool is wider, the night veil is thinner, the dirt
// paths are warm and bright, and the corn walls are saturated green, so
// the frame reads as a night game at a glance instead of a black square.
// New in v2: a SHIFT dash, corn combos up to x4, a golden feather shield
// and a pumpkin that gives a life back.

export const TILE = 48;
export const MAZE_COLS = 19;
export const MAZE_ROWS = 13;
export const HUD_H = 72;
export const VIEW_W = MAZE_COLS * TILE; // 912
export const VIEW_H = HUD_H + MAZE_ROWS * TILE; // 696

export const PLAYER_SPEED = 168; // px per second
export const PLAYER_RADIUS = 15;
export const START_LIVES = 3;

// Dash: a short burst on SHIFT. Fast enough to slip a knife patrol or
// break the dog's line, short enough that it never crosses a whole room.
export const DASH_SPEED = 330; // px per second while dashing
export const DASH_SECONDS = 0.18;
export const DASH_COOLDOWN_SECONDS = 2.5;

// Moonlight: how far the player's pool of light reaches, and how heavy
// the night veil is (0.30 lets the maze stay readable when shrunk).
export const PLAYER_LIGHT_RADIUS = 300;
export const NIGHT_ALPHA = 0.30;
export const VIGNETTE_ALPHA = 0.16;

// Corn combos: eat another cob within the window and the multiplier
// climbs; wait too long and it falls back to x1.
export const CORN_SCORE = 50;
export const COMBO_WINDOW_SECONDS = 4;
export const COMBO_MAX = 4;

// Golden feather: a shield that eats one hit instead of a life.
export const SHIELD_SECONDS = 8;
export const FEATHER_SCORE = 100;
export const PUMPKIN_SCORE = 150;

export const LEVELS = [
  {
    name: '1 · THE FARMYARD',
    theme: 'farm',
    farmerSpeed: 96,
    dogSpeed: 118,
    knives: 1,
    ovens: 1,
    corn: 16,
    tallCorn: 10,
    torches: 6,
    feathers: 1,
    pumpkins: 0,
    timeBonus: 300,
  },
  {
    name: '2 · THE CORN MAZE',
    theme: 'maze',
    farmerSpeed: 118,
    dogSpeed: 148,
    knives: 2,
    ovens: 2,
    corn: 18,
    tallCorn: 14,
    torches: 7,
    feathers: 1,
    pumpkins: 1,
    timeBonus: 400,
  },
  {
    name: '3 · THE KITCHEN',
    theme: 'kitchen',
    farmerSpeed: 134,
    dogSpeed: 158,
    knives: 3,
    ovens: 2,
    corn: 20,
    tallCorn: 6,
    torches: 7,
    feathers: 1,
    pumpkins: 1,
    timeBonus: 500,
  },
];

export const LEVEL_CLEAR_SCORE = 500;
export const TILE_SCORE = 1; // one point per tile of ground covered

export const INVULN_SECONDS = 2.0;
export const FARMER_REPATH_SECONDS = 0.45;
export const DOG_SNIFF_EVERY_SECONDS = 3.2;
export const DOG_SNIFF_SECONDS = 0.8;
export const SPOT_RADIUS_TILES = 4; // farmer "spots" the turkey inside this range
export const HIDE_STALE_SECONDS = 1.6; // how stale the farmer's memory gets in tall corn
export const DOG_CENTERING_SPEED = 46; // px/s pull toward corridor centre
export const DOG_FARMER_GAP = 30; // px: dog never crowds the farmer
export const PLAY_RETRY_ATTEMPTS = 12; // the play shot must show 3/3 hearts

export const SHOT_SEEDS = { start: 7, play: 21, escape: 33, end: 55 };

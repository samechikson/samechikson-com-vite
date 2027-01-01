export type Club = {
  name: string;
  short: string;
  /** Full-swing carry in yards. */
  carry: number;
  /** Launch angle in degrees. */
  launch: number;
  /** Backspin on a full swing, in rpm. */
  spin: number;
  /** How much a mistimed click hurts. */
  difficulty: number;
};

/** Sam's bag, with Sam's own carry distances. */
export const CLUBS: Club[] = [
  { name: "Driver", short: "DR", carry: 285, launch: 11.5, spin: 2600, difficulty: 1.25 },
  { name: "3 Wood", short: "3W", carry: 245, launch: 12, spin: 3500, difficulty: 1.15 },
  { name: "2 Hybrid", short: "2H", carry: 225, launch: 12.5, spin: 4000, difficulty: 1.1 },
  { name: "3 Hybrid", short: "3H", carry: 215, launch: 13.5, spin: 4400, difficulty: 1.05 },
  { name: "5 Iron", short: "5I", carry: 200, launch: 14.5, spin: 5400, difficulty: 1 },
  { name: "6 Iron", short: "6I", carry: 188, launch: 16, spin: 6200, difficulty: 0.95 },
  { name: "7 Iron", short: "7I", carry: 175, launch: 18, spin: 7000, difficulty: 0.9 },
  { name: "8 Iron", short: "8I", carry: 162, launch: 20.5, spin: 7900, difficulty: 0.85 },
  { name: "9 Iron", short: "9I", carry: 149, launch: 23, spin: 8700, difficulty: 0.8 },
  { name: "Pitching Wedge", short: "PW", carry: 132, launch: 26, spin: 9400, difficulty: 0.75 },
  { name: "50° Wedge", short: "50", carry: 118, launch: 28.5, spin: 9700, difficulty: 0.7 },
  { name: "54° Wedge", short: "54", carry: 105, launch: 31, spin: 10000, difficulty: 0.7 },
  { name: "58° Wedge", short: "58", carry: 88, launch: 35, spin: 10300, difficulty: 0.7 },
  { name: "Putter", short: "PT", carry: 0, launch: 0, spin: 0, difficulty: 0.5 },
];

export type ShotType = "normal" | "punch" | "pitch" | "chip" | "flop";

type ShotStyle = {
  name: string;
  suits: (club: Club) => boolean;
  /** What the shot makes of a full swing with the club. */
  play: (club: Club) => Club;
  /** Length of the swing, as a share of a full one. */
  size: number;
  /** Speed of the meter, as a share of a full swing's. */
  pace: number;
};

export const SHOTS: Record<ShotType, ShotStyle> = {
  normal: {
    name: "Normal",
    suits: () => true,
    play: (club) => club,
    size: 1,
    pace: 1,
  },
  /**
   * Lower and shorter than a full swing, with little spin, so it stays under
   * the branches and runs out. Most wedges have too much loft for one.
   */
  punch: {
    name: "Punch",
    suits: (club) => club.carry >= 125,
    play: (club) => ({
      ...club,
      carry: club.carry * 0.7,
      launch: 4 + club.launch * 0.12,
      spin: club.spin * 0.6,
      difficulty: club.difficulty * 0.7,
    }),
    size: 1,
    pace: 1,
  },
  /** About half a swing with a wedge: up in the air, then a short run. */
  pitch: {
    name: "Pitch",
    suits: (club) => club.carry > 0 && club.carry <= 132,
    play: (club) => ({
      ...club,
      carry: club.carry * 0.55,
      launch: club.launch + 4,
      spin: club.spin * 0.6,
      difficulty: club.difficulty * 0.85,
    }),
    size: 0.6,
    pace: 0.65,
  },
  /** Hands and shoulders only: a low hop onto the green, then it rolls. */
  chip: {
    name: "Chip",
    suits: (club) => club.carry > 0 && club.carry <= 162,
    play: (club) => ({
      ...club,
      carry: club.carry * 0.22,
      launch: club.launch * 0.65,
      spin: club.spin * 0.45,
      difficulty: club.difficulty * 0.6,
    }),
    size: 0.3,
    pace: 0.5,
  },
  /** A long swing under the ball with the face open: straight up, and it sits. */
  flop: {
    name: "Flop",
    suits: (club) => club.carry > 0 && club.carry < 110,
    play: (club) => ({
      ...club,
      carry: club.carry * 0.36,
      launch: club.launch + 24,
      spin: club.spin * 0.35,
      difficulty: club.difficulty * 2,
    }),
    size: 0.8,
    pace: 0.65,
  },
};

/** The ways a club can be played, a full swing first. */
export const shotsFor = (club: Club) =>
  (Object.keys(SHOTS) as ShotType[]).filter((type) => SHOTS[type].suits(club));

/** The wedges with enough loft and bounce to come out of sand well. */
export const isSandWedge = (club: Club) => club.carry > 0 && club.carry < 110;

export const isWood = (club: Club) => /Driver|Wood|Hybrid/.test(club.name);

const SWING_PATH = 2; // degrees Sam's swing travels from inside to out

/**
 * The draw that comes with that swing, as a tilt of the spin in radians. The
 * path leans the spin over, and the less loft there is to lift the ball, the
 * further it leans, so a driver draws far more than a wedge.
 */
export function naturalCurve(club: Club) {
  if (!club.launch) return 0;
  const loft = club.launch * 1.4; // what the face shows the ball at impact
  return -Math.atan(SWING_PATH / loft);
}

export const PUTTER = CLUBS.length - 1;

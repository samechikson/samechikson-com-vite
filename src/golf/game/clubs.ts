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

export const CLUBS: Club[] = [
  { name: "Driver", short: "DR", carry: 260, launch: 11.5, spin: 2600, difficulty: 1.25 },
  { name: "3 Wood", short: "3W", carry: 236, launch: 12, spin: 3500, difficulty: 1.15 },
  { name: "3 Iron", short: "3I", carry: 210, launch: 12.5, spin: 4300, difficulty: 1.1 },
  { name: "4 Iron", short: "4I", carry: 198, launch: 13.5, spin: 4800, difficulty: 1.05 },
  { name: "5 Iron", short: "5I", carry: 186, launch: 14.5, spin: 5400, difficulty: 1 },
  { name: "6 Iron", short: "6I", carry: 174, launch: 16, spin: 6200, difficulty: 0.95 },
  { name: "7 Iron", short: "7I", carry: 162, launch: 18, spin: 7000, difficulty: 0.9 },
  { name: "8 Iron", short: "8I", carry: 149, launch: 20.5, spin: 7900, difficulty: 0.85 },
  { name: "9 Iron", short: "9I", carry: 136, launch: 23, spin: 8700, difficulty: 0.8 },
  { name: "Pitching Wedge", short: "PW", carry: 122, launch: 26, spin: 9400, difficulty: 0.75 },
  { name: "Sand Wedge", short: "SW", carry: 96, launch: 31, spin: 10000, difficulty: 0.7 },
  { name: "Lob Wedge", short: "LW", carry: 72, launch: 38, spin: 10400, difficulty: 0.7 },
  { name: "Putter", short: "PT", carry: 0, launch: 0, spin: 0, difficulty: 0.5 },
];

/**
 * A punch: lower and shorter than a full swing, with little spin, so it stays
 * under the branches and runs out. Wedges have too much loft for one.
 */
export function punched(club: Club): Club {
  return {
    ...club,
    carry: club.carry * 0.7,
    launch: 4 + club.launch * 0.12,
    spin: club.spin * 0.6,
    difficulty: club.difficulty * 0.7,
  };
}

export const canPunch = (club: Club) => club.carry >= 100;

export const PUTTER = CLUBS.length - 1;

export type Club = {
  name: string;
  short: string;
  /** Full-swing carry in yards. */
  carry: number;
  /** Launch angle in degrees. */
  launch: number;
  lift: number;
  /** How much a mistimed click hurts. */
  difficulty: number;
};

export const CLUBS: Club[] = [
  { name: "Driver", short: "DR", carry: 260, launch: 11.5, lift: 0.17, difficulty: 1.25 },
  { name: "3 Wood", short: "3W", carry: 236, launch: 12, lift: 0.18, difficulty: 1.15 },
  { name: "3 Iron", short: "3I", carry: 210, launch: 12.5, lift: 0.19, difficulty: 1.1 },
  { name: "4 Iron", short: "4I", carry: 198, launch: 13.5, lift: 0.2, difficulty: 1.05 },
  { name: "5 Iron", short: "5I", carry: 186, launch: 14.5, lift: 0.21, difficulty: 1 },
  { name: "6 Iron", short: "6I", carry: 174, launch: 16, lift: 0.22, difficulty: 0.95 },
  { name: "7 Iron", short: "7I", carry: 162, launch: 18, lift: 0.23, difficulty: 0.9 },
  { name: "8 Iron", short: "8I", carry: 149, launch: 20.5, lift: 0.24, difficulty: 0.85 },
  { name: "9 Iron", short: "9I", carry: 136, launch: 23, lift: 0.25, difficulty: 0.8 },
  { name: "Pitching Wedge", short: "PW", carry: 122, launch: 26, lift: 0.26, difficulty: 0.75 },
  { name: "Sand Wedge", short: "SW", carry: 96, launch: 31, lift: 0.27, difficulty: 0.7 },
  { name: "Lob Wedge", short: "LW", carry: 72, launch: 38, lift: 0.27, difficulty: 0.7 },
  { name: "Putter", short: "PT", carry: 0, launch: 0, lift: 0, difficulty: 0.5 },
];

/**
 * A punch: lower and shorter than a full swing, with little spin, so it stays
 * under the branches and runs out. Wedges have too much loft for one.
 */
export function punched(club: Club): Club {
  return {
    ...club,
    carry: club.carry * 0.7,
    launch: 5 + club.launch * 0.12,
    lift: club.lift * 0.45,
    difficulty: club.difficulty * 0.7,
  };
}

export const canPunch = (club: Club) => club.carry >= 100;

export const PUTTER = CLUBS.length - 1;

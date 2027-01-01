// The courses to choose from. Each is a folder of layouts that's only downloaded
// when someone picks it, so adding one means a new folder and a line here.

import type { Layout } from "../layout";

export type Course = {
  id: string;
  name: string;
  place: string;
  /** Where the best round is kept in localStorage. */
  bestKey: string;
  load: () => Promise<{ LAYOUTS: Layout[] }>;
};

export const COURSES: Course[] = [
  {
    id: "chateau",
    name: "Le Château",
    place: "Golf 7 Fontaines, Belgium",
    bestKey: "golf-best-round-18", // from when this was the only course
    load: () => import("./chateau"),
  },
  {
    id: "foret",
    name: "La Forêt",
    place: "Golf 7 Fontaines, Belgium",
    bestKey: "golf-best-round-foret",
    load: () => import("./foret"),
  },
  {
    id: "bruyeres",
    name: "Les Bruyères",
    place: "Royal Golf Club du Hainaut, Belgium",
    bestKey: "golf-best-round-bruyeres",
    load: () => import("./bruyeres"),
  },
  {
    id: "quesnoy",
    name: "Le Quesnoy",
    place: "Royal Golf Club du Hainaut, Belgium",
    bestKey: "golf-best-round-quesnoy",
    load: () => import("./quesnoy"),
  },
  {
    id: "etangs",
    name: "Les Étangs",
    place: "Royal Golf Club du Hainaut, Belgium",
    bestKey: "golf-best-round-etangs",
    load: () => import("./etangs"),
  },
];

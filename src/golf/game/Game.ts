import { HOLE, heightAt, lineTarget, loadHole, surfaceAt } from "./course";
import { COURSES } from "./courses";
import type { Course } from "./courses";
import type { Surface } from "./course";
import type { Layout } from "./layout";
import { CLUBS, PUTTER, SHOTS, isSandWedge, naturalCurve, shotsFor } from "./clubs";
import type { Club, ShotType } from "./clubs";
import {
  STEP,
  flightPath,
  makeBall,
  speedForCarry,
  speedForPutt,
  stepBall,
  strike,
} from "./physics";
import type { Ball, Strike, Vec } from "./physics";
import { DragSwing, PUTT_TEMPO, SWING_TEMPO, fadeFrom } from "./drag";
import type { DragResult } from "./drag";
import { sounds } from "./sounds";

export type Phase =
  | "title"
  | "loading" // the next hole is being built
  | "aim"
  | "power" // meter climbing, waiting for click two
  | "accuracy" // meter falling, waiting for click three
  | "tap" // a putt too short to miss, played for you
  | "flight"
  | "result"
  | "holed" // in, with another hole to play
  | "done"; // the round is over

const MPH_TO_YPS = 0.4889;
const METER_SPEED = 92; // percent per second
const MAX_POWER = 110;
const OVERSWING = 0.3; // share of the power past full that reaches the ball
const CLEAN_CONTACT = 1.6; // percent either side of the line
// What a miss of 1 does to a shot. A driver clicked about 11% off is that bad.
const MISS_LOSS = 0.24; // share of the distance lost
const MOST_LOST = 0.5; // however bad the miss
const MISS_PUSH = 0.06; // radians it starts off line
const MISS_CURVE = 0.55; // extra tilt of the spin, in radians
const PUTT_SCALES = [15, 20, 40, 70, 120]; // feet
const PUTT_PAST = 0.35; // yards, so a putt hit the pin's distance gets there
const TAP_IN = 2 / 3; // yards, 2 feet: inside this the ball is tapped in
const TAP_SPEED = 1.2; // yards per second, slow enough to always drop
const TAP_POWER = 14; // how far back the putter goes
const TAP_TIME = 0.9; // seconds from settling over the ball to hitting it
const COURSE_KEY = "golf-course"; // the one picked last

const SWING_KEY = "golf-swing"; // how the player likes to swing

// Dragging the shot. The finger's direction does what the clicks' timing does.
const DRAG_PUSH = 0.4; // how much of the finger's angle the ball starts out on
const SLICE = 0.3; // extra tilt of the spin, past a full fade, for as much again
const SHORTEST_DRAG = 5; // percent, so a tap isn't a swing
const PUSH_STRAIGHT = 8; // degrees of push that take the natural draw away

const BEND = 0.4; // tilt of the spin for a full fade or draw, in radians
// A fade fights the inside-out swing. These are for a full one.
const FADE_CLEAN = 1.1; // clean contact shrinks to this
const FADE_QUICKER = 0.35; // extra speed on the way down to the line
const FADE_HURT = 0.5; // extra damage from a miss
const MORE_SPIN_CARRY = 0.04; // carry lost, as it climbs instead of going on
const ROUGH_SPIN = 0.45; // grass between the club and the ball

/** Backspin per yard a second of ball speed, worked out once for each club. */
const spinRates = new Map<string, number>();
function spinRate(club: Club) {
  const key = `${club.name} ${club.carry}`;
  let rate = spinRates.get(key);
  if (rate === undefined) {
    const launch = (club.launch * Math.PI) / 180;
    rate = club.spin / 60;
    for (let i = 0; i < 5; i++) {
      rate = club.spin / speedForCarry(club.carry, { launch, spinRate: rate, curve: 0 });
    }
    spinRates.set(key, rate);
  }
  return rate;
}

/** How far right of its starting line a flight comes down, in radians. */
function drift(path: Vec[]) {
  const end = path[path.length - 1];
  return Math.atan2(end.x, -end.z);
}

const LIE_POWER: Record<Surface, number> = {
  tee: 1,
  fairway: 1,
  fringe: 1,
  green: 1,
  rough: 0.88,
  out: 0.88,
  sand: 0.75,
  water: 1,
};

function recall(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked
  }
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage blocked, it just won't be remembered
  }
}

/** The course picked last time, or the first one. */
export const lastCourse = () =>
  COURSES.find(({ id }) => id === recall(COURSE_KEY)) ?? COURSES[0];

export function scoreName(strokes: number, par: number) {
  if (strokes === 1) return "Hole in one!";
  const names: Record<number, string> = {
    [-3]: "Albatross!",
    [-2]: "Eagle!",
    [-1]: "Birdie!",
    0: "Par",
    1: "Bogey",
    2: "Double bogey",
    3: "Triple bogey",
  };
  const diff = strokes - par;
  return names[diff] ?? `${diff} over par`;
}

/** A score against par, the way a leaderboard shows it. */
export function toPar(strokes: number, par: number) {
  const diff = strokes - par;
  return diff === 0 ? "E" : diff > 0 ? `+${diff}` : String(diff);
}

/**
 * The whole game as one plain object. The scene calls update() every frame and
 * reads fields directly. The HUD re-renders when `version` changes.
 */
export class Game {
  phase: Phase = "title";
  version = 0;

  ball!: Ball; // on the tee once a course is open
  cup = { x: 0, z: 0 };
  wind: Vec = { x: 0, y: 0, z: 0 };
  windMph = 0;

  course = COURSES[0];
  layouts: Layout[] = [];
  /** A course that's been picked and is still on its way. */
  opening: Course | null = null;
  openFailed = false;

  hole = 0; // index into layouts
  strokes = 0;
  /** Strokes taken on each hole, or null where one hasn't been played. */
  scores: (number | null)[] = [];
  best: number | null = null; // over a full round of this course
  club = 0;
  shotType: ShotType = "normal";
  /**
   * -1 is a full draw, 1 a full fade, on top of the swing's own slight draw.
   * The golfer is right-handed.
   */
  bend = 0;
  /** -1 is as little backspin as possible, 1 as much. */
  spin = 0;
  aim = 0; // radians, 0 is straight up the hole, positive is right
  turning = 0; // -1, 0 or 1 while an aim control is held
  puttScale = 20;

  meter = 0;
  power = 0;
  error: number | null = null;

  /** Click the meter three times, or drag the club back and through. */
  swingMode: "click" | "drag" = recall(SWING_KEY) === "drag" ? "drag" : "click";
  /** The drag in progress, kept until the next shot so it can be looked at. */
  drag: DragSwing | null = null;

  message = "";
  lastShot = "";
  phaseTime = 0;
  sinceHit = 0;
  private tapping = false;
  shotFrom = { x: 0, z: 0 };
  trail: Vec[] = [];

  private listeners = new Set<() => void>();
  private leftover = 0;
  private turnTime = 0;
  private lastReport = 0;
  private lastDry = { x: 0, z: 0 };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private changed() {
    this.version++;
    this.listeners.forEach((listener) => listener());
  }

  private setPhase(phase: Phase) {
    this.phase = phase;
    this.phaseTime = 0;
  }

  get lie() {
    return surfaceAt(this.ball.pos.x, this.ball.pos.z);
  }

  get putting() {
    return this.club === PUTTER;
  }

  get pinYards() {
    return Math.hypot(
      this.cup.x - this.ball.pos.x,
      this.cup.z - this.ball.pos.z
    );
  }

  /**
   * Percent per second. Putts and short shots run slower, paced so the marker
   * takes over a second to reach the pin however close it is.
   */
  get meterSpeed() {
    const speed = this.basicSpeed;
    if (this.phase !== "accuracy") return speed;
    // Short shots stay slow, so a fade hardly hurries them.
    return speed * (1 + FADE_QUICKER * this.fading * (speed / METER_SPEED));
  }

  private get basicSpeed() {
    const pin = (this.pinYards / this.reach) * 100;
    if (this.putting) return Math.min(60, Math.max(10, pin / 1.3));
    const top = METER_SPEED * SHOTS[this.shotType].pace;
    if (pin >= 100) return top;
    const seconds = 1.5 - 0.4 * (pin / 100);
    return Math.min(top, Math.max(14, pin / seconds));
  }

  /** How hard the shot fights the swing: 0 unless it's a fade, 1 for a full one. */
  private get fading() {
    return this.putting ? 0 : Math.max(0, this.bend);
  }

  /** Percent either side of the line that still counts as a clean hit. */
  get clean() {
    return CLEAN_CONTACT + (FADE_CLEAN - CLEAN_CONTACT) * this.fading;
  }

  /** The shape the ball will really take, on the same scale as `bend`. */
  get shape() {
    return this.bend + naturalCurve(CLUBS[this.club]) / BEND;
  }

  /**
   * Where on the meter the club meets the ball: just past the line, so there
   * is time to click late without the golfer having to wait.
   */
  get impactAt() {
    if (this.putting) return -7;
    return -Math.max(6, (14 * this.basicSpeed) / METER_SPEED);
  }

  /** Full-power distance in yards from the current lie. */
  get reach() {
    if (this.putting) return this.puttScale / 3;
    const spin = 1 - MORE_SPIN_CARRY * Math.max(0, this.spin);
    return this.swinging.carry * this.liePower(this.club) * spin;
  }

  /** The club in hand, as it behaves for the shot that's chosen. */
  private get swinging() {
    return SHOTS[this.shotType].play(CLUBS[this.club]);
  }

  /** How the chosen shot leaves the club when it's hit cleanly. */
  private strikeAt(fraction: number, bend = this.bend): Strike {
    const club = this.swinging;
    const lie = this.lie;
    let spin = 1 + this.spin * (this.spin > 0 ? 0.35 : 0.4);
    spin *= 1 + bend * 0.09; // a fade lands softer than a draw, which runs
    if (lie === "rough" || lie === "out") spin *= ROUGH_SPIN;
    spin *= 0.6 + 0.4 * Math.min(1, fraction / 0.7); // chips spin less
    return {
      launch: (club.launch * Math.PI) / 180,
      spinRate: spinRate(club) * spin,
      curve: BEND * bend + naturalCurve(CLUBS[this.club]),
    };
  }

  private preview: { key: string; path: Vec[] } = { key: "", path: [] };

  /**
   * The flight of a full, clean shot on a calm day, drawn on the map. It ends
   * on the aim line, so a shot that curves starts off to one side.
   */
  get flight() {
    const { club, shotType, bend, spin, lie, aim } = this;
    const key = [club, shotType, bend, spin, lie, this.reach].join();
    if (key !== this.preview.key) {
      const shot = this.strikeAt(1);
      this.preview = { key, path: flightPath(shot, speedForCarry(this.reach, shot)) };
    }
    const { path } = this.preview;
    const turn = aim - drift(path);
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    return path.map(({ x, z }) => ({
      x: this.shotFrom.x + x * cos - z * sin,
      z: this.shotFrom.z + x * sin + z * cos,
    }));
  }

  /** The shots the club in hand can play. */
  get shots() {
    return shotsFor(CLUBS[this.club]);
  }

  /** Percent of full power the lie allows. */
  get lieQuality() {
    return Math.round(this.liePower(this.club) * 100);
  }

  private liePower(club: number) {
    const lie = this.lie;
    return lie === "sand" && isSandWedge(CLUBS[club]) ? 0.9 : LIE_POWER[lie];
  }

  /** Strokes and par so far, over the holes that have been finished. */
  get total() {
    let strokes = 0;
    let par = 0;
    this.scores.forEach((score, i) => {
      if (score === null) return;
      strokes += score;
      par += this.layouts[i].par;
    });
    return { strokes, par };
  }

  /**
   * Downloads a course and puts its first hole behind the title. The game can't
   * be drawn until one is open. If the download fails, the old one stays.
   */
  async open(course: Course) {
    if (this.phase !== "title") return;
    this.opening = course;
    this.openFailed = false;
    this.changed();
    try {
      const { LAYOUTS } = await course.load();
      if (this.opening !== course) return; // another was picked meanwhile
      this.course = course;
      this.layouts = LAYOUTS;
      this.scores = LAYOUTS.map(() => null);
      this.best = Number(recall(course.bestKey)) || null;
      this.hole = 0;
      loadHole(LAYOUTS[0]);
      this.setUpHole();
      this.setPhase("title");
      remember(COURSE_KEY, course.id);
    } catch (error) {
      if (this.opening !== course) return;
      console.error(error);
      this.openFailed = true;
    }
    this.opening = null;
    this.changed();
  }

  /** Starts a round, on the first hole unless told otherwise. */
  newRound(hole = 0) {
    if (this.opening) return;
    this.scores = this.layouts.map(() => null);
    this.goToHole(hole);
  }

  nextHole() {
    if (this.phase === "holed") this.goToHole(this.hole + 1);
  }

  /** Building a hole takes a moment, so the screen gets to say so first. */
  private goToHole(hole: number) {
    if (hole === this.hole) {
      this.setUpHole();
      return;
    }
    this.hole = hole;
    this.setPhase("loading");
    this.changed();
    setTimeout(() => {
      loadHole(this.layouts[hole]);
      this.changed(); // the scene rebuilds itself here
      setTimeout(() => this.setUpHole(), 150);
    }, 80);
  }

  private setUpHole() {
    const { green, pins } = HOLE;
    const pin = pins[Math.floor(Math.random() * pins.length)];
    this.cup = { x: green.x + pin[0], z: -(green.d + pin[1]) };
    this.windMph = Math.round(2 + Math.random() * 10);
    const angle = Math.random() * Math.PI * 2;
    this.wind = {
      x: Math.sin(angle) * this.windMph * MPH_TO_YPS,
      y: 0,
      z: -Math.cos(angle) * this.windMph * MPH_TO_YPS,
    };
    this.ball = makeBall(0, 0);
    this.strokes = 0;
    this.lastShot = "";
    this.setUpShot();
  }

  private setUpShot() {
    const { x, z } = this.ball.pos;
    const pin = this.pinYards;
    const lie = this.lie;
    this.setPhase("aim");
    this.meter = 0;
    this.power = 0;
    this.error = null;
    this.message = "";
    this.trail = [];
    this.drag = null;
    this.shotFrom = { x, z };
    this.shotType = "normal";
    this.bend = 0;
    this.spin = 0;
    this.tapping = false;

    if (lie === "green" || (lie === "fringe" && pin < 14)) {
      this.club = PUTTER;
    } else {
      // The shortest club that gets there, or the longest one allowed.
      this.club = this.longestClub;
      for (let i = this.club; i < PUTTER; i++) {
        if (CLUBS[i].carry * this.liePower(i) >= pin) this.club = i;
      }
    }
    if (lie === "tee") {
      this.club = CLUBS.findIndex((club) => club.name === HOLE.teeClub);
    }
    this.pickPuttScale();
    this.aim = this.suggestedAim;
    if (this.putting && pin <= TAP_IN) {
      this.tapping = true;
      this.power = TAP_POWER;
      this.lastShot = "Tap-in";
      this.setPhase("tap");
    }
    this.changed();
  }

  /** How far through the backstroke and strike of a tap-in, 0 to 1. */
  get tapProgress() {
    return Math.min(1, this.phaseTime / TAP_TIME);
  }

  /** At the pin if the club gets there, otherwise along the line of play. */
  private get suggestedAim() {
    const { x, z } = this.ball.pos;
    let target = this.cup;
    if (!this.putting && this.pinYards > this.reach + 25) {
      target = lineTarget(x, z, this.reach);
    }
    return Math.atan2(target.x - x, -(target.z - z));
  }

  private get longestClub() {
    const lie = this.lie;
    if (lie === "tee") return 0;
    return lie === "sand" ? 4 : 1;
  }

  private pickPuttScale() {
    const feet = this.pinYards * 3 * 1.25;
    this.puttScale =
      PUTT_SCALES.find((scale) => scale >= feet) ??
      PUTT_SCALES[PUTT_SCALES.length - 1];
  }

  /** +1 is a shorter club, -1 a longer one. */
  changeClub(step: number) {
    if (this.phase !== "aim") return;
    const first = this.longestClub;
    const count = CLUBS.length - first;
    // Keep up with the club until the player has aimed for themselves.
    const following = this.aim === this.suggestedAim;
    this.club = first + ((this.club - first + step + count) % count);
    if (!this.shots.includes(this.shotType)) this.shotType = "normal";
    if (following) this.aim = this.suggestedAim;
    this.changed();
  }

  /** Picks a shot, or goes back to a normal one if it's already picked. */
  toggleShot(type: ShotType) {
    if (!this.shots.includes(type)) return;
    this.choose({ shotType: type === this.shotType ? "normal" : type });
  }

  /** Where the target sits on the ball: right to fade, low for more spin. */
  strikeBall(bend: number, spin: number) {
    if (this.swingMode === "drag") return;
    const far = Math.max(1, Math.hypot(bend, spin)); // it stays on the ball
    bend /= far;
    spin /= far;
    if (bend !== this.bend || spin !== this.spin) this.choose({ bend, spin });
  }

  private choose(shot: { shotType?: ShotType; bend?: number; spin?: number }) {
    if (this.phase !== "aim" || this.putting) return;
    const following = this.aim === this.suggestedAim;
    Object.assign(this, shot);
    if (following) this.aim = this.suggestedAim;
    this.changed();
  }

  /** The one swing button: start, set power, set contact. */
  press() {
    switch (this.phase) {
      case "title":
        if (this.opening) return;
        sounds.unlock();
        this.setPhase("aim");
        break;
      case "aim":
        if (this.swingMode === "drag") return;
        sounds.unlock();
        this.turning = 0;
        this.setPhase("power");
        break;
      case "power":
        if (this.drag || this.meter < 3) return; // ignore a double click
        this.power = this.meter;
        this.setPhase("accuracy");
        break;
      case "accuracy":
        if (this.drag || this.error !== null || this.meter > this.power - 3) return;
        this.error = this.meter;
        break;
      case "result":
        if (this.phaseTime > 0.4) this.setUpShot();
        return;
      default:
        return;
    }
    this.changed();
  }

  setSwingMode(mode: "click" | "drag") {
    if (this.phase !== "title" && this.phase !== "aim") return;
    this.swingMode = mode;
    this.bend = this.spin = 0; // dragging shapes the shot without the dial
    remember(SWING_KEY, mode);
    this.changed();
  }

  /** Time going back over time coming through, for a dragged shot. */
  private get dragTempo() {
    return this.putting ? PUTT_TEMPO : SWING_TEMPO;
  }

  /** A finger is down and may be about to take the club back. */
  startDrag(time: number) {
    if (this.phase !== "aim" || this.swingMode !== "drag") return;
    sounds.unlock();
    this.turning = 0;
    this.drag = new DragSwing(time, this.dragTempo);
    this.setPhase("power");
    this.changed();
  }

  /** `across` is to the right and `pull` is down, in percent of a full swing. */
  moveDrag(across: number, pull: number, time: number) {
    const { drag } = this;
    if (!drag || (this.phase !== "power" && this.phase !== "accuracy")) return;
    drag.move(across, pull, time);
    this.power = Math.min(MAX_POWER, drag.deepest);
    this.meter = Math.min(this.power, Math.max(0, pull));
    const phase = drag.returning ? "accuracy" : "power";
    if (phase !== this.phase) {
      this.setPhase(phase);
      this.changed();
    }
    this.finishDrag();
  }

  /** The finger has lifted: a shot if it was nearly back, or a fresh start. */
  endDrag(time: number) {
    const { drag } = this;
    if (!drag || (this.phase !== "power" && this.phase !== "accuracy")) return;
    drag.lift(time);
    this.finishDrag();
    if (!drag.result) this.cancelDrag();
  }

  cancelDrag() {
    if (!this.drag || (this.phase !== "power" && this.phase !== "accuracy")) return;
    this.drag = null;
    this.meter = this.power = 0;
    this.setPhase("aim");
    this.changed();
  }

  private finishDrag() {
    const result = this.drag?.result;
    if (!result) return;
    if (result.power < SHORTEST_DRAG) this.cancelDrag();
    else this.hitDragged(result);
  }

  playAgain() {
    if (this.phase === "done") this.newRound();
  }

  /** Space bar and the big button both mean "carry on". */
  carryOn() {
    const finished = this.phase === "done" || this.phase === "holed";
    if (finished && this.phaseTime < 0.6) return; // still pressing for the putt
    if (this.phase === "done") this.playAgain();
    else if (this.phase === "holed") this.nextHole();
    else this.press();
  }

  update(frame: number) {
    const dt = Math.min(frame, 0.05);
    this.phaseTime += dt;
    this.sinceHit += dt;

    switch (this.phase) {
      case "aim":
        this.turnTime = this.turning ? this.turnTime + dt : 0;
        if (this.turning) {
          const top = this.putting ? 0.09 : 0.28;
          this.aim +=
            this.turning * dt * Math.min(top, 0.03 + this.turnTime * 0.25);
        }
        break;
      case "power":
        if (this.drag) break; // the finger moves it
        this.meter += this.meterSpeed * dt;
        if (this.meter >= MAX_POWER) {
          this.meter = this.power = MAX_POWER;
          this.setPhase("accuracy");
          this.changed();
        }
        break;
      case "accuracy":
        if (this.drag) break;
        this.meter -= this.meterSpeed * dt;
        if (this.meter <= this.impactAt) {
          this.error ??= this.impactAt;
          this.hit();
        }
        break;
      case "tap":
        if (this.phaseTime >= TAP_TIME) this.tapIn();
        break;
      case "flight":
        this.fly(dt);
        break;
      case "result":
        if (this.phaseTime > 2.4) this.setUpShot();
        break;
    }
  }

  private tapIn() {
    const { ball } = this;
    ball.mode = "roll";
    ball.spin = 0;
    ball.time = 0;
    this.rollAtCup();
    this.startFlight();
  }

  /** Keeps a tap-in on line, so no slope can make it miss. */
  private rollAtCup() {
    const { ball, cup } = this;
    const x = cup.x - ball.pos.x;
    const z = cup.z - ball.pos.z;
    const speed = TAP_SPEED / (Math.hypot(x, z) || 1);
    ball.vel = { x: x * speed, y: 0, z: z * speed };
  }

  private hit() {
    // Clicking early leaves the face shut (left), late leaves it open (right).
    const raw = this.error ?? 0;
    const missed = Math.max(0, Math.abs(raw) - this.clean) / 12;
    const miss = -Math.sign(raw) * this.damage(missed, this.fading);
    this.send(miss, {
      push: miss * (this.putting ? 0.05 : MISS_PUSH),
      curve: miss * MISS_CURVE * (this.shotType === "punch" ? 0.55 : 1),
    });
    this.lastShot =
      Math.abs(raw) <= this.clean
        ? "Pure"
        : `${raw > 0 ? "Early" : "Late"}, ${raw > 0 ? "left" : "right"}`;
    this.startFlight();
  }

  /** What a miss costs with this club, from this lie. */
  private damage(missed: number, fading: number) {
    let miss = Math.min(1.2, missed) * this.swinging.difficulty;
    if (this.power > 100) miss *= 1.5;
    miss *= 1 + FADE_HURT * fading;
    const lie = this.lie;
    if (lie === "rough" || lie === "sand") miss *= 1.25;
    return miss;
  }

  /**
   * Rhythm and getting back to the start decide how well a dragged shot is
   * struck. Coming back to the right of the start pushes it, and to the left
   * cuts across the ball for a fade.
   */
  private hitDragged({ tempo, angle, offTempo, offStart }: DragResult) {
    const { putting } = this;
    const radians = (angle * Math.PI) / 180;
    const cut = putting ? 0 : fadeFrom(angle);
    const wanted = this.bend + cut;
    const bend = Math.min(1, wanted);
    const slice = wanted - bend;
    const push = putting ? radians : Math.max(0, radians);
    // A push is hit with the face square to the swing, so it doesn't draw back.
    const straighter = Math.min(1, Math.max(0, angle) / PUSH_STRAIGHT);
    const miss = this.damage(
      offTempo + offStart,
      putting ? 0 : Math.max(0, bend)
    );
    this.send(miss, {
      push: push * DRAG_PUSH,
      curve: slice * SLICE - naturalCurve(CLUBS[this.club]) * straighter,
      bend,
    });

    let way = "";
    if (putting) way = angle > 0 ? "pushed" : angle < 0 ? "pulled" : "";
    else if (angle > 0) way = "push";
    else if (slice > 0.15) way = "slice";
    else if (angle < 0) way = bend > 0.5 ? "fade" : "slight fade";
    const ratio = `${tempo.toFixed(1)} to 1`;
    let rhythm = "";
    if (offTempo > 0) rhythm = tempo > this.dragTempo ? `Rushed, ${ratio}` : `Too slow, ${ratio}`;
    else if (offStart > 0) rhythm = `Good rhythm, ${ratio}`;
    else rhythm = `Pure, ${ratio}`;
    this.lastShot = way ? `${rhythm}, ${way}` : rhythm;
    this.startFlight();
  }

  /**
   * Sets the ball off. The size of `miss` is distance lost, `push` is how far
   * right of its line it starts and `curve` is extra tilt of the spin.
   */
  private send(
    miss: number,
    { push, curve, bend }: { push: number; curve: number; bend?: number }
  ) {
    const { ball } = this;
    if (this.putting) {
      const fraction = (this.power / 100) * (1 - Math.abs(miss) * 0.12);
      const direction = this.aim + push;
      const speed = speedForPutt(this.reach * fraction + PUTT_PAST);
      ball.mode = "roll";
      ball.spin = 0;
      ball.time = 0;
      ball.vel = {
        x: Math.sin(direction) * speed,
        y: 0,
        z: -Math.cos(direction) * speed,
      };
    } else {
      const over = Math.max(0, this.power - 100);
      const swung = (this.power - over * (1 - OVERSWING)) / 100;
      const lost = Math.min(MOST_LOST, Math.abs(miss) * MISS_LOSS);
      const fraction = swung * (1 - lost);
      const shot = this.strikeAt(fraction, bend);
      const speed = speedForCarry(this.reach * fraction, shot);
      const direction = this.aim - drift(flightPath(shot, speed)) + push;
      shot.curve += curve;
      strike(ball, shot, speed, direction);
    }
  }

  /** Counts the stroke and lets the ball go. */
  private startFlight() {
    this.strokes++;
    this.leftover = 0;
    this.lastReport = 0;
    this.lastDry = { ...this.shotFrom };
    if (this.putting) sounds.putt();
    else sounds.hit((this.power / 100) * SHOTS[this.shotType].size);
    this.sinceHit = 0;
    this.setPhase("flight");
    this.changed();
  }

  private fly(dt: number) {
    const { ball } = this;
    this.leftover += dt;
    while (
      this.leftover >= STEP &&
      (ball.mode === "air" || ball.mode === "roll")
    ) {
      this.leftover -= STEP;
      const bounces = ball.bounces;
      const treesHit = ball.treesHit.length;
      if (this.tapping) this.rollAtCup();
      stepBall(ball, this.wind, this.cup);
      if (ball.treesHit.length > treesHit) sounds.leaves();
      if (ball.bounces > bounces && ball.bounces < 4) sounds.bounce();
      const over = surfaceAt(ball.pos.x, ball.pos.z);
      if (over !== "water" && over !== "out") {
        this.lastDry = { x: ball.pos.x, z: ball.pos.z };
      }
    }
    const last = this.trail[this.trail.length - 1];
    if (
      !last ||
      Math.hypot(
        ball.pos.x - last.x,
        ball.pos.y - last.y,
        ball.pos.z - last.z
      ) > (this.putting ? 0.15 : 1)
    ) {
      this.trail.push({ ...ball.pos });
    }
    if (ball.mode !== "air" && ball.mode !== "roll") {
      this.finishShot();
    } else if (this.phaseTime - this.lastReport > 0.1) {
      this.lastReport = this.phaseTime; // keeps the distance readout live
      this.changed();
    }
  }

  private finishShot() {
    const { ball, shotFrom } = this;
    if (ball.mode === "holed") {
      sounds.holed();
      this.message = scoreName(this.strokes, HOLE.par);
      this.scores[this.hole] = this.strokes;
      if (this.hole < this.layouts.length - 1) {
        this.setPhase("holed");
        this.changed();
        return;
      }
      const { strokes } = this.total;
      const full = this.scores.every((score) => score !== null);
      if (full && (!this.best || strokes < this.best)) {
        this.best = strokes;
        remember(this.course.bestKey, String(strokes));
      }
      this.setPhase("done");
      this.changed();
      return;
    }

    if (ball.mode === "water") {
      sounds.splash();
      this.strokes++;
      this.message = "Water. One stroke penalty";
      this.ball = this.dropNear(this.lastDry);
    } else if (this.lie === "out") {
      this.strokes++;
      this.message = "Out of bounds. Replay with a penalty";
      this.ball = makeBall(shotFrom.x, shotFrom.z);
    } else {
      const yards = Math.hypot(
        ball.pos.x - shotFrom.x,
        ball.pos.z - shotFrom.z
      );
      const left = this.pinYards;
      this.message = this.putting
        ? `${Math.max(1, Math.round(left * 3))} ft left`
        : `${Math.round(yards)} yds, ${this.lie}`;
    }
    this.setPhase("result");
    this.changed();
  }

  /** Walks back from the water toward the last shot until there's dry land. */
  private dropNear(point: { x: number; z: number }) {
    const dx = this.shotFrom.x - point.x;
    const dz = this.shotFrom.z - point.z;
    const length = Math.hypot(dx, dz);
    for (let back = 2; back < length; back++) {
      const x = point.x + (dx / length) * back;
      const z = point.z + (dz / length) * back;
      const surface = surfaceAt(x, z);
      if (surface === "fairway" || surface === "rough" || surface === "fringe") {
        return makeBall(x, z);
      }
    }
    return makeBall(this.shotFrom.x, this.shotFrom.z);
  }

  /** Feet the cup sits above (positive) or below the ball. */
  get rise() {
    return (
      (heightAt(this.cup.x, this.cup.z) -
        heightAt(this.ball.pos.x, this.ball.pos.z)) *
      3
    );
  }
}

export const game = new Game();

// Reads a finger's drag down and back up as a golf swing. Distances are in
// percent of a full backswing, so they don't depend on the screen, and times
// are in milliseconds.

// How many times longer the backswing takes than the downswing.
export const SWING_TEMPO = 3;
export const PUTT_TEMPO = 1;
const TEMPO_CLEAN = 0.16; // how far off that still counts as in rhythm
const TEMPO_WORST = 0.5; // this much further off is a miss of 1
const RETURN_CLEAN = 0.07; // gap to the start, as a share of the backswing
const RETURN_WORST = 0.9;
const STRAIGHT = 3.5; // degrees either side that still go straight
// The loop between the way down and the way up, as its average width over the
// length of the backswing.
const NO_LOOP = 0.02; // narrower than this is a straight line
const FULL_LOOP = 0.13; // this much more is a full fade or draw
const WILDEST = 2; // full fades or draws, however wide the loop
const WIDEST = 35; // degrees, however wild the swipe
const SMALLEST = 40; // shorter swings are measured as this long, or a wobble would be wild
const MOVING = 1; // the backswing starts once the finger has gone this far
const TURNED = 4; // and it's over once the finger has come back up this far
const MOST_LEFT = 0.5; // lifted further from the start than this, it's no swing
const STOPPED = 90; // a finger still for this long before lifting is giving up

export type DragPoint = { across: number; pull: number; time: number };

export type DragResult = {
  /** Length of the backswing, in percent. */
  power: number;
  /** Backswing time over downswing time. */
  tempo: number;
  /** Degrees right of the way back to the start, with a straight band taken out. */
  angle: number;
  /**
   * The shape of the loop. Positive is a fade: down on the left, which is the
   * golfer's side, and up on the right. Negative is a draw, the other way
   * round. 1 is a full one.
   */
  loop: number;
  /** How far outside a pure rhythm it was. 1 is a bad miss. */
  offTempo: number;
  /** The same, for how far from the start the finger came back to. */
  offStart: number;
};

const beyond = (value: number, clean: number, worst: number) =>
  Math.max(0, value - clean) / worst;

export class DragSwing {
  points: DragPoint[] = [{ across: 0, pull: 0, time: 0 }];
  deepest = 0;
  returning = false;
  /** When the finger turned round at the top of the backswing. */
  topAt: number;
  result: DragResult | null = null;
  private startedAt: number;

  /** `target` is the tempo to aim for. */
  constructor(time: number, private target: number) {
    this.points[0].time = this.startedAt = this.topAt = time;
  }

  get last() {
    return this.points[this.points.length - 1];
  }

  /** How long the downswing should take after this backswing. */
  get idealDown() {
    return (this.topAt - this.startedAt) / this.target;
  }

  move(across: number, pull: number, time: number) {
    if (this.result) return;
    const before = this.last;
    this.points.push({ across, pull, time });
    if (this.deepest < MOVING && pull < MOVING) this.startedAt = time;
    // A finger slows into the turn and out of it, each in proportion to how long
    // that half of the swing takes, so the top is somewhere in between.
    const nearTop = Math.max(pull, this.deepest) - 1;
    if (pull >= nearTop) {
      let first = this.points.length - 1;
      while (first > 0 && this.points[first - 1].pull >= nearTop) first--;
      const from = this.points[first].time;
      this.topAt = from + ((time - from) * this.target) / (this.target + 1);
    }
    if (pull > this.deepest) {
      this.deepest = pull;
      this.returning = false;
    } else if (pull < this.deepest - TURNED) {
      this.returning = true;
    }
    if (this.returning && pull <= 0) {
      // The finger went past the start between two readings.
      const t = before.pull / (before.pull - pull);
      this.finish({
        across: before.across + (across - before.across) * t,
        pull: 0,
        time: before.time + (time - before.time) * t,
      });
    }
  }

  /** Lifting a little short of the start still hits the ball, just not purely. */
  lift(time: number) {
    const { last, deepest } = this;
    if (this.result || !this.returning) return;
    if (last.pull > deepest * MOST_LEFT || time - last.time > STOPPED) return;
    this.finish(last);
  }

  /** How far right of the way down the way up was, on average. */
  private loopTo(across: number, pull: number) {
    let area = -across * pull; // had it carried on straight up from there
    const path = [...this.points.slice(0, -1), { across, pull }];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      area += ((a.across + b.across) / 2) * (b.pull - a.pull);
    }
    // Ending off to one side isn't a loop, so a straight line there is no curve.
    return -area / this.deepest - across / 2;
  }

  private finish({ across, pull, time }: DragPoint) {
    const length = Math.max(SMALLEST, this.deepest);
    const back = this.topAt - this.startedAt;
    // Stopping short is no quicker a downswing, just less of one.
    const down = ((time - this.topAt) * this.deepest) / (this.deepest - pull);
    const tempo = Math.max(0.1, back) / Math.max(1, down);
    const loop = this.loopTo(across, pull) / length;
    const degrees = (Math.atan2(across, length) * 180) / Math.PI;
    this.result = {
      power: this.deepest,
      tempo,
      angle:
        Math.sign(degrees) *
        Math.min(WIDEST, Math.max(0, Math.abs(degrees) - STRAIGHT)),
      loop:
        Math.sign(loop) *
        Math.min(WILDEST, beyond(Math.abs(loop), NO_LOOP, FULL_LOOP)),
      offTempo: beyond(Math.abs(Math.log(tempo / this.target)), TEMPO_CLEAN, TEMPO_WORST),
      offStart: beyond(Math.hypot(across, pull) / length, RETURN_CLEAN, RETURN_WORST),
    };
  }
}

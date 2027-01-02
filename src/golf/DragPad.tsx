import React, { useEffect, useRef, useState } from "react";
import { TEMPO, TEMPO_RANGE } from "./game/drag";
import { game } from "./game/Game";
import { INK, RED } from "./scene/palette";

const START = 30; // pixels from the top of the pad to the starting circle
const END = 18; // and from the longest swing to the bottom
const LONGEST = 110; // percent
const NEAR = 0.35; // how far down the swing a finger can still start it
const SHOWN = 1400; // how long the pad stays up after the hit, in milliseconds
const CHECKS = [25, 50, 75, 100];

const units = () =>
  game.putting
    ? { full: game.puttScale, unit: " ft" }
    : { full: game.reach, unit: "" };

/**
 * The place to swing, under the map. Press the circle, drag down to the
 * distance wanted and back up to the circle to hit.
 */
function DragPad() {
  const pad = useRef<HTMLDivElement>(null);
  const line = useRef<SVGPolylineElement>(null);
  const pace = useRef<SVGCircleElement>(null);
  const yards = useRef<SVGTextElement>(null);
  const finger = useRef<number | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Where the finger went down. The full mark doesn't move, so the distance to
  // it changes a little instead.
  const [touch, setTouch] = useState<{ x: number; y: number } | null>(null);
  // Kept from the swing, as the lie changes once the ball is away.
  const [scale, setScale] = useState(units);
  const { drag, phase } = game;
  const swinging = phase === "power" || phase === "accuracy";
  const hit = drag !== null && phase === "flight";
  const live = phase === "aim" || swinging;

  // The pad fills the space it's given, until a swing holds it still.
  useEffect(() => {
    const element = pad.current;
    if (!element || !live) return;
    const measure = () =>
      setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [live]);

  const center = size.width * 0.58; // leaves room for the labels
  const fullAt = START + ((size.height - START - END) * 100) / LONGEST;
  const { x, y } = drag && touch ? touch : { x: center, y: START };
  const length = Math.max(1, fullAt - y);
  const { full, unit } = drag ? scale : units();

  useEffect(() => {
    if (!drag) return;
    let id = 0;
    const draw = () => {
      id = requestAnimationFrame(draw);
      if (!line.current || !pace.current || !yards.current) return;
      const px = length / 100;
      line.current.setAttribute(
        "points",
        drag.points
          .map(({ across, pull }) => `${x + across * px},${y + pull * px}`)
          .join(" ")
      );
      // Goes back up at a perfect rhythm, for the finger to race.
      const t = (performance.now() - drag.topAt) / Math.max(1, drag.idealDown);
      const down = drag.returning ? drag.deepest * Math.max(0, 1 - t) : drag.deepest;
      pace.current.setAttribute("cy", String(y + Math.min(LONGEST, down) * px));
      pace.current.style.visibility = drag.result ? "hidden" : "visible";
      yards.current.textContent = `${Math.round((full * game.power) / 100)}${unit}`;
      yards.current.setAttribute("y", String(y + game.power * px));
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [drag, x, y, length, full, unit]);

  // The pad stays a moment after the hit, to show where the finger went.
  const [done, setDone] = useState(false);
  useEffect(() => {
    setDone(false);
    if (!hit) return;
    const timer = setTimeout(() => setDone(true), SHOWN);
    return () => clearTimeout(timer);
  }, [hit]);

  const at = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  const shown = live || (hit && !done);
  return (
    <div
      ref={pad}
      className="drag-pad"
      role="img"
      aria-label="Swing here: drag down from the circle, then back up to it"
      style={{
        visibility: shown ? "visible" : "hidden",
        pointerEvents: live ? "auto" : "none",
        ...(live ? {} : { flex: "none", height: size.height }),
      }}
      onPointerDown={(event) => {
        if (phase !== "aim" || event.button !== 0) return;
        const point = at(event);
        if (point.y > START + (fullAt - START) * NEAR) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        finger.current = event.pointerId;
        setTouch(point);
        setScale(units());
        game.startDrag(event.timeStamp);
      }}
      onPointerMove={(event) => {
        if (event.pointerId !== finger.current) return;
        const point = at(event);
        game.moveDrag(
          ((point.x - x) / length) * 100,
          ((point.y - y) / length) * 100,
          event.timeStamp
        );
      }}
      onPointerUp={(event) => {
        if (event.pointerId !== finger.current) return;
        finger.current = null;
        game.endDrag(event.timeStamp);
      }}
      onPointerCancel={(event) => {
        if (event.pointerId !== finger.current) return;
        finger.current = null;
        game.cancelDrag();
      }}
    >
      <svg aria-hidden>
        <path
          d={`M${x} ${y}V${fullAt}`}
          stroke="#23282c24"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <path
          d={`M${x} ${fullAt}V${y + (length * LONGEST) / 100}`}
          stroke="#ffb9ae"
          strokeWidth="8"
          strokeLinecap="round"
        />
        {CHECKS.map((percent) => {
          const mark = y + (length * percent) / 100;
          return (
            <g key={percent}>
              <path d={`M${x - 14} ${mark}h28`} stroke={INK} strokeWidth="2" />
              <text x="10" y={mark}>
                {Math.round((full * percent) / 100)}
                {unit}
              </text>
            </g>
          );
        })}
        <circle cx={x} cy={y} r="20" fill="#fff" stroke={INK} strokeWidth="3" />
        <circle cx={x} cy={y} r="6" fill={RED} />
        {drag && (
          <>
            <polyline
              ref={line}
              fill="none"
              stroke={INK}
              strokeWidth="4"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <circle ref={pace} cx={x} r="28" fill="none" stroke={RED} strokeWidth="4" />
            <text ref={yards} className="drag-power" x="-10" textAnchor="end" />
          </>
        )}
      </svg>
    </div>
  );
}

const SLOWEST = 1;
const QUICKEST = 9; // so that 3 to 1 is in the middle
const tempoLeft = (tempo: number) => {
  const t = Math.log(tempo / SLOWEST) / Math.log(QUICKEST / SLOWEST);
  return `${Math.min(1, Math.max(0, t)) * 100}%`;
};

/** How the rhythm of the last swing compared with 3 to 1. */
export function TempoBar() {
  const { lastTempo } = game;
  const [from, to] = TEMPO_RANGE;
  return (
    <div
      className="meter"
      role="img"
      aria-label={
        lastTempo
          ? `Last swing's rhythm: ${lastTempo.toFixed(1)} to 1`
          : "Rhythm to aim for: 3 to 1"
      }
    >
      <div className="meter-scale">
        <span style={{ left: "12%" }}>Too slow</span>
        <span style={{ left: "50%" }}>{TEMPO} to 1</span>
        <span style={{ left: "90%" }}>Rushed</span>
      </div>
      <div className="meter-track">
        <div
          className="tempo-good"
          style={{
            left: tempoLeft(from),
            right: `${100 - parseFloat(tempoLeft(to))}%`,
          }}
        />
        {lastTempo && (
          <div className="meter-marker" style={{ left: tempoLeft(lastTempo) }} />
        )}
      </div>
    </div>
  );
}

export default DragPad;

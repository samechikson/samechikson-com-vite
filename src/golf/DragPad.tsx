import React, { useEffect, useRef, useState } from "react";
import { TEMPO, TEMPO_RANGE } from "./game/drag";
import { game } from "./game/Game";
import { INK, RED } from "./scene/palette";

const LONGEST = 240; // pixels of drag for a full swing, on a big screen
const SHORTEST = 140; // and on a small one
const TOO_SHORT = 90; // less room than this below the finger is no use
const LABELS = 62; // how far to the side the labels sit, clear of a fingertip
const SHOWN = 1400; // how long the guide stays up after the hit, in milliseconds
const CHECKS = [25, 50, 75, 100];

const units = () =>
  game.putting
    ? { full: game.puttScale, unit: " ft" }
    : { full: game.reach, unit: "" };

/**
 * The course itself is the pad: press anywhere on it, drag down to take the
 * club back and up again to hit. A guide is drawn around the finger.
 */
function DragPad() {
  const [start, setStart] = useState({
    x: 0,
    y: 0,
    length: LONGEST,
    full: 0, // distance of a full swing from here, and its unit
    unit: "",
  });
  const line = useRef<SVGPolylineElement>(null);
  const pace = useRef<SVGCircleElement>(null);
  const yards = useRef<SVGTextElement>(null);
  const finger = useRef<number | null>(null);
  const { drag, phase } = game;

  useEffect(() => {
    if (!drag) return;
    let id = 0;
    const draw = () => {
      id = requestAnimationFrame(draw);
      if (!line.current || !pace.current || !yards.current) return;
      const px = start.length / 100;
      line.current.setAttribute(
        "points",
        drag.points
          .map(({ across, pull }) => `${start.x + across * px},${start.y + pull * px}`)
          .join(" ")
      );
      // Goes back up at a perfect rhythm, for the finger to race.
      const t = (performance.now() - drag.topAt) / Math.max(1, drag.idealDown);
      const y = drag.returning ? drag.deepest * Math.max(0, 1 - t) : drag.deepest;
      pace.current.setAttribute("cy", String(start.y + y * px));
      pace.current.style.visibility = drag.result ? "hidden" : "visible";
      yards.current.textContent = `${Math.round((start.full * game.power) / 100)}${start.unit}`;
      yards.current.setAttribute("y", String(start.y + Math.min(110, drag.deepest) * px));
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [drag, start]);

  // The guide stays a moment after the hit, to show where the finger went.
  const [done, setDone] = useState(false);
  const hit = drag !== null && phase === "flight";
  useEffect(() => {
    setDone(false);
    if (!hit) return;
    const timer = setTimeout(() => setDone(true), SHOWN);
    return () => clearTimeout(timer);
  }, [hit]);

  const move = (event: PointerEvent) => {
    const scale = 100 / start.length;
    game.moveDrag(
      (event.clientX - start.x) * scale,
      (event.clientY - start.y) * scale,
      event.timeStamp
    );
  };

  const swinging = phase === "power" || phase === "accuracy";
  const shown = drag && (swinging || (hit && !done));
  const { x, y, length, full, unit } = start;
  const side = x < 130 ? 1 : -1; // labels go where there's room
  const big = x > window.innerWidth - 130 ? -1 : 1;

  return (
    <>
      <div
        className={phase === "aim" || swinging ? "drag-pad ready" : "drag-pad"}
        onPointerDown={(event) => {
          if (phase !== "aim" || event.button !== 0) return;
          const room = (window.innerHeight - 16 - event.clientY) / 1.1;
          const usual = Math.min(LONGEST, Math.max(SHORTEST, window.innerHeight * 0.27));
          if (room < TOO_SHORT) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          finger.current = event.pointerId;
          setStart({
            x: event.clientX,
            y: event.clientY,
            length: Math.min(usual, room),
            ...units(),
          });
          game.startDrag(event.timeStamp);
        }}
        onPointerMove={(event) => {
          if (event.pointerId === finger.current) move(event.nativeEvent);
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
      />
      {shown && (
        <svg className="drag-guide" aria-hidden>
          <path
            d={`M${x} ${y}v${length * 1.1}`}
            stroke="#ffffffb0"
            strokeWidth="8"
            strokeLinecap="round"
          />
          {CHECKS.map((percent) => {
            const at = y + (length * percent) / 100;
            return (
              <g key={percent}>
                <path d={`M${x - 12} ${at}h24`} stroke={INK} strokeWidth="2" />
                <text
                  x={x + side * LABELS}
                  y={at}
                  textAnchor={side < 0 ? "end" : "start"}
                >
                  {Math.round((full * percent) / 100)}
                  {unit}
                </text>
              </g>
            );
          })}
          <circle cx={x} cy={y} r="24" fill="#ffffff66" stroke="#fff" strokeWidth="4" />
          <circle cx={x} cy={y} r="5" fill={RED} />
          <polyline
            ref={line}
            fill="none"
            stroke={INK}
            strokeWidth="4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <circle ref={pace} cx={x} r="30" fill="none" stroke={RED} strokeWidth="4" />
          <text
            ref={yards}
            className="drag-power"
            x={x + big * LABELS}
            textAnchor={big < 0 ? "end" : "start"}
          />
        </svg>
      )}
    </>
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

import React from "react";
import { game } from "./game/Game";

// Drawn around the middle of the ball, in a 120 by 120 box.
const BALL = 41;
const REACH = 29; // how far the target can go from the middle
const RING = 50;
const MARK_SWING = 32; // degrees the marks on the ring move

const DIMPLES: [number, number][] = [];
for (let row = -6; row <= 6; row++) {
  for (let column = -6; column <= 6; column++) {
    const x = column * 8 + (row % 2 ? 4 : 0);
    const y = row * 7;
    if (Math.hypot(x, y) < BALL - 2) DIMPLES.push([x, y]);
  }
}

/** Settles on the middle when it's close, and moves in small steps. */
function settle(value: number) {
  const past = Math.max(0, Math.abs(value) - 0.12) / 0.88;
  return (Math.sign(value) * Math.round(past * 20)) / 20 || 0;
}

/** Where on the ball a setting puts the target, so it stays under the finger. */
const unsettle = (value: number) =>
  Math.sign(value) * (value ? 0.12 + Math.abs(value) * 0.88 : 0);

function describe(bend: number, spin: number) {
  const shape = bend > 0 ? "fade" : "draw";
  const size = Math.abs(bend) < 0.5 ? `slight ${shape}` : shape;
  const words = [];
  if (bend) words.push(size);
  if (spin) words.push(spin > 0 ? "more spin" : "less spin");
  const text = words.join(", ") || "straight";
  return text[0].toUpperCase() + text.slice(1);
}

function arc(from: number, to: number) {
  const at = (degrees: number) => {
    const angle = (degrees * Math.PI) / 180;
    return `${Math.sin(angle) * RING} ${-Math.cos(angle) * RING}`;
  };
  return `M${at(from)}A${RING} ${RING} 0 0 1 ${at(to)}`;
}

/**
 * The ball as the golfer sees it. Drag the target sideways to bend the shot
 * that way, down for more backspin and up for less.
 */
function BallDial({ disabled }: { disabled: boolean }) {
  const { bend, spin } = game;
  const x = unsettle(bend) * REACH;
  const y = unsettle(spin) * REACH;

  const drag = (event: React.PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const scale = 120 / box.width / REACH;
    const dx = (event.clientX - box.left - box.width / 2) * scale;
    const dy = (event.clientY - box.top - box.height / 2) * scale;
    const far = Math.max(1, Math.hypot(dx, dy));
    game.strikeBall(settle(dx / far), settle(dy / far));
  };

  // The arrow leaves on the other side and bends back, like the ball will.
  const middle = [-bend * 24, 2];
  const tip = [bend * 13, -22];
  const turn =
    (Math.atan2(tip[0] - middle[0], middle[1] - tip[1]) * 180) / Math.PI;
  const text = describe(bend, spin);

  return (
    <>
      <p aria-live="polite">{text}</p>
      <svg
        className={disabled ? "dial locked" : "dial"}
        viewBox="-60 -60 120 120"
        role="img"
        aria-label={`Where the club meets the ball: ${text}`}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) drag(event);
        }}
      >
        <defs>
          <radialGradient id="dial-ball" cx="0.62" cy="0.3" r="0.8">
            <stop offset="0" stopColor="#fff" />
            <stop offset="0.55" stopColor="#d5dce1" />
            <stop offset="1" stopColor="#7d8a94" />
          </radialGradient>
          <clipPath id="dial-clip">
            <circle r={BALL} />
          </clipPath>
        </defs>
        <circle r="59" fill="#1d2224d9" stroke="#0b0d0e" />
        <circle r={RING} fill="none" stroke="#ffffff59" />
        <g fill="none" stroke="#ffffff40" strokeWidth="9">
          <path d={arc(-MARK_SWING - 6, MARK_SWING + 6)} />
          <path d={arc(90 - MARK_SWING - 6, 90 + MARK_SWING + 6)} />
        </g>
        <g fill="#fff">
          <rect
            x="-4"
            y={-RING - 3.5}
            width="8"
            height="7"
            rx="1"
            transform={`rotate(${bend * MARK_SWING})`}
          />
          <rect
            x="-4"
            y={-RING - 3.5}
            width="8"
            height="7"
            rx="1"
            transform={`rotate(${90 + spin * MARK_SWING})`}
          />
        </g>

        <circle r={BALL} fill="url(#dial-ball)" />
        <g clipPath="url(#dial-clip)">
          {DIMPLES.map(([cx, cy]) => (
            <circle key={`${cx} ${cy}`} cx={cx} cy={cy} r="2.7" fill="#5c6b7638" />
          ))}
          <g fill="#4fc62f" stroke="#4fc62f" opacity="0.9">
            <path
              d={`M0 44Q${middle.join(" ")} ${tip.join(" ")}`}
              fill="none"
              strokeWidth="12"
            />
            <path
              d="M-13 1L0 -17L13 1Z"
              stroke="none"
              transform={`translate(${tip.join(" ")}) rotate(${turn})`}
            />
          </g>
        </g>
        <g transform={`translate(${x} ${y})`} fill="none" stroke="#fff">
          <circle r="11" fill="#1d3b52e6" strokeWidth="2" />
          <path d="M-6 0H6M0 -6V6" strokeWidth="1.5" />
        </g>
      </svg>
    </>
  );
}

export default BallDial;

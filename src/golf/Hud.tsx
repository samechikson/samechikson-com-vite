import React, {
  useEffect,
  useReducer,
  useRef,
  useSyncExternalStore,
} from "react";
import { game, scoreName } from "./game/Game";
import { BOUNDS, HOLE } from "./game/course";
import { CLUBS } from "./game/clubs";
import { sounds } from "./game/sounds";
import { courseMap } from "./scene/paint";
import { targetTag } from "./scene/Props";

const METER_MIN = -15;
const METER_MAX = 112;
const meterLeft = (value: number) =>
  `${((METER_MAX - value) / (METER_MAX - METER_MIN)) * 100}%`;

function useAnimationFrame(callback: () => void) {
  const latest = useRef(callback);
  latest.current = callback;
  useEffect(() => {
    let id = 0;
    const loop = () => {
      latest.current();
      id = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(id);
  }, []);
}

/** The three-click meter. Power runs right to left, contact is the red line. */
function Meter() {
  const fill = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  useAnimationFrame(() => {
    if (!fill.current || !marker.current) return;
    const value = Math.max(METER_MIN, game.meter);
    const top = game.phase === "power" ? value : game.power;
    marker.current.style.left = meterLeft(value);
    fill.current.style.left = meterLeft(top);
    fill.current.style.right = `${100 - parseFloat(meterLeft(0))}%`;
  });

  const pin = (game.pinYards / game.reach) * 100;
  const unit = game.putting ? "ft" : "";
  const full = game.putting ? game.puttScale : game.reach;
  return (
    <div className="meter" aria-hidden="true">
      <div className="meter-scale">
        {[100, 75, 50, 25].map((percent) => (
          <span key={percent} style={{ left: meterLeft(percent) }}>
            {Math.round((full * percent) / 100)}
            {unit}
          </span>
        ))}
      </div>
      <div className="meter-track">
        <div
          className="meter-over"
          style={{ right: `${100 - parseFloat(meterLeft(100))}%` }}
        />
        <div className="meter-fill" ref={fill} />
        {[100, 75, 50, 25].map((percent) => (
          <i key={percent} style={{ left: meterLeft(percent) }} />
        ))}
        <div className="meter-contact" style={{ left: meterLeft(0) }} />
        {pin <= 110 && (
          <div className="meter-pin" style={{ left: meterLeft(pin) }} />
        )}
        {game.power > 0 && (
          <div
            className="meter-locked"
            style={{ left: meterLeft(game.power) }}
          />
        )}
        {game.error !== null && (
          <div
            className="meter-locked"
            style={{ left: meterLeft(game.error) }}
          />
        )}
        <div className="meter-marker" ref={marker} />
      </div>
    </div>
  );
}

const MAP_CROP = { minX: -88, maxX: 72, minD: -20, maxD: 395 };
const MAP_SCALE = 1; // drawn at twice its size on screen
const MAP_WIDTH = (MAP_CROP.maxX - MAP_CROP.minX) * MAP_SCALE;
const MAP_HEIGHT = (MAP_CROP.maxD - MAP_CROP.minD) * MAP_SCALE;

function CourseMap() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useAnimationFrame(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const perYard = courseMap.width / (BOUNDS.maxX - BOUNDS.minX);
    context.drawImage(
      courseMap,
      (MAP_CROP.minX - BOUNDS.minX) * perYard,
      (BOUNDS.maxD - MAP_CROP.maxD) * perYard,
      (MAP_CROP.maxX - MAP_CROP.minX) * perYard,
      (MAP_CROP.maxD - MAP_CROP.minD) * perYard,
      0,
      0,
      MAP_WIDTH,
      MAP_HEIGHT
    );
    const at = (x: number, z: number): [number, number] => [
      (x - MAP_CROP.minX) * MAP_SCALE,
      (MAP_CROP.maxD + z) * MAP_SCALE,
    ];
    const dot = (x: number, z: number, size: number, color: string) => {
      const [px, py] = at(x, z);
      context.beginPath();
      context.arc(px, py, size, 0, Math.PI * 2);
      context.fillStyle = color;
      context.fill();
      context.strokeStyle = "#000a";
      context.stroke();
    };
    const { shotFrom, aim, reach, ball, cup } = game;
    context.lineWidth = 2;
    if (game.phase !== "flight" && game.phase !== "result") {
      context.strokeStyle = "#fff";
      context.beginPath();
      context.moveTo(...at(shotFrom.x, shotFrom.z));
      context.lineTo(
        ...at(
          shotFrom.x + Math.sin(aim) * reach,
          shotFrom.z - Math.cos(aim) * reach
        )
      );
      context.stroke();
    }
    dot(cup.x, cup.z, 5, "#e23b2e");
    dot(ball.pos.x, ball.pos.z, 5, "#fff");
  });
  return (
    <canvas
      className="map"
      ref={canvas}
      width={MAP_WIDTH}
      height={MAP_HEIGHT}
      role="img"
      aria-label="Map of the hole"
    />
  );
}

/** Points where the wind blows, relative to where the player is facing. */
function WindArrow() {
  const arrow = useRef<SVGSVGElement>(null);
  useAnimationFrame(() => {
    const angle = Math.atan2(game.wind.x, -game.wind.z) - game.aim;
    if (arrow.current) arrow.current.style.rotate = `${angle}rad`;
  });
  return (
    <svg ref={arrow} viewBox="0 0 20 20" width="22" height="22" aria-hidden>
      <path d="M10 1 17 18 10 14 3 18z" fill="#fff" stroke="#0008" />
    </svg>
  );
}

/** Floats over the landing spot and shows how far above or below you it is. */
function TargetTag() {
  const tag = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  useAnimationFrame(() => {
    if (!tag.current || !label.current) return;
    const { x, y, rise, visible } = targetTag;
    tag.current.style.visibility = visible ? "visible" : "hidden";
    tag.current.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    const feet = Math.round(rise);
    label.current.textContent = `${feet < 0 ? "▼" : "▲"} ${Math.abs(feet)} ft`;
  });
  return (
    <div className="tag" ref={tag} aria-hidden>
      <span ref={label} />
    </div>
  );
}

function ordinal(n: number) {
  const ends = ["th", "st", "nd", "rd"];
  const teen = n % 100 > 10 && n % 100 < 14;
  return `${n}${(!teen && ends[n % 10]) || "th"}`;
}

/** A small picture of the kind of club in hand. */
function ClubIcon() {
  const name = CLUBS[game.club].name;
  const head = game.putting
    ? "M8 25h22v5H8z"
    : name === "Driver" || name === "3 Wood"
      ? "M6 28c0-8 8-11 15-10 7 1 10 5 10 10z"
      : "M7 27 28 13c4 4 4 11 1 17H10c-3 0-4-2-3-3z";
  return (
    <svg viewBox="0 0 48 34" width="48" height="34" aria-hidden>
      <path d="m28 20 16-19" stroke="#e8ecee" strokeWidth="2.5" />
      <path d={head} fill="#c9d0d4" stroke="#4a5257" />
    </svg>
  );
}

function puttHint() {
  const inches = Math.round(game.rise * 12);
  if (Math.abs(inches) < 1) return "Level putt";
  return `${Math.abs(inches)} in ${inches > 0 ? "uphill" : "downhill"}`;
}

function holdToTurn(direction: number) {
  const stop = () => {
    game.turning = 0;
  };
  return {
    onPointerDown: () => {
      game.turning = direction;
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
  };
}

const SWING_LABEL = {
  aim: "Swing",
  power: "Set power",
  accuracy: "Hit the line",
};

function Controls() {
  const { phase } = game;
  if (phase !== "aim" && phase !== "power" && phase !== "accuracy") return null;
  const aiming = phase === "aim";
  const club = CLUBS[game.club];
  return (
    <div className="controls">
      <div className="club">
        <ClubIcon />
        <button
          aria-label="Longer club"
          disabled={!aiming}
          onClick={() => game.changeClub(-1)}
        >
          ▲
        </button>
        <div>
          <strong>{club.name}</strong>
          <span>
            {game.putting ? puttHint() : `${Math.round(game.reach)} yds carry`}
          </span>
        </div>
        <button
          aria-label="Shorter club"
          disabled={!aiming}
          onClick={() => game.changeClub(1)}
        >
          ▼
        </button>
      </div>
      <Meter />
      <div className="buttons">
        <button aria-label="Aim left" disabled={!aiming} {...holdToTurn(-1)}>
          ◀
        </button>
        <button
          className="swing"
          onPointerDown={() => game.press()}
          onClick={(event) => {
            // Keyboard and assistive tech clicks have no pointer press.
            if (event.detail === 0) game.press();
          }}
        >
          {SWING_LABEL[phase]}
        </button>
        <button aria-label="Aim right" disabled={!aiming} {...holdToTurn(1)}>
          ▶
        </button>
      </div>
      <div className="conditions">
        <div>
          <WindArrow />
          {game.windMph} mph
        </div>
        <div>
          {game.lie} <b>{game.lieQuality}%</b>
        </div>
      </div>
    </div>
  );
}

function useKeyboard() {
  useEffect(() => {
    const onDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      switch (event.code) {
        case "Space":
          if (!event.repeat) {
            if (game.phase === "done") game.playAgain();
            else game.press();
          }
          break;
        case "ArrowLeft":
          if (game.phase === "aim") game.turning = -1;
          break;
        case "ArrowRight":
          if (game.phase === "aim") game.turning = 1;
          break;
        case "ArrowUp":
          game.changeClub(-1);
          break;
        case "ArrowDown":
          game.changeClub(1);
          break;
        default:
          return;
      }
      event.preventDefault();
    };
    const onUp = (event: KeyboardEvent) => {
      if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
        game.turning = 0;
      }
      // Stops a focused button from also clicking on space.
      if (event.code === "Space") event.preventDefault();
    };
    const onBlur = () => {
      game.turning = 0;
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
}

function Hud() {
  useSyncExternalStore(game.subscribe, () => game.version);
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useKeyboard();
  const { phase } = game;

  if (phase === "title") {
    return (
      <main className="title">
        <a className="home" href="/">
          ◀ samechikson.com
        </a>
        <h1>
          One Hole
          <br />
          Golf
        </h1>
        <div className="title-foot">
          <button className="swing" onClick={() => game.press()}>
            Tee off
          </button>
          <ol>
            <li>Click to start your swing</li>
            <li>Click again to set the power</li>
            <li>Click on the red line for a straight shot</li>
          </ol>
          <p>
            Hole {HOLE.number}, {HOLE.place}
            <br />
            Par {HOLE.par}, {HOLE.yards} yards
          </p>
          <p className="keys">Keys: space to swing, arrows to aim and change club</p>
          {game.best && <p>Your best: {game.best}</p>}
        </div>
      </main>
    );
  }

  const toPin =
    phase === "done"
      ? "In the hole"
      : game.putting
        ? `${Math.max(1, Math.round(game.pinYards * 3))} ft`
        : `${Math.round(game.pinYards)} yds`;
  const shot = phase === "aim" ? game.strokes + 1 : Math.max(1, game.strokes);

  return (
    <div className="hud">
      <div className="top">
        <div className="bar">
          <div>
            <span>Hole {HOLE.number}</span>
            <span>Par {HOLE.par}</span>
          </div>
          <div>
            <span>{ordinal(shot)} shot</span>
            <span>{toPin}</span>
          </div>
        </div>
        <div className="side">
          <div className="bar right">
            <div>
              <span>{HOLE.place.split(",")[0]}</span>
            </div>
          </div>
          <CourseMap />
          <button
            className="mute"
            onClick={() => {
              sounds.toggleMute();
              refresh();
            }}
          >
            Sound {sounds.muted ? "off" : "on"}
          </button>
        </div>
      </div>

      <TargetTag />

      {(phase === "flight" || phase === "result") && (
        <div className="caption" role="status">
          {phase === "flight" ? game.lastShot : game.message}
        </div>
      )}

      {phase === "done" && (
        <div className="card" role="status">
          <h2>{game.message}</h2>
          <p>
            {game.strokes} {game.strokes === 1 ? "stroke" : "strokes"} on a par{" "}
            {HOLE.par}
          </p>
          {game.best && game.best < game.strokes && (
            <p>
              Your best: {game.best} ({scoreName(game.best).toLowerCase()})
            </p>
          )}
          <button className="swing" onClick={() => game.playAgain()}>
            Play again
          </button>
          <a href="/">Back to samechikson.com</a>
        </div>
      )}

      <Controls />
    </div>
  );
}

export default Hud;

import React, {
  useEffect,
  useReducer,
  useRef,
  useSyncExternalStore,
} from "react";
import BallDial from "./BallDial";
import DragPad from "./DragPad";
import { game, toPar } from "./game/Game";
import { HOLE } from "./game/course";
import { CLUBS, SHOTS, isWood } from "./game/clubs";
import { COURSES } from "./game/courses";
import { sounds } from "./game/sounds";
import { paintings } from "./scene/paint";
import { INK, RED } from "./scene/palette";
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
        <div
          className="meter-clean"
          style={{
            left: meterLeft(game.clean),
            right: `${100 - parseFloat(meterLeft(-game.clean))}%`,
          }}
        />
        <div className="meter-contact" style={{ left: meterLeft(0) }} />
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

const MAP_HEIGHT = 415; // pixels at most, shown at half that size

function CourseMap() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { map, bounds } = HOLE;
  const scale = Math.min(1.5, MAP_HEIGHT / (map.maxD - map.minD));
  const width = Math.round((map.maxX - map.minX) * scale);
  const height = Math.round((map.maxD - map.minD) * scale);
  useAnimationFrame(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const { course } = paintings();
    const perYard = course.width / (bounds.maxX - bounds.minX);
    context.drawImage(
      course,
      (map.minX - bounds.minX) * perYard,
      (bounds.maxD - map.maxD) * perYard,
      (map.maxX - map.minX) * perYard,
      (map.maxD - map.minD) * perYard,
      0,
      0,
      width,
      height
    );
    const at = (x: number, z: number): [number, number] => [
      (x - map.minX) * scale,
      (map.maxD + z) * scale,
    ];
    const dot = (x: number, z: number, size: number, color: string) => {
      const [px, py] = at(x, z);
      context.beginPath();
      context.arc(px, py, size, 0, Math.PI * 2);
      context.fillStyle = color;
      context.fill();
      context.strokeStyle = "#fff";
      context.stroke();
    };
    const { shotFrom, aim, reach, ball, cup } = game;
    context.lineWidth = 2;
    if (game.phase !== "flight" && game.phase !== "result") {
      context.strokeStyle = INK;
      context.beginPath();
      context.moveTo(...at(shotFrom.x, shotFrom.z));
      if (game.putting) {
        context.lineTo(
          ...at(
            shotFrom.x + Math.sin(aim) * reach,
            shotFrom.z - Math.cos(aim) * reach
          )
        );
      } else {
        game.flight.forEach(({ x, z }) => context.lineTo(...at(x, z)));
      }
      context.stroke();
    }
    dot(cup.x, cup.z, 5, INK);
    dot(ball.pos.x, ball.pos.z, 5, RED);
  });
  return (
    <canvas
      className="map"
      ref={canvas}
      width={width}
      height={height}
      style={{ width: width / 2 }}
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
      <path d="M10 1 17 18 10 14 3 18z" fill={INK} />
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
  const head = game.putting
    ? "M8 25h22v5H8z"
    : isWood(CLUBS[game.club])
      ? "M6 28c0-8 8-11 15-10 7 1 10 5 10 10z"
      : "M7 27 28 13c4 4 4 11 1 17H10c-3 0-4-2-3-3z";
  return (
    <svg viewBox="0 0 48 34" width="48" height="34" aria-hidden>
      <path d="m28 20 16-19" stroke={INK} strokeWidth="2.5" />
      <path d={head} fill={INK} />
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

const DRAG_LABEL = {
  aim: "Drag down from the circle",
  power: "Back, two, three",
  accuracy: "And through",
};

const PUTT_LABEL = { ...DRAG_LABEL, power: "Back" };

const MODES = [
  { mode: "click", name: "Click" },
  { mode: "drag", name: "Drag" },
] as const;

const HOW_TO = {
  click: [
    "Click to start your swing",
    "Click again to set the power",
    "Click on the red line for a straight shot",
  ],
  drag: [
    "Drag down from the circle, further for more power",
    "Swing back up to the circle, three times as fast",
    "For putts, take the same time down and up",
    "Loop left going down and right coming up to fade it, or the other way to draw it",
  ],
};

function Controls() {
  const { phase } = game;
  if (phase !== "aim" && phase !== "power" && phase !== "accuracy") return null;
  const aiming = phase === "aim";
  const dragging = game.swingMode === "drag";
  const club = CLUBS[game.club];
  return (
    <div className="controls">
      {!game.putting && (
        <div className="shot">
          {!dragging && <BallDial disabled={!aiming} />}
          <div className="shots" role="group" aria-label="Kind of shot">
            {game.shots.map((type) => (
              <button
                key={type}
                className={type === game.shotType ? "chosen" : ""}
                aria-pressed={type === game.shotType}
                disabled={!aiming}
                onClick={() => {
                  if (type !== game.shotType) game.toggleShot(type);
                }}
              >
                {SHOTS[type].name}
              </button>
            ))}
          </div>
        </div>
      )}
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
      {!dragging && <Meter />}
      <div className="buttons">
        <button aria-label="Aim left" disabled={!aiming} {...holdToTurn(-1)}>
          ◀
        </button>
        {dragging ? (
          <p className="drag-hint">{(game.putting ? PUTT_LABEL : DRAG_LABEL)[phase]}</p>
        ) : (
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
        )}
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

/** None, then all the way one way, then all the way the other. */
const nextStep = (value: number) => (value > 0 ? -1 : value < 0 ? 0 : 1);

function useKeyboard() {
  useEffect(() => {
    const onDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      switch (event.code) {
        case "Space":
          if (!event.repeat) {
            game.carryOn();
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
        case "KeyP":
          game.toggleShot("punch");
          break;
        case "KeyI":
          game.toggleShot("pitch");
          break;
        case "KeyC":
          game.toggleShot("chip");
          break;
        case "KeyF":
          game.toggleShot("flop");
          break;
        case "KeyS":
          game.strikeBall(nextStep(game.bend), game.spin);
          break;
        case "KeyB":
          game.strikeBall(game.bend, nextStep(game.spin));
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

/** The places to play, each with one or more courses. */
const CLUBHOUSES = [...new Set(COURSES.map(({ place }) => place))];

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);

function Scorecard() {
  const { strokes, par } = game.total;
  const nines = [
    { label: "Out", start: 0 },
    { label: "In", start: 9 },
  ];
  return (
    <>
      {nines.map(({ label, start }) => {
        const holes = game.layouts.slice(start, start + 9);
        if (holes.length === 0) return null; // a nine-hole course has no In
        const scores = game.scores.slice(start, start + 9);
        const played = scores.filter((score) => score !== null);
        return (
          <table className="scorecard" key={label}>
            <tbody>
              <tr>
                <th scope="row">Hole</th>
                {holes.map((hole) => (
                  <td key={hole.number}>{hole.number}</td>
                ))}
                <td>{label}</td>
              </tr>
              <tr>
                <th scope="row">Par</th>
                {holes.map((hole) => (
                  <td key={hole.number}>{hole.par}</td>
                ))}
                <td>{sum(holes.map((hole) => hole.par))}</td>
              </tr>
              <tr className="scores">
                <th scope="row">Score</th>
                {scores.map((score, i) => (
                  <td key={i}>{score ?? "–"}</td>
                ))}
                <td>{played.length > 0 ? sum(played as number[]) : "–"}</td>
              </tr>
            </tbody>
          </table>
        );
      })}
      <p>
        Total {strokes} ({toPar(strokes, par)})
      </p>
    </>
  );
}

function Hud() {
  useSyncExternalStore(game.subscribe, () => game.version);
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useKeyboard();
  const { phase, layouts } = game;

  if (phase === "title") {
    return (
      <main className="title">
        <a className="home" href="/">
          ◀ samechikson.com
        </a>
        <h1>
          {layouts.length > 9 ? "Eighteen" : "Nine"}
          <br />
          Hole Golf
        </h1>
        <div className="title-foot">
          {CLUBHOUSES.map((place) => (
            <div className="courses" role="group" aria-label={place} key={place}>
              <span>{place.split(",")[0]}</span>
              {COURSES.filter((course) => course.place === place).map((course) => {
                const chosen = course === (game.opening ?? game.course);
                return (
                  <button
                    key={course.id}
                    className={chosen ? "chosen" : ""}
                    aria-pressed={chosen}
                    onClick={() => {
                      if (!chosen) game.open(course);
                    }}
                  >
                    {course.name}
                  </button>
                );
              })}
            </div>
          ))}
          <button
            className="swing"
            disabled={game.opening !== null}
            onClick={() => game.press()}
          >
            Tee off
          </button>
          <div className="courses modes" role="group" aria-label="How to swing">
            <span>Swing</span>
            {MODES.map(({ mode, name }) => (
              <button
                key={mode}
                className={mode === game.swingMode ? "chosen" : ""}
                aria-pressed={mode === game.swingMode}
                onClick={() => game.setSwingMode(mode)}
              >
                {name}
              </button>
            ))}
          </div>
          <ol>
            {HOW_TO[game.swingMode].map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p role="status">
            {game.course.name}, {game.course.place}
            <br />
            {game.openFailed
              ? "That course didn't load. Try again."
              : `Par ${sum(layouts.map((hole) => hole.par))}, ${sum(layouts.map((hole) => hole.yards))} yards`}
          </p>
          <div className="start-on">
            <span>Or start on</span>
            {layouts.map((hole, i) => (
              <button
                key={hole.number}
                aria-label={`Start on hole ${hole.number}`}
                disabled={game.opening !== null}
                onClick={() => game.newRound(i)}
              >
                {hole.number}
              </button>
            ))}
          </div>
          <p className="keys">Keys: space to swing, arrows to aim and change club, S to shape it, B for spin, P to punch, I to pitch, C to chip, F to flop</p>
          {game.best && <p>Your best round: {game.best}</p>}
          <p className="credit">
            Elevation and trees:{" "}
            <a href="https://geodata.wallonie.be/id/a004e570-99d6-4fe5-b83d-49b774409278">
              Relief de la Wallonie 2021-2022
            </a>
            , © Service public de Wallonie (SPW),{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
            , adapted
          </p>
        </div>
      </main>
    );
  }

  if (phase === "loading") {
    const next = layouts[game.hole];
    return (
      <div className="loading" role="status">
        <h2>Hole {next.number}</h2>
        <p>
          Par {next.par}, {next.yards} yards
        </p>
      </div>
    );
  }

  const dragging = game.swingMode === "drag";
  const muteButton = (
    <button
      className="mute"
      onClick={() => {
        sounds.toggleMute();
        refresh();
      }}
    >
      Sound {sounds.muted ? "off" : "on"}
    </button>
  );
  const holed = phase === "holed" || phase === "done";
  const { strokes, par } = game.total;
  const toPin = holed
    ? "In the hole"
    : game.putting
        ? `${Math.max(1, Math.round(game.pinYards * 3))} ft`
        : `${Math.round(game.pinYards)} yds`;
  const waiting = phase === "aim" || phase === "tap";
  const shot = waiting ? game.strokes + 1 : Math.max(1, game.strokes);

  return (
    <div className={dragging ? "hud dragging" : "hud"}>
      <div className="top">
        <div className="card-side">
          <div className="bar">
            <div>
              <span>Hole {HOLE.number}</span>
              <span>Par {HOLE.par}</span>
              {par > 0 && <span>{toPar(strokes, par)}</span>}
            </div>
            <div>
              <span>{ordinal(shot)} shot</span>
              <span>{toPin}</span>
            </div>
          </div>
          {dragging && muteButton}
          {phase === "aim" && (
            <button
              className="mode"
              onClick={() =>
                game.setSwingMode(game.swingMode === "drag" ? "click" : "drag")
              }
            >
              Swing: {game.swingMode}
            </button>
          )}
        </div>
        <div className="side">
          <div className="bar right">
            <div>
              <span>{game.course.name}</span>
            </div>
          </div>
          <CourseMap />
          {dragging ? <DragPad /> : muteButton}
        </div>
      </div>

      <TargetTag />

      {(phase === "tap" || phase === "flight" || phase === "result") && (
        <div className="caption" role="status">
          {phase === "result" ? game.message : game.lastShot}
        </div>
      )}

      {holed && (
        <div className="card" role="status">
          <h2>{game.message}</h2>
          <Scorecard />
          {phase === "done" && game.best && <p>Your best round: {game.best}</p>}
          <button className="swing" onClick={() => game.carryOn()}>
            {phase === "done" ? "Play again" : "Next hole"}
          </button>
          {phase === "done" && <a href="/">Back to samechikson.com</a>}
        </div>
      )}

      <Controls />
    </div>
  );
}

export default Hud;

"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  ACTION,
  type Action,
  createMatch,
  formatSeed,
  nextCourseSeed,
  seedFromText,
  snapshotMatch,
  stepMatch,
  type MatchSnapshot,
} from "./core";
import { drawMatch } from "./renderer";

type Inputs = {
  humanJump: boolean;
  humanDuck: boolean;
  agentJump: boolean;
  agentDuck: boolean;
};

type Hud = {
  seed: string;
  tick: number;
  humanScore: number;
  agentScore: number;
  humanAlive: boolean;
  agentAlive: boolean;
  complete: boolean;
  winner?: MatchSnapshot["winner"];
};

function toHud(snapshot: MatchSnapshot): Hud {
  return {
    seed: formatSeed(snapshot.seed),
    tick: snapshot.tick,
    humanScore: snapshot.human.score,
    agentScore: snapshot.agent.score,
    humanAlive: snapshot.human.alive,
    agentAlive: snapshot.agent.alive,
    complete: snapshot.complete,
    winner: snapshot.winner,
  };
}

function laneAction(jump: boolean, duck: boolean): Action {
  if (jump) return ACTION.jump;
  if (duck) return ACTION.duck;
  return ACTION.none;
}

export function DinoArena({ initialSeed }: Readonly<{ initialSeed: number }>) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const matchRef = useRef(createMatch(initialSeed));
  const inputsRef = useRef<Inputs>({ humanJump: false, humanDuck: false, agentJump: false, agentDuck: false });
  const pausedRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [seedInput, setSeedInput] = useState(formatSeed(initialSeed));
  const [hud, setHud] = useState(() => toHud(snapshotMatch(createMatch(initialSeed))));

  const redraw = useCallback((snapshot: MatchSnapshot) => {
    if (canvasRef.current) drawMatch(canvasRef.current, snapshot);
  }, []);

  const resetMatch = useCallback((seed: number) => {
    matchRef.current = createMatch(seed);
    inputsRef.current = { humanJump: false, humanDuck: false, agentJump: false, agentDuck: false };
    const snapshot = snapshotMatch(matchRef.current);
    setSeedInput(formatSeed(seed));
    setHud(toHud(snapshot));
    redraw(snapshot);
  }, [redraw]);

  const togglePause = useCallback(() => {
    pausedRef.current = !pausedRef.current;
    setPaused(pausedRef.current);
  }, []);

  const restartSameCourse = useCallback(() => resetMatch(matchRef.current.seed), [resetMatch]);
  const chooseNewCourse = useCallback(() => resetMatch(nextCourseSeed(matchRef.current.seed)), [resetMatch]);

  useEffect(() => {
    let frameId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let lastHudTick = -1;

    const frame = (now: number) => {
      const elapsed = Math.min((now - lastTime) / 1_000, 0.12);
      lastTime = now;

      if (!pausedRef.current) {
        accumulator += elapsed;
        let steps = 0;
        while (accumulator >= 1 / 60 && steps < 8) {
          const inputs = inputsRef.current;
          const snapshot = stepMatch(matchRef.current, {
            human: laneAction(inputs.humanJump, inputs.humanDuck),
            agent: laneAction(inputs.agentJump, inputs.agentDuck),
          });
          inputs.humanJump = false;
          inputs.agentJump = false;
          accumulator -= 1 / 60;
          steps += 1;

          if (snapshot.tick % 6 === 0 || snapshot.complete) {
            lastHudTick = snapshot.tick;
            setHud(toHud(snapshot));
          }
        }
      }

      const snapshot = snapshotMatch(matchRef.current);
      redraw(snapshot);
      if (snapshot.tick !== lastHudTick && snapshot.complete) {
        lastHudTick = snapshot.tick;
        setHud(toHud(snapshot));
      }
      frameId = requestAnimationFrame(frame);
    };

    frameId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(frameId);
  }, [redraw]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return;
      const controlledKeys = ["Space", "ArrowUp", "ArrowDown", "KeyW", "KeyS", "KeyR", "KeyN", "KeyP"];
      if (controlledKeys.includes(event.code)) event.preventDefault();

      const inputs = inputsRef.current;
      if ((event.code === "Space" || event.code === "ArrowUp") && !event.repeat) inputs.humanJump = true;
      if (event.code === "ArrowDown") inputs.humanDuck = true;
      if (event.code === "KeyW" && !event.repeat) inputs.agentJump = true;
      if (event.code === "KeyS") inputs.agentDuck = true;
      if (event.code === "KeyR" && !event.repeat) restartSameCourse();
      if (event.code === "KeyN" && !event.repeat) chooseNewCourse();
      if (event.code === "KeyP" && !event.repeat) togglePause();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "ArrowDown") inputsRef.current.humanDuck = false;
      if (event.code === "KeyS") inputsRef.current.agentDuck = false;
    };
    window.addEventListener("keydown", onKeyDown, { passive: false });
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [chooseNewCourse, restartSameCourse, togglePause]);

  const applySeed = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    resetMatch(seedFromText(seedInput));
  };

  const resultText = !hud.complete
    ? "Race in progress"
    : hud.winner === "tie"
      ? "Draw"
      : hud.winner === "human"
        ? "You won"
        : "Agent lane won";

  return (
    <main className="arena-page">
      <header className="arena-header">
        <div>
          <p className="eyebrow">Deterministic runner lab</p>
          <h1 className="arena-title">Dino <span>Arena</span></h1>
        </div>
        <p className="tagline">One shared obstacle tape. Two independent runners. Human play now; a clean controller seam for future agent work.</p>
      </header>

      <section className="arena-shell" aria-label="Dino Arena game">
        <div className="control-strip">
          <form className="seed-form" onSubmit={applySeed}>
            <label className="micro-label" htmlFor="course-seed">Course seed</label>
            <input
              className="seed-input"
              id="course-seed"
              value={seedInput}
              onChange={(event) => setSeedInput(event.target.value)}
              spellCheck={false}
              aria-label="Course seed"
            />
            <button className="button" type="submit">Load</button>
          </form>
          <button className="button" type="button" onClick={restartSameCourse}>Restart <span aria-hidden="true">R</span></button>
          <button className="button" type="button" onClick={chooseNewCourse}>New course <span aria-hidden="true">N</span></button>
          <button className="button primary" type="button" onClick={togglePause}>{paused ? "Resume" : "Pause"} <span aria-hidden="true">P</span></button>
        </div>

        <div className="canvas-wrap">
          <canvas
            ref={canvasRef}
            className="arena-canvas"
            aria-label="Two runner lanes: human-controlled on the left, agent-ready on the right"
          />
        </div>

        <div className="below-game">
          <section className="info-panel" aria-labelledby="controls-heading">
            <p className="micro-label">Play controls</p>
            <h2 id="controls-heading">Race both lanes today.</h2>
            <p><span className="key">Space</span> / <span className="key">↑</span> jump and <span className="key">↓</span> duck in the human lane. The agent lane is deliberately manual for now: <span className="key">W</span> jumps and <span className="key">S</span> ducks. That makes the side-by-side race visible without quietly shipping an AI.</p>
            <p className="status-line">Seed <strong>{hud.seed}</strong> · tick <strong>{hud.tick}</strong> · {paused ? "paused" : resultText}</p>
          </section>

          <section className="info-panel" aria-labelledby="contract-heading">
            <p className="micro-label">Future agent contract</p>
            <h2 id="contract-heading">Ready for a controller, empty by design.</h2>
            <p className="agent-status">Human <strong>{hud.humanAlive ? `live / ${hud.humanScore}` : `out / ${hud.humanScore}`}</strong> · agent slot <strong>{hud.agentAlive ? `live / ${hud.agentScore}` : `out / ${hud.agentScore}`}</strong></p>
            <div className="contract-grid" aria-label="Training interface summary">
              <div><span>Reset</span><b>seeded</b></div>
              <div><span>Step</span><b>60 Hz</b></div>
              <div><span>Actions</span><b>3 discrete</b></div>
            </div>
          </section>
        </div>
      </section>

      <p className="footer-note">The game simulation is independent from rendering and browser timing. A future controller can consume deterministic observations and submit one of three actions per tick; this build intentionally includes no AI, trainer, or policy.</p>
    </main>
  );
}

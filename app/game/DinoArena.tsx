"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  AGENT_DEFINITIONS,
  AGENT_DIFFICULTIES,
  createAgent,
  getAgentDefinition,
  isAction,
  isAgentId,
  type AgentDefinition,
  type AgentId,
} from "./agents";
import {
  ACTION,
  type Action,
  createMatch,
  formatSeed,
  nextCourseSeed,
  observeLane,
  seedFromText,
  snapshotMatch,
  stepMatch,
  type MatchSnapshot,
} from "./core";
import { drawMatch } from "./renderer";

const DEFAULT_AGENT_ID: AgentId = "ttc-pilot";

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
  const clockRef = useRef({ lastTime: 0, accumulator: 0 });
  const [initialAgent] = useState(() => {
    const definition = getAgentDefinition(DEFAULT_AGENT_ID);
    const controller = createAgent(DEFAULT_AGENT_ID);
    controller.reset(initialSeed);
    return { definition, controller };
  });
  const agentRef = useRef(initialAgent.controller);
  const agentDefinitionRef = useRef<AgentDefinition>(initialAgent.definition);
  const [selectedAgentId, setSelectedAgentId] = useState<AgentId>(DEFAULT_AGENT_ID);
  const [paused, setPaused] = useState(false);
  const [seedInput, setSeedInput] = useState(formatSeed(initialSeed));
  const [hud, setHud] = useState(() => toHud(snapshotMatch(createMatch(initialSeed))));
  const selectedAgent = getAgentDefinition(selectedAgentId);

  const redraw = useCallback((snapshot: MatchSnapshot) => {
    if (!canvasRef.current) return;
    const definition = agentDefinitionRef.current;
    drawMatch(canvasRef.current, snapshot, {
      agentName: definition.name,
      agentDifficulty: definition.difficulty,
      manualAgent: definition.manual,
    });
  }, []);

  const resetMatch = useCallback((seed: number) => {
    matchRef.current = createMatch(seed);
    agentRef.current.reset(seed);
    inputsRef.current = { humanJump: false, humanDuck: false, agentJump: false, agentDuck: false };
    clockRef.current = { lastTime: performance.now(), accumulator: 0 };
    const snapshot = snapshotMatch(matchRef.current);
    setSeedInput(formatSeed(seed));
    setHud(toHud(snapshot));
    redraw(snapshot);
  }, [redraw]);

  const chooseAgent = useCallback((id: AgentId) => {
    const definition = getAgentDefinition(id);
    agentDefinitionRef.current = definition;
    agentRef.current = createAgent(id);
    setSelectedAgentId(id);
    resetMatch(matchRef.current.seed);
  }, [resetMatch]);

  const togglePause = useCallback(() => {
    pausedRef.current = !pausedRef.current;
    setPaused(pausedRef.current);
  }, []);

  const restartSameCourse = useCallback(() => resetMatch(matchRef.current.seed), [resetMatch]);
  const chooseNewCourse = useCallback(() => resetMatch(nextCourseSeed(matchRef.current.seed)), [resetMatch]);

  useEffect(() => {
    let frameId = 0;
    let lastHudTick = -1;
    clockRef.current.lastTime = performance.now();

    const frame = (now: number) => {
      const clock = clockRef.current;
      const elapsed = Math.min((now - clock.lastTime) / 1_000, 0.12);
      clock.lastTime = now;

      if (!pausedRef.current) {
        clock.accumulator += elapsed;
        let steps = 0;
        while (clock.accumulator >= 1 / 60 && steps < 8) {
          const inputs = inputsRef.current;
          const match = matchRef.current;
          const definition = agentDefinitionRef.current;
          const proposedAgentAction = definition.manual || !match.agent.alive
            ? laneAction(inputs.agentJump, inputs.agentDuck)
            : agentRef.current.nextAction(observeLane(match, match.agent));
          if (!isAction(proposedAgentAction)) {
            throw new Error(`${definition.name} returned an invalid action.`);
          }
          const snapshot = stepMatch(match, {
            human: laneAction(inputs.humanJump, inputs.humanDuck),
            agent: proposedAgentAction,
          });
          inputs.humanJump = false;
          inputs.agentJump = false;
          clock.accumulator -= 1 / 60;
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
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      const manualOpponent = agentDefinitionRef.current.manual;
      const controlledKeys = ["Space", "ArrowUp", "ArrowDown", "KeyR", "KeyN", "KeyP"];
      if (manualOpponent) controlledKeys.push("KeyW", "KeyS");
      if (controlledKeys.includes(event.code)) event.preventDefault();

      const inputs = inputsRef.current;
      if ((event.code === "Space" || event.code === "ArrowUp") && !event.repeat) inputs.humanJump = true;
      if (event.code === "ArrowDown") inputs.humanDuck = true;
      if (manualOpponent && event.code === "KeyW" && !event.repeat) inputs.agentJump = true;
      if (manualOpponent && event.code === "KeyS") inputs.agentDuck = true;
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
        : "Opponent won";

  return (
    <main className="arena-page">
      <header className="arena-header">
        <div>
          <p className="eyebrow">Deterministic runner lab</p>
          <h1 className="arena-title">Dino <span>Arena</span></h1>
        </div>
        <p className="tagline">One shared obstacle tape. Pick a local algorithmic opponent, then race the exact same course side by side.</p>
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
          <label className="agent-picker" htmlFor="opponent-select">
            <span className="micro-label">Opponent</span>
            <select
              className="agent-select"
              id="opponent-select"
              value={selectedAgentId}
              onChange={(event) => {
                if (isAgentId(event.target.value)) chooseAgent(event.target.value);
              }}
            >
              {AGENT_DIFFICULTIES.map((difficulty) => (
                <optgroup key={difficulty} label={difficulty}>
                  {AGENT_DEFINITIONS.filter((agent) => agent.difficulty === difficulty).map((agent) => (
                    <option key={agent.id} value={agent.id}>{agent.name} — {agent.algorithm}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <button className="button" type="button" onClick={restartSameCourse}>Restart <span aria-hidden="true">R</span></button>
          <button className="button" type="button" onClick={chooseNewCourse}>New course <span aria-hidden="true">N</span></button>
          <button className="button primary" type="button" onClick={togglePause}>{paused ? "Resume" : "Pause"} <span aria-hidden="true">P</span></button>
        </div>

        <div className="canvas-wrap">
          <canvas
            ref={canvasRef}
            className="arena-canvas"
            aria-label="Two runner lanes: human-controlled on the left and the selected deterministic opponent on the right"
          />
        </div>

        <div className="below-game">
          <section className="info-panel" aria-labelledby="controls-heading">
            <p className="micro-label">Play controls</p>
            <h2 id="controls-heading">Race {selectedAgent.name}.</h2>
            <p><span className="key">Space</span> / <span className="key">↑</span> jump and <span className="key">↓</span> duck in your lane. Low birds now require a duck; cacti require a jump; high birds are safe while standing. Select <strong>Manual Sparring</strong> to control the opponent with <span className="key">W</span> and <span className="key">S</span>.</p>
            <p className="status-line">Seed <strong>{hud.seed}</strong> · tick <strong>{hud.tick}</strong> · {paused ? "paused" : resultText}</p>
          </section>

          <section className="info-panel" aria-labelledby="opponent-heading">
            <p className="micro-label">Selected opponent</p>
            <h2 id="opponent-heading"><span className={`difficulty-badge difficulty-${selectedAgent.difficulty.toLowerCase()}`}>{selectedAgent.difficulty}</span> {selectedAgent.name}</h2>
            <p className="agent-status"><strong>{selectedAgent.algorithm}</strong> · sensor scope: <strong>{selectedAgent.sensorScope}</strong></p>
            <p>{selectedAgent.description}</p>
            <div className="contract-grid" aria-label="Opponent status">
              <div><span>You</span><b>{hud.humanAlive ? `live / ${hud.humanScore}` : `out / ${hud.humanScore}`}</b></div>
              <div><span>Opponent</span><b>{hud.agentAlive ? `live / ${hud.agentScore}` : `out / ${hud.agentScore}`}</b></div>
              <div><span>Course</span><b>{hud.complete ? "complete" : "live"}</b></div>
            </div>
          </section>
        </div>

        <section className="agent-roster" aria-labelledby="roster-heading">
          <div className="roster-heading">
            <div>
              <p className="micro-label">Opponent roster</p>
              <h2 id="roster-heading">Algorithms grouped by difficulty</h2>
            </div>
            <p>Changing an opponent restarts the same seed for a fair comparison.</p>
          </div>
          <div className="difficulty-groups">
            {AGENT_DIFFICULTIES.map((difficulty) => {
              const group = AGENT_DEFINITIONS.filter((agent) => agent.difficulty === difficulty);
              return (
                <section className="difficulty-group" key={difficulty} aria-label={`${difficulty} opponents`}>
                  <p className="micro-label">{difficulty}</p>
                  {group.map((agent) => (
                    <button
                      className={`agent-card${agent.id === selectedAgentId ? " selected" : ""}`}
                      key={agent.id}
                      type="button"
                      aria-pressed={agent.id === selectedAgentId}
                      onClick={() => chooseAgent(agent.id)}
                    >
                      <span>{agent.name}</span>
                      <b>{agent.algorithm}</b>
                      <small>{agent.sensorScope}</small>
                    </button>
                  ))}
                </section>
              );
            })}
          </div>
        </section>
      </section>

      <p className="footer-note">Every opponent is a local deterministic algorithm—no remote model, training loop, or hidden randomness. The shared seeded tape and fixed 60 Hz simulation make each matchup reproducible.</p>
    </main>
  );
}

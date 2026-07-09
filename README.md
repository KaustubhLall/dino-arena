# Dino Arena

An original, deterministic browser runner for human-vs-agent experiments.

![Dino Arena social card](public/og.png)

## Play

```bash
npm install
npm run dev
```

Open `http://localhost:3000`, choose an opponent from the grouped roster, and race the same seeded course side by side.

- **Human lane:** `Space` / `Up` jumps; `Down` ducks.
- **Opponent lane:** the selected deterministic controller acts automatically.
- **Manual Sparring:** select it from Practice to use `W` to jump and `S` to duck in the opponent lane.
- **Match controls:** `R` restarts the exact course, `N` produces a new deterministic seed, and `P` pauses.

Rules are explicit: cacti need a jump, low birds need a duck, and high birds are safe while standing. A course ends once its final obstacle has safely passed the runners.

## Opponent roster

The browser UI groups agents by how difficult they are to beat. All are local, deterministic algorithms—there is no hosted model, training loop, or hidden randomness.

| Group | Opponent | Algorithm | Sensor scope |
| --- | --- | --- | --- |
| Practice | Manual Sparring | Keyboard passthrough | Manual |
| Easy | Clockwork Hopper | Open-loop cadence | None |
| Easy | Late Reflex | Fixed-distance threshold | Nearest obstacle |
| Easy | TTC Pilot | Sampled time-to-collision heuristic | Nearest obstacle |
| Medium | FSM Sentinel | Approach / commit / recover state machine | Nearest obstacle |
| Hard | Arc Analyst | Analytical ballistic solver | Nearest obstacle |
| Hard | Horizon Scout | Bounded model-predictive rollout | Three visible obstacles |
| Expert | Course Cartographer | Full-course model-predictive rollout | Full seeded course |

The Expert label is intentionally transparent: Course Cartographer rebuilds the known deterministic tape from the match seed, while the other controllers only see the sensor scope shown above.

## Reproducible evaluation

```bash
npm run bench:agents
```

The benchmark uses nine fixed seeds and reports median normalized course progress, clear rate, and median ticks. It runs the same headless simulation that powers the browser game, so scores are independent of frame rate or rendering.

## Training-ready simulation

The core in [`app/game/core.ts`](app/game/core.ts) does not depend on React, Canvas, the DOM, wall-clock time, or `Math.random`.

- `createMatch(seed)` creates one immutable obstacle tape shared by both lanes.
- `stepMatch(match, { human, agent })` advances exactly one 60 Hz tick.
- `observeLane(match, lane)` returns a fixed 23-value observation vector.
- `visibleObstacles(observation)` decodes the three agent-facing obstacle slots.
- `DinoEnvironment` exposes a small `reset(seed)` / `step(action)` / `serialize()` adapter for future headless work.
- `AgentActionSource` is the narrow controller seam used by the roster.

The course generator maintains a recovery gap above maximum jump travel, so controller quality—not impossible late-game obstacle clusters—sets the matchup difficulty.

## Validation

```bash
npm run lint
npm test
npm run build
```

Tests cover seeded determinism, course terminal behavior, duck geometry, controller replay determinism, state isolation, agent registry integrity, and collision edge behavior.

## Stack

- TypeScript + Vinext/Vite for a fast browser shell
- A single DPR-aware Canvas 2D renderer for the hot path
- Pure deterministic simulation and fixed 60 Hz stepping
- MIT license

The game uses original procedural Canvas art and is inspired by the broad runner-game genre. It is not affiliated with Chrome or Google.

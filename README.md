# Dino Arena

An original, deterministic browser runner for human-vs-agent experiments.

![Dino Arena social card](public/og.png)

## Play

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

- **Human lane:** `Space` / `Up` jumps and `Down` ducks.
- **Agent lane:** `W` jumps and `S` ducks. These are intentional manual test controls; there is no AI in this repository.
- **Match controls:** `R` restarts the identical course, `N` produces a new deterministic seed, and `P` pauses.

## Why this is training-ready

The simulation core in [`app/game/core.ts`](app/game/core.ts) does not depend on React, Canvas, the DOM, wall-clock time, or `Math.random`.

- `createMatch(seed)` creates one immutable obstacle tape shared by both lanes.
- `stepMatch(match, { human, agent })` advances exactly one 60 Hz tick.
- `observeLane(match, lane)` returns a fixed 23-value observation vector.
- `DinoEnvironment` exposes a small `reset(seed)` / `step(action)` / `serialize()` adapter for future headless work.
- `AgentActionSource` is an interface only. No policy, trainer, network request, or heuristic is implemented.

The shared tape makes comparison fair: a runner dying never changes the other lane's future obstacles.

## Validation

```bash
npm run lint
npm test
npm run build
```

The core tests cover seeded determinism, reset reproducibility, tape variation, lane isolation, observation shape, and collision edge behavior.

## Stack

- TypeScript + Vinext/Vite for a fast browser shell
- A single DPR-aware Canvas 2D renderer for the hot path
- Pure deterministic simulation and fixed 60 Hz stepping
- MIT license

The game uses original procedural Canvas art and is inspired by the broad runner-game genre. It is not affiliated with Chrome or Google.

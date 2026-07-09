import {
  ACTION,
  OBSERVATION_LAYOUT,
  TICK_SECONDS,
  WORLD,
  type Action,
  type AgentActionSource,
  type CourseEvent,
  courseFinishScroll,
  createCourse,
  type Observation,
  speedAtTick,
  type VisibleObstacle,
  visibleObstacles,
} from "./core.ts";

export const AGENT_DIFFICULTIES = ["Practice", "Easy", "Medium", "Hard", "Expert"] as const;
export type AgentDifficulty = (typeof AGENT_DIFFICULTIES)[number];

export const AGENT_IDS = [
  "manual-sparring",
  "clockwork-hopper",
  "late-reflex",
  "ttc-pilot",
  "fsm-sentinel",
  "arc-analyst",
  "horizon-scout",
  "course-cartographer",
] as const;

export type AgentId = (typeof AGENT_IDS)[number];
export type SensorScope = "manual" | "none" | "nearest" | "three-visible" | "full-course";

export interface AgentDefinition {
  readonly id: AgentId;
  readonly name: string;
  readonly difficulty: AgentDifficulty;
  readonly algorithm: string;
  readonly sensorScope: SensorScope;
  readonly description: string;
  readonly manual: boolean;
  readonly create: () => AgentActionSource;
}

interface PlannerRunner {
  y: number;
  velocity: number;
  grounded: boolean;
  ducking: boolean;
}

interface SimObstacle extends VisibleObstacle {
  x: number;
}

function upcoming(observation: Observation): VisibleObstacle | undefined {
  return visibleObstacles(observation).find((obstacle) => obstacle.distance + obstacle.width >= -WORLD.runnerWidth);
}

function observedSpeed(observation: Observation): number {
  return observation.values[OBSERVATION_LAYOUT.speed] * 472;
}

function observedRunner(observation: Observation): PlannerRunner {
  return {
    y: observation.values[OBSERVATION_LAYOUT.runnerY] * WORLD.groundY,
    velocity: observation.values[OBSERVATION_LAYOUT.runnerVelocity] * WORLD.jumpVelocity,
    grounded: observation.values[OBSERVATION_LAYOUT.grounded] === 1,
    ducking: observation.values[OBSERVATION_LAYOUT.ducking] === 1,
  };
}

function isCactus(obstacle: VisibleObstacle): boolean {
  return obstacle.kind === "cactus-small" || obstacle.kind === "cactus-large";
}

function inDuckWindow(obstacle: VisibleObstacle, lead: number): boolean {
  return obstacle.distance <= lead && obstacle.distance + obstacle.width >= -WORLD.runnerWidth;
}

function timeToCollision(obstacle: VisibleObstacle, speed: number): number {
  return (obstacle.distance - WORLD.runnerWidth) / Math.max(speed, 1);
}

function jumpWindow(obstacle: VisibleObstacle): readonly [number, number] {
  const obstacleTop = obstacle.bottom - obstacle.height;
  const a = WORLD.gravity / 2;
  const b = WORLD.jumpVelocity;
  const c = WORLD.groundY - obstacleTop;
  const discriminant = b * b - 4 * a * c;
  if (discriminant <= 0) return [0, 0];
  const root = Math.sqrt(discriminant);
  return [(-b - root) / (2 * a), (-b + root) / (2 * a)];
}

function flightAction(runner: PlannerRunner, obstacle: VisibleObstacle | undefined, speed: number): Action {
  if (!obstacle) return ACTION.none;
  if (obstacle.kind === "bird-high") return ACTION.none;
  if (obstacle.kind === "bird-low") return inDuckWindow(obstacle, Math.max(78, speed * 0.22)) ? ACTION.duck : ACTION.none;
  if (!runner.grounded || !isCactus(obstacle)) return ACTION.none;

  const [earliestSafeTime] = jumpWindow(obstacle);
  const collisionTime = timeToCollision(obstacle, speed);
  const idealLaunchTime = obstacle.height > 40 ? 0.34 : 0.3;

  if (collisionTime <= earliestSafeTime) return ACTION.jump;
  return collisionTime <= idealLaunchTime ? ACTION.jump : ACTION.none;
}

class ManualSparringAgent implements AgentActionSource {
  reset(): void {}

  nextAction(): Action {
    return ACTION.none;
  }
}

class ClockworkHopperAgent implements AgentActionSource {
  private phase = 0;

  reset(seed: number): void {
    this.phase = ((seed ^ 0x421f9a7d) >>> 0) % 61;
  }

  nextAction(observation: Observation): Action {
    const grounded = observation.values[OBSERVATION_LAYOUT.grounded] === 1;
    return grounded && (observation.tick + this.phase) % 61 === 0 ? ACTION.jump : ACTION.none;
  }
}

class LateReflexAgent implements AgentActionSource {
  reset(): void {}

  nextAction(observation: Observation): Action {
    const obstacle = upcoming(observation);
    const grounded = observation.values[OBSERVATION_LAYOUT.grounded] === 1;
    if (!obstacle || !grounded || obstacle.kind === "bird-high") return ACTION.none;
    if (obstacle.kind === "bird-low") return inDuckWindow(obstacle, 44) ? ACTION.duck : ACTION.none;
    return obstacle.distance <= 54 ? ACTION.jump : ACTION.none;
  }
}

class TtcPilotAgent implements AgentActionSource {
  private nextSampleTick = 0;

  reset(seed: number): void {
    this.nextSampleTick = ((seed ^ 0x59f37a1b) >>> 0) % 8;
  }

  nextAction(observation: Observation): Action {
    if (observation.tick < this.nextSampleTick) return ACTION.none;
    this.nextSampleTick = observation.tick + 8;
    const obstacle = upcoming(observation);
    const runner = observedRunner(observation);
    if (!obstacle || obstacle.kind === "bird-high") return ACTION.none;
    const speed = observedSpeed(observation);
    if (obstacle.kind === "bird-low") return inDuckWindow(obstacle, Math.max(72, speed * 0.19)) ? ACTION.duck : ACTION.none;
    if (!runner.grounded) return ACTION.none;
    return timeToCollision(obstacle, speed) <= 0.24 ? ACTION.jump : ACTION.none;
  }
}

class FsmSentinelAgent implements AgentActionSource {
  private state: "approach" | "duck" | "recover" = "approach";
  private recoveryUntil = 0;
  private nextSampleTick = 0;

  reset(seed: number): void {
    this.state = "approach";
    this.recoveryUntil = 0;
    this.nextSampleTick = ((seed ^ 0x1e9d57c3) >>> 0) % 10;
  }

  nextAction(observation: Observation): Action {
    const obstacle = upcoming(observation);
    const runner = observedRunner(observation);
    const speed = observedSpeed(observation);

    if (!obstacle) {
      this.state = "approach";
      return ACTION.none;
    }
    if (this.state !== "duck" && observation.tick < this.nextSampleTick) return ACTION.none;
    this.nextSampleTick = observation.tick + 10;
    if (obstacle.kind === "bird-high") return ACTION.none;

    if (obstacle.kind === "bird-low") {
      if (inDuckWindow(obstacle, Math.max(92, speed * 0.25))) {
        this.state = "duck";
        return ACTION.duck;
      }
      if (this.state === "duck") this.state = "recover";
      return ACTION.none;
    }

    if (!runner.grounded || observation.tick < this.recoveryUntil) return ACTION.none;
    const collisionTime = timeToCollision(obstacle, speed);
    const lead = obstacle.height > 40 ? 0.23 : 0.19;
    if (collisionTime <= lead) {
      this.state = "recover";
      this.recoveryUntil = observation.tick + 12;
      return ACTION.jump;
    }
    this.state = "approach";
    return ACTION.none;
  }
}

class ArcAnalystAgent implements AgentActionSource {
  reset(): void {}

  nextAction(observation: Observation): Action {
    return flightAction(observedRunner(observation), upcoming(observation), observedSpeed(observation));
  }
}

function toSimObstacles(obstacles: readonly VisibleObstacle[]): SimObstacle[] {
  return obstacles.map((obstacle) => ({ ...obstacle, x: WORLD.runnerX + obstacle.distance }));
}

function relevantSimObstacle(obstacles: readonly SimObstacle[]): SimObstacle | undefined {
  return obstacles.find((obstacle) => obstacle.x + obstacle.width >= WORLD.runnerX - WORLD.runnerWidth);
}

function simObstacleAsVisible(obstacle: SimObstacle): VisibleObstacle {
  return { ...obstacle, distance: obstacle.x - WORLD.runnerX };
}

function updateSimRunner(runner: PlannerRunner, action: Action): void {
  if (action === ACTION.jump && runner.grounded) {
    runner.velocity = WORLD.jumpVelocity;
    runner.grounded = false;
    runner.ducking = false;
  } else {
    runner.ducking = action === ACTION.duck && runner.grounded;
  }

  if (!runner.grounded) {
    runner.velocity += WORLD.gravity * TICK_SECONDS;
    runner.y += runner.velocity * TICK_SECONDS;
    if (runner.y >= WORLD.groundY) {
      runner.y = WORLD.groundY;
      runner.velocity = 0;
      runner.grounded = true;
    }
  }
}

function simCollides(runner: PlannerRunner, obstacle: SimObstacle): boolean {
  const runnerHeight = runner.ducking ? WORLD.duckHeight : WORLD.runnerHeight;
  const runnerTop = runner.y - runnerHeight;
  const obstacleTop = obstacle.bottom - obstacle.height;
  return (
    WORLD.runnerX < obstacle.x + obstacle.width &&
    WORLD.runnerX + WORLD.runnerWidth > obstacle.x &&
    runnerTop < obstacle.bottom &&
    runner.y > obstacleTop
  );
}

function rolloutScore(initial: PlannerRunner, initialAction: Action, input: readonly VisibleObstacle[], speed: number, horizon: number): number {
  const runner: PlannerRunner = { ...initial };
  const obstacles = toSimObstacles(input);

  for (let tick = 0; tick < horizon; tick += 1) {
    const obstacle = relevantSimObstacle(obstacles);
    const action = tick === 0 ? initialAction : flightAction(runner, obstacle && simObstacleAsVisible(obstacle), speed);
    for (const event of obstacles) event.x -= speed * TICK_SECONDS;
    updateSimRunner(runner, action);
    if (obstacles.some((event) => simCollides(runner, event))) return tick;
  }

  const next = relevantSimObstacle(obstacles);
  const clearance = next ? Math.min(Math.max(next.x - WORLD.runnerX, 0), WORLD.viewportWidth) / WORLD.viewportWidth : 1;
  return horizon + clearance;
}

function rolloutAction(observation: Observation, obstacles: readonly VisibleObstacle[], horizon: number): Action {
  const runner = observedRunner(observation);
  const speed = observedSpeed(observation);
  const candidates: readonly Action[] = [ACTION.none, ACTION.duck, ACTION.jump];
  let bestAction = ACTION.none;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const candidate of candidates) {
    const score = rolloutScore(runner, candidate, obstacles, speed, horizon);
    if (score > bestScore) {
      bestScore = score;
      bestAction = candidate;
    }
  }

  return bestAction;
}

class HorizonScoutAgent implements AgentActionSource {
  reset(): void {}

  nextAction(observation: Observation): Action {
    return rolloutAction(observation, visibleObstacles(observation), 78);
  }
}

class CourseCartographerAgent implements AgentActionSource {
  private course: readonly CourseEvent[] = [];
  private scrollByTick: number[] = [0];

  reset(seed: number): void {
    this.course = createCourse(seed);
    this.scrollByTick = [0];
    const finish = courseFinishScroll(this.course);
    let scroll = 0;

    for (let tick = 1; tick < 20_000 && scroll < finish; tick += 1) {
      scroll += speedAtTick(tick) * TICK_SECONDS;
      this.scrollByTick.push(scroll);
    }
  }

  nextAction(observation: Observation): Action {
    const scroll = this.scrollByTick[observation.tick] ?? this.scrollByTick[this.scrollByTick.length - 1] ?? 0;
    const fullHorizon = this.course
      .filter((event) => event.worldX - scroll + event.width >= WORLD.runnerX - WORLD.runnerWidth)
      .slice(0, 6)
      .map((event) => ({
        kind: event.kind,
        distance: event.worldX - scroll - WORLD.runnerX,
        width: event.width,
        height: event.height,
        bottom: event.bottom,
      }));
    return rolloutAction(observation, fullHorizon, 120);
  }
}

export const AGENT_DEFINITIONS: readonly AgentDefinition[] = [
  {
    id: "manual-sparring",
    name: "Manual Sparring",
    difficulty: "Practice",
    algorithm: "Keyboard passthrough",
    sensorScope: "manual",
    description: "Use W/S to test the opponent lane yourself.",
    manual: true,
    create: () => new ManualSparringAgent(),
  },
  {
    id: "clockwork-hopper",
    name: "Clockwork Hopper",
    difficulty: "Easy",
    algorithm: "Open-loop cadence",
    sensorScope: "none",
    description: "Jumps on a seed-derived rhythm and never looks at obstacles.",
    manual: false,
    create: () => new ClockworkHopperAgent(),
  },
  {
    id: "late-reflex",
    name: "Late Reflex",
    difficulty: "Easy",
    algorithm: "Fixed-distance threshold",
    sensorScope: "nearest",
    description: "Sees only the next obstacle and reacts with a deliberately late pixel trigger.",
    manual: false,
    create: () => new LateReflexAgent(),
  },
  {
    id: "ttc-pilot",
    name: "TTC Pilot",
    difficulty: "Easy",
    algorithm: "Time-to-collision heuristic",
    sensorScope: "nearest",
    description: "Samples a speed-aware deadline infrequently, so its coarse reaction window is still beatable.",
    manual: false,
    create: () => new TtcPilotAgent(),
  },
  {
    id: "fsm-sentinel",
    name: "FSM Sentinel",
    difficulty: "Medium",
    algorithm: "Approach / commit / recover state machine",
    sensorScope: "nearest",
    description: "Carries a small recovery state, so close hazards expose its hand-authored limits.",
    manual: false,
    create: () => new FsmSentinelAgent(),
  },
  {
    id: "arc-analyst",
    name: "Arc Analyst",
    difficulty: "Hard",
    algorithm: "Analytical ballistic solver",
    sensorScope: "nearest",
    description: "Calculates the latest safe launch window from the exact jump arc.",
    manual: false,
    create: () => new ArcAnalystAgent(),
  },
  {
    id: "horizon-scout",
    name: "Horizon Scout",
    difficulty: "Hard",
    algorithm: "Bounded model-predictive rollout",
    sensorScope: "three-visible",
    description: "Rolls out the three visible hazards for 78 ticks, then replans every frame.",
    manual: false,
    create: () => new HorizonScoutAgent(),
  },
  {
    id: "course-cartographer",
    name: "Course Cartographer",
    difficulty: "Expert",
    algorithm: "Full-course model-predictive rollout",
    sensorScope: "full-course",
    description: "Reconstructs the seeded obstacle tape and plans over a longer six-hazard horizon.",
    manual: false,
    create: () => new CourseCartographerAgent(),
  },
];

export function getAgentDefinition(id: AgentId): AgentDefinition {
  const definition = AGENT_DEFINITIONS.find((candidate) => candidate.id === id);
  if (!definition) throw new Error(`Unknown agent: ${id}`);
  return definition;
}

export function createAgent(id: AgentId): AgentActionSource {
  return getAgentDefinition(id).create();
}

export function isAgentId(value: string): value is AgentId {
  return (AGENT_IDS as readonly string[]).includes(value);
}

export function isAction(value: unknown): value is Action {
  return value === ACTION.none || value === ACTION.jump || value === ACTION.duck;
}

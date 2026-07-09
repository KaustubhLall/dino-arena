export const TICK_RATE = 60;
export const TICK_SECONDS = 1 / TICK_RATE;

export const ACTION = {
  none: 0,
  jump: 1,
  duck: 2,
} as const;

export type Action = (typeof ACTION)[keyof typeof ACTION];
export type ObstacleKind = "cactus-small" | "cactus-large" | "bird-low" | "bird-high";

export const WORLD = {
  viewportWidth: 480,
  viewportHeight: 250,
  groundY: 202,
  runnerX: 72,
  runnerWidth: 27,
  runnerHeight: 42,
  duckHeight: 25,
  gravity: 1_900,
  jumpVelocity: -715,
} as const;

export interface CourseEvent {
  readonly id: number;
  readonly kind: ObstacleKind;
  readonly worldX: number;
  readonly width: number;
  readonly height: number;
  readonly bottom: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface LaneState {
  y: number;
  velocity: number;
  grounded: boolean;
  ducking: boolean;
  alive: boolean;
  score: number;
  collision?: ObstacleKind;
}

export interface LaneSnapshot extends Readonly<LaneState> {
  readonly hitbox: Rect;
}

export interface MatchState {
  readonly seed: number;
  tick: number;
  scroll: number;
  speed: number;
  readonly course: readonly CourseEvent[];
  human: LaneState;
  agent: LaneState;
}

export interface MatchSnapshot {
  readonly seed: number;
  readonly tick: number;
  readonly scroll: number;
  readonly speed: number;
  readonly course: readonly CourseEvent[];
  readonly human: LaneSnapshot;
  readonly agent: LaneSnapshot;
  readonly complete: boolean;
  readonly winner: "human" | "agent" | "tie" | undefined;
}

export interface Observation {
  readonly seed: number;
  readonly tick: number;
  readonly values: readonly number[];
}

export interface Transition {
  readonly observation: Observation;
  readonly reward: number;
  readonly terminated: boolean;
  readonly truncated: false;
  readonly info: {
    readonly tick: number;
    readonly score: number;
    readonly collision?: ObstacleKind;
  };
}

/**
 * The only future-agent contract in this project. No implementation, policy,
 * model, heuristic, network call, or training loop is shipped here.
 */
export interface AgentActionSource {
  reset(seed: number): void;
  nextAction(observation: Observation): Action;
}

class SeededRng {
  private state: number;

  constructor(seed: number) {
    this.state = normalizeSeed(seed);
  }

  next(): number {
    let value = (this.state += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  }

  int(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }
}

export function normalizeSeed(seed: number): number {
  const value = Number.isFinite(seed) ? Math.floor(seed) >>> 0 : 0;
  return value === 0 ? 0x1f12c51d : value;
}

export function seedFromText(value: string): number {
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return normalizeSeed(Number(trimmed));

  let hash = 2_166_136_261;
  for (let index = 0; index < trimmed.length; index += 1) {
    hash ^= trimmed.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return normalizeSeed(hash);
}

export function formatSeed(seed: number): string {
  return normalizeSeed(seed).toString(36).toUpperCase();
}

export function nextCourseSeed(seed: number): number {
  const rng = new SeededRng(seed ^ 0xa511e9b3);
  return normalizeSeed(Math.floor(rng.next() * 4_294_967_295));
}

function obstacleSpec(kind: ObstacleKind): Omit<CourseEvent, "id" | "worldX" | "kind"> {
  switch (kind) {
    case "cactus-small":
      return { width: 18, height: 31, bottom: WORLD.groundY };
    case "cactus-large":
      return { width: 24, height: 47, bottom: WORLD.groundY };
    case "bird-low":
      return { width: 31, height: 18, bottom: 183 };
    case "bird-high":
      return { width: 31, height: 18, bottom: 153 };
  }
}

function pickObstacle(rng: SeededRng, distance: number): ObstacleKind {
  const roll = rng.next();
  if (distance > 1_700 && roll > 0.78) return roll > 0.9 ? "bird-high" : "bird-low";
  return roll > 0.52 ? "cactus-large" : "cactus-small";
}

/**
 * A course is immutable and shared by both lanes. It is generated once from a
 * seed, so a fallen runner never changes the other runner's obstacle timeline.
 */
export function createCourse(seed: number, eventCount = 96): readonly CourseEvent[] {
  const rng = new SeededRng(seed);
  const course: CourseEvent[] = [];
  let worldX = 510 + rng.int(0, 90);

  for (let index = 0; index < eventCount; index += 1) {
    const kind = pickObstacle(rng, worldX);
    const spec = obstacleSpec(kind);
    course.push({ id: index, kind, worldX, ...spec });
    const pacing = Math.min(index * 2.2, 105);
    worldX += rng.int(265, 430) - pacing;
  }

  return course;
}

function createLane(): LaneState {
  return {
    y: WORLD.groundY,
    velocity: 0,
    grounded: true,
    ducking: false,
    alive: true,
    score: 0,
  };
}

export function createMatch(seed: number): MatchState {
  const normalizedSeed = normalizeSeed(seed);
  return {
    seed: normalizedSeed,
    tick: 0,
    scroll: 0,
    speed: 278,
    course: createCourse(normalizedSeed),
    human: createLane(),
    agent: createLane(),
  };
}

export function speedAtTick(tick: number): number {
  return Math.min(278 + tick * 0.095, 472);
}

export function hitboxForLane(lane: Pick<LaneState, "y" | "ducking">): Rect {
  const height = lane.ducking ? WORLD.duckHeight : WORLD.runnerHeight;
  return {
    x: WORLD.runnerX,
    y: lane.y - height,
    width: WORLD.runnerWidth,
    height,
  };
}

export function obstacleRect(event: CourseEvent, scroll: number): Rect {
  return {
    x: event.worldX - scroll,
    y: event.bottom - event.height,
    width: event.width,
    height: event.height,
  };
}

export function aabbOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function updateLanePhysics(lane: LaneState, action: Action): void {
  if (!lane.alive) return;

  if (action === ACTION.jump && lane.grounded) {
    lane.velocity = WORLD.jumpVelocity;
    lane.grounded = false;
    lane.ducking = false;
  } else {
    lane.ducking = action === ACTION.duck && lane.grounded;
  }

  if (!lane.grounded) {
    lane.velocity += WORLD.gravity * TICK_SECONDS;
    lane.y += lane.velocity * TICK_SECONDS;
    if (lane.y >= WORLD.groundY) {
      lane.y = WORLD.groundY;
      lane.velocity = 0;
      lane.grounded = true;
    }
  }
}

function checkLaneCollision(lane: LaneState, course: readonly CourseEvent[], scroll: number): void {
  if (!lane.alive) return;

  const runner = hitboxForLane(lane);
  for (const event of course) {
    const x = event.worldX - scroll;
    if (x > WORLD.runnerX + WORLD.runnerWidth + 2) break;
    if (x + event.width < WORLD.runnerX - 2) continue;
    if (aabbOverlap(runner, obstacleRect(event, scroll))) {
      lane.alive = false;
      lane.ducking = false;
      lane.collision = event.kind;
      return;
    }
  }
}

function updateLaneScore(lane: LaneState, scroll: number): void {
  if (lane.alive) lane.score = Math.floor(scroll * 0.25);
}

function copyLane(lane: LaneState): LaneSnapshot {
  return { ...lane, hitbox: hitboxForLane(lane) };
}

export function snapshotMatch(match: MatchState): MatchSnapshot {
  const human = copyLane(match.human);
  const agent = copyLane(match.agent);
  const complete = !human.alive && !agent.alive;
  const winner = complete
    ? human.score === agent.score
      ? "tie"
      : human.score > agent.score
        ? "human"
        : "agent"
    : undefined;

  return {
    seed: match.seed,
    tick: match.tick,
    scroll: match.scroll,
    speed: match.speed,
    course: match.course,
    human,
    agent,
    complete,
    winner,
  };
}

/** Advance exactly one 1/60s tick. Rendering and wall-clock time never enter this function. */
export function stepMatch(
  match: MatchState,
  actions: Readonly<{ human: Action; agent: Action }>,
): MatchSnapshot {
  if (match.human.alive || match.agent.alive) {
    match.tick += 1;
    match.speed = speedAtTick(match.tick);
    match.scroll += match.speed * TICK_SECONDS;
    updateLanePhysics(match.human, actions.human);
    updateLanePhysics(match.agent, actions.agent);
    checkLaneCollision(match.human, match.course, match.scroll);
    checkLaneCollision(match.agent, match.course, match.scroll);
    updateLaneScore(match.human, match.scroll);
    updateLaneScore(match.agent, match.scroll);
  }

  return snapshotMatch(match);
}

function typeValue(kind: ObstacleKind): number {
  switch (kind) {
    case "cactus-small": return 0.25;
    case "cactus-large": return 0.5;
    case "bird-low": return 0.75;
    case "bird-high": return 1;
  }
}

export function observeLane(match: MatchState, lane: LaneState): Observation {
  const values: number[] = [
    lane.y / WORLD.groundY,
    lane.velocity / WORLD.jumpVelocity,
    lane.grounded ? 1 : 0,
    lane.ducking ? 1 : 0,
    match.speed / 472,
  ];
  const nearest = match.course
    .filter((event) => event.worldX - match.scroll + event.width >= WORLD.runnerX)
    .slice(0, 3);

  for (let index = 0; index < 3; index += 1) {
    const event = nearest[index];
    if (!event) {
      values.push(0, 0, 0, 0, 0, 0);
      continue;
    }
    values.push(
      1,
      typeValue(event.kind),
      Math.min((event.worldX - match.scroll - WORLD.runnerX) / WORLD.viewportWidth, 2),
      event.width / 36,
      event.height / 54,
      event.bottom / WORLD.groundY,
    );
  }

  return { seed: match.seed, tick: match.tick, values };
}

export function serializeMatch(match: MatchState): Uint32Array {
  const toFixed = (value: number) => Math.round(value * 1_000) >>> 0;
  return Uint32Array.from([
    match.seed,
    match.tick,
    toFixed(match.scroll),
    toFixed(match.speed),
    toFixed(match.human.y),
    toFixed(match.human.velocity),
    match.human.grounded ? 1 : 0,
    match.human.ducking ? 1 : 0,
    match.human.alive ? 1 : 0,
    match.human.score,
    toFixed(match.agent.y),
    toFixed(match.agent.velocity),
    match.agent.grounded ? 1 : 0,
    match.agent.ducking ? 1 : 0,
    match.agent.alive ? 1 : 0,
    match.agent.score,
  ]);
}

/**
 * A compact, headless-friendly single-runner adapter for a future trainer.
 * It deliberately has no controller or learning behavior.
 */
export class DinoEnvironment {
  private match: MatchState;

  constructor(seed = 0x1f12c51d) {
    this.match = createMatch(seed);
  }

  reset(seed = this.match.seed): Observation {
    this.match = createMatch(seed);
    return observeLane(this.match, this.match.human);
  }

  step(action: Action): Transition {
    stepMatch(this.match, { human: action, agent: ACTION.none });
    const observation = observeLane(this.match, this.match.human);
    return {
      observation,
      reward: this.match.human.alive ? 1 : -100,
      terminated: !this.match.human.alive,
      truncated: false,
      info: {
        tick: this.match.tick,
        score: this.match.human.score,
        collision: this.match.human.collision,
      },
    };
  }

  snapshot(): MatchSnapshot {
    return snapshotMatch(this.match);
  }

  serialize(): Uint32Array {
    return serializeMatch(this.match);
  }
}

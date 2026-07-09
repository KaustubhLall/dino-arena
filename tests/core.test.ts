import assert from "node:assert/strict";
import test from "node:test";
import {
  ACTION,
  COURSE_RULES,
  DinoEnvironment,
  WORLD,
  aabbOverlap,
  courseFinishScroll,
  createCourse,
  createMatch,
  hitboxForLane,
  obstacleRect,
  observeLane,
  serializeMatch,
  stepMatch,
} from "../app/game/core.ts";

test("the same seed and action sequence serialize identically", () => {
  const first = createMatch(731_947);
  const second = createMatch(731_947);

  for (let tick = 0; tick < 1_200; tick += 1) {
    const human = tick % 89 === 0 ? ACTION.jump : tick % 113 > 100 ? ACTION.duck : ACTION.none;
    const agent = tick % 131 === 0 ? ACTION.jump : ACTION.none;
    stepMatch(first, { human, agent });
    stepMatch(second, { human, agent });
  }

  assert.deepEqual([...serializeMatch(first)], [...serializeMatch(second)]);
});

test("course tapes are reproducible and distinct seeds vary", () => {
  const repeated = createCourse(42);
  assert.deepEqual(createCourse(42), repeated);
  assert.notDeepEqual(createCourse(43).slice(0, 8), repeated.slice(0, 8));
  assert.ok(repeated.every((event, index) => index === 0 || event.worldX > repeated[index - 1].worldX));
  assert.ok(repeated.every((event, index) => index === 0 || event.worldX - repeated[index - 1].worldX >= COURSE_RULES.minimumGap));
});

test("manual agent actions never alter the human lane", () => {
  const untouched = createMatch(731_947);
  const agentJumping = createMatch(731_947);

  for (let tick = 0; tick < 40; tick += 1) {
    stepMatch(untouched, { human: ACTION.none, agent: ACTION.none });
    stepMatch(agentJumping, { human: ACTION.none, agent: tick === 0 ? ACTION.jump : ACTION.none });
  }

  assert.deepEqual(untouched.human, agentJumping.human);
  assert.notEqual(untouched.agent.y, agentJumping.agent.y);
});

test("observation has a stable training-facing shape", () => {
  const match = createMatch(9_001);
  const observation = observeLane(match, match.human);
  assert.equal(observation.values.length, 23);
  assert.equal(observation.values[2], 1);
  assert.equal(observation.values[3], 0);
});

test("headless environment reset recreates the same opening state", () => {
  const environment = new DinoEnvironment(12_345);
  const before = [...environment.serialize()];
  environment.step(ACTION.jump);
  environment.reset(12_345);
  assert.deepEqual([...environment.serialize()], before);
});

test("AABB collision keeps touching edges non-colliding", () => {
  assert.equal(aabbOverlap({ x: 0, y: 0, width: 4, height: 4 }, { x: 4, y: 0, width: 1, height: 1 }), false);
  assert.equal(aabbOverlap({ x: 0, y: 0, width: 4, height: 4 }, { x: 3, y: 0, width: 1, height: 1 }), true);
});

test("low birds reward ducking while high birds are safe standing", () => {
  const lowBird = { id: 0, kind: "bird-low" as const, worldX: WORLD.runnerX, width: 31, height: 18, bottom: 177 };
  const highBird = { id: 1, kind: "bird-high" as const, worldX: WORLD.runnerX, width: 31, height: 18, bottom: 153 };
  const standing = hitboxForLane({ y: WORLD.groundY, ducking: false });
  const ducking = hitboxForLane({ y: WORLD.groundY, ducking: true });

  assert.equal(aabbOverlap(standing, obstacleRect(lowBird, 0)), true);
  assert.equal(aabbOverlap(ducking, obstacleRect(lowBird, 0)), false);
  assert.equal(aabbOverlap(standing, obstacleRect(highBird, 0)), false);
});

test("a cleared course becomes terminal after its final hazard passes", () => {
  const base = createMatch(14);
  const match = {
    ...base,
    finished: false,
    course: [{ id: 0, kind: "bird-high" as const, worldX: 112, width: 31, height: 18, bottom: 153 }],
  };

  for (let tick = 0; tick < 60 && !match.finished; tick += 1) {
    stepMatch(match, { human: ACTION.none, agent: ACTION.none });
  }

  assert.equal(match.finished, true);
  assert.ok(match.scroll >= courseFinishScroll(match.course));
});

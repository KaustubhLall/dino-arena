import assert from "node:assert/strict";
import test from "node:test";
import {
  AGENT_DEFINITIONS,
  AGENT_DIFFICULTIES,
  createAgent,
  isAction,
  type AgentId,
} from "../app/game/agents.ts";
import {
  ACTION,
  courseFinishScroll,
  createMatch,
  observeLane,
  serializeMatch,
  snapshotMatch,
  stepMatch,
} from "../app/game/core.ts";

function runAgent(id: AgentId, seed: number, tickCap = 12_000) {
  const controller = createAgent(id);
  controller.reset(seed);
  const match = createMatch(seed);
  const actions: ActionLog[] = [];

  for (let tick = 0; tick < tickCap && !snapshotMatch(match).complete; tick += 1) {
    const action = controller.nextAction(observeLane(match, match.agent));
    assert.equal(isAction(action), true, `${id} returned an invalid action`);
    actions.push(action);
    stepMatch(match, { human: ACTION.none, agent: action });
  }

  return { actions, match, snapshot: snapshotMatch(match) };
}

type ActionLog = (typeof ACTION)[keyof typeof ACTION];

test("agent registry has unique ids and a visible group for every difficulty", () => {
  assert.equal(new Set(AGENT_DEFINITIONS.map((agent) => agent.id)).size, AGENT_DEFINITIONS.length);
  for (const difficulty of AGENT_DIFFICULTIES) {
    assert.ok(AGENT_DEFINITIONS.some((agent) => agent.difficulty === difficulty));
  }
});

test("every automated opponent is replay-deterministic on a shared course", () => {
  for (const definition of AGENT_DEFINITIONS.filter((agent) => !agent.manual)) {
    const first = runAgent(definition.id, 731_947);
    const second = runAgent(definition.id, 731_947);
    assert.deepEqual(first.actions, second.actions, `${definition.name} action replay drifted`);
    assert.deepEqual([...serializeMatch(first.match)], [...serializeMatch(second.match)], `${definition.name} state replay drifted`);
  }
});

test("agent evaluation does not leak state between resets or evaluation order", () => {
  const firstScout = runAgent("horizon-scout", 9_001);
  runAgent("late-reflex", 9_001);
  const secondScout = runAgent("horizon-scout", 9_001);

  assert.deepEqual(firstScout.actions, secondScout.actions);
  assert.deepEqual([...serializeMatch(firstScout.match)], [...serializeMatch(secondScout.match)]);
});

test("course progress has a finite terminal boundary", () => {
  const result = runAgent("course-cartographer", 45);
  assert.ok(result.match.scroll <= courseFinishScroll(result.match.course) || result.snapshot.complete);
  assert.ok(result.snapshot.complete, "agent episode should stop by collision or course clear");
});

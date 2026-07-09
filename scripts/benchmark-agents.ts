import {
  AGENT_DEFINITIONS,
  createAgent,
  isAction,
} from "../app/game/agents.ts";
import {
  ACTION,
  courseFinishScroll,
  createMatch,
  observeLane,
  snapshotMatch,
  stepMatch,
} from "../app/game/core.ts";

const QUALIFICATION_SEEDS = [101, 307, 911, 1_337, 2_021, 4_067, 7_777, 12_345, 73_194];
const TICK_CAP = 12_000;

type Episode = {
  progress: number;
  cleared: boolean;
  tick: number;
};

function runEpisode(agentId: (typeof AGENT_DEFINITIONS)[number]["id"], seed: number): Episode {
  const agent = createAgent(agentId);
  agent.reset(seed);
  const match = createMatch(seed);

  for (let tick = 0; tick < TICK_CAP && !snapshotMatch(match).complete; tick += 1) {
    const action = agent.nextAction(observeLane(match, match.agent));
    if (!isAction(action)) throw new Error(`${agentId} returned invalid action ${String(action)}`);
    stepMatch(match, { human: ACTION.none, agent: action });
  }

  const snapshot = snapshotMatch(match);
  return {
    progress: Math.min(match.scroll / courseFinishScroll(match.course), 1),
    cleared: snapshot.finished && snapshot.agent.alive,
    tick: match.tick,
  };
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

const rows = AGENT_DEFINITIONS.filter((agent) => !agent.manual).map((agent) => {
  const episodes = QUALIFICATION_SEEDS.map((seed) => runEpisode(agent.id, seed));
  return {
    agent: agent.name,
    difficulty: agent.difficulty,
    algorithm: agent.algorithm,
    medianProgress: `${Math.round(median(episodes.map((episode) => episode.progress)) * 100)}%`,
    clearRate: `${Math.round((episodes.filter((episode) => episode.cleared).length / episodes.length) * 100)}%`,
    medianTicks: Math.round(median(episodes.map((episode) => episode.tick))),
  };
});

console.table(rows);

import type { CourseEvent, LaneSnapshot, MatchSnapshot } from "./core";

type Palette = {
  sky: string;
  skyBottom: string;
  ground: string;
  accent: string;
  runner: string;
  runnerShade: string;
  obstacle: string;
  faint: string;
};

export interface MatchPresentation {
  readonly agentName: string;
  readonly agentDifficulty: string;
  readonly manualAgent: boolean;
}

const HUMAN: Palette = {
  sky: "#202c1f",
  skyBottom: "#49602d",
  ground: "#293727",
  accent: "#d8ff3e",
  runner: "#e6f0dd",
  runnerShade: "#a9b9a1",
  obstacle: "#d8ff3e",
  faint: "rgba(216, 255, 62, 0.19)",
};

const AGENT: Palette = {
  sky: "#182b32",
  skyBottom: "#1d5964",
  ground: "#21343a",
  accent: "#53e8ff",
  runner: "#e0f7fc",
  runnerShade: "#93bbc6",
  obstacle: "#53e8ff",
  faint: "rgba(83, 232, 255, 0.18)",
};

function rect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string): void {
  context.fillStyle = color;
  context.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
}

function drawClouds(context: CanvasRenderingContext2D, x: number, y: number, width: number, scroll: number, color: string): void {
  for (let index = 0; index < 3; index += 1) {
    const cloudX = x + ((index * width * 0.41 - scroll * (0.012 + index * 0.003)) % (width + 60)) + 35;
    const cloudY = y + 24 + (index % 2) * 24;
    context.fillStyle = color;
    context.fillRect(cloudX, cloudY, 24, 5);
    context.fillRect(cloudX + 5, cloudY - 4, 9, 4);
    context.fillRect(cloudX + 15, cloudY - 2, 7, 2);
  }
}

function drawDino(
  context: CanvasRenderingContext2D,
  lane: LaneSnapshot,
  scale: number,
  originX: number,
  originY: number,
  palette: Palette,
  tick: number,
): void {
  const x = originX + 72 * scale;
  const y = originY + lane.y * scale;
  const height = lane.ducking ? 25 : 42;
  const bodyY = y - height * scale;
  const legOffset = lane.grounded && lane.alive ? (tick % 12 < 6 ? 2 : 0) * scale : 0;

  if (!lane.alive) {
    context.save();
    context.translate(x + 14 * scale, y - 12 * scale);
    context.rotate(Math.PI / 2);
    context.translate(-(x + 14 * scale), -(y - 12 * scale));
  }

  if (lane.ducking) {
    rect(context, x + 3 * scale, bodyY + 8 * scale, 24 * scale, 13 * scale, palette.runner);
    rect(context, x + 23 * scale, bodyY + 4 * scale, 10 * scale, 10 * scale, palette.runner);
    rect(context, x, bodyY + 13 * scale, 7 * scale, 5 * scale, palette.runnerShade);
    rect(context, x + 25 * scale, bodyY + 7 * scale, 2 * scale, 2 * scale, "#0b1110");
  } else {
    rect(context, x + 7 * scale, bodyY + 14 * scale, 15 * scale, 19 * scale, palette.runner);
    rect(context, x + 17 * scale, bodyY + 3 * scale, 12 * scale, 16 * scale, palette.runner);
    rect(context, x + 2 * scale, bodyY + 19 * scale, 8 * scale, 6 * scale, palette.runnerShade);
    rect(context, x + 9 * scale, bodyY + 32 * scale, 5 * scale, 10 * scale + legOffset, palette.runner);
    rect(context, x + 19 * scale, bodyY + 32 * scale, 5 * scale, 8 * scale + (2 * scale - legOffset), palette.runner);
    rect(context, x + 11 * scale, bodyY + 42 * scale, 8 * scale, 3 * scale, palette.runner);
    rect(context, x + 20 * scale, bodyY + 40 * scale, 8 * scale, 3 * scale, palette.runner);
    rect(context, x + 24 * scale, bodyY + 7 * scale, 2 * scale, 2 * scale, "#0b1110");
  }

  if (!lane.alive) context.restore();
}

function drawCactus(context: CanvasRenderingContext2D, x: number, bottom: number, scale: number, event: CourseEvent, color: string): void {
  const width = event.width * scale;
  const height = event.height * scale;
  const top = bottom - height;
  rect(context, x, top, width, height, color);
  rect(context, x - 4 * scale, top + height * 0.47, 5 * scale, 7 * scale, color);
  rect(context, x - 7 * scale, top + height * 0.39, 4 * scale, 9 * scale, color);
  if (event.kind === "cactus-large") {
    rect(context, x + width - scale, top + height * 0.32, 5 * scale, 9 * scale, color);
    rect(context, x + width + 3 * scale, top + height * 0.25, 4 * scale, 12 * scale, color);
  }
}

function drawBird(context: CanvasRenderingContext2D, x: number, bottom: number, scale: number, color: string, tick: number): void {
  const flap = tick % 16 < 8 ? 4 : 1;
  rect(context, x + 9 * scale, bottom - 10 * scale, 13 * scale, 6 * scale, color);
  rect(context, x + 21 * scale, bottom - 13 * scale, 6 * scale, 5 * scale, color);
  rect(context, x + 26 * scale, bottom - 11 * scale, 4 * scale, 2 * scale, color);
  rect(context, x + 4 * scale, bottom - (10 + flap) * scale, 6 * scale, flap * scale, color);
  rect(context, x + 2 * scale, bottom - 8 * scale, 5 * scale, 3 * scale, color);
}

function drawObstacle(context: CanvasRenderingContext2D, event: CourseEvent, scroll: number, scale: number, originX: number, originY: number, palette: Palette, tick: number): void {
  const x = originX + (event.worldX - scroll) * scale;
  if (x < originX - 35 * scale || x > originX + 490 * scale) return;
  const bottom = originY + event.bottom * scale;
  if (event.kind === "bird-low" || event.kind === "bird-high") drawBird(context, x, bottom, scale, palette.obstacle, tick);
  else drawCactus(context, x, bottom, scale, event, palette.obstacle);
}

function drawLane(
  context: CanvasRenderingContext2D,
  snapshot: MatchSnapshot,
  lane: LaneSnapshot,
  label: string,
  caption: string,
  x: number,
  y: number,
  width: number,
  height: number,
  palette: Palette,
): void {
  const scale = width / 480;
  const gameHeight = 250 * scale;
  const gradient = context.createLinearGradient(x, y, x, y + gameHeight);
  gradient.addColorStop(0, palette.sky);
  gradient.addColorStop(1, palette.skyBottom);
  context.fillStyle = gradient;
  context.fillRect(x, y, width, height);

  context.save();
  context.beginPath();
  context.rect(x, y, width, gameHeight);
  context.clip();

  for (let gridX = 0; gridX < 11; gridX += 1) rect(context, x + gridX * 48 * scale, y, 1, gameHeight, palette.faint);
  for (let gridY = 0; gridY < 5; gridY += 1) rect(context, x, y + 28 * scale + gridY * 37 * scale, width, 1, palette.faint);
  drawClouds(context, x, y, width, snapshot.scroll, palette.faint);

  const groundY = y + 202 * scale;
  rect(context, x, groundY, width, 3 * scale, palette.accent);
  rect(context, x, groundY + 3 * scale, width, 45 * scale, palette.ground);
  for (let index = 0; index < 11; index += 1) {
    const dashX = x + ((index * 59 * scale - snapshot.scroll * 0.5 * scale) % (width + 24 * scale));
    rect(context, dashX, groundY + 13 * scale, 18 * scale, 2 * scale, palette.faint);
  }

  for (const event of snapshot.course) drawObstacle(context, event, snapshot.scroll, scale, x, y, palette, snapshot.tick);
  drawDino(context, lane, scale, x, y, palette, snapshot.tick);
  context.restore();

  rect(context, x, y, width, 27, "rgba(8, 12, 11, 0.74)");
  context.fillStyle = palette.accent;
  context.font = "700 10px ui-monospace, monospace";
  context.fillText(label.toUpperCase(), x + 10, y + 17);
  context.fillStyle = "#eaf6ef";
  context.font = "700 10px ui-monospace, monospace";
  context.textAlign = "right";
  context.fillText(`SCORE ${String(lane.score).padStart(5, "0")}`, x + width - 10, y + 17);
  context.textAlign = "left";

  if (!lane.alive) {
    rect(context, x, y + gameHeight * 0.42, width, 32, "rgba(7, 10, 9, 0.76)");
    context.fillStyle = palette.accent;
    context.font = "700 11px ui-monospace, monospace";
    context.textAlign = "center";
    context.fillText(`${caption.toUpperCase()} / OUT`, x + width / 2, y + gameHeight * 0.42 + 20);
    context.textAlign = "left";
  }
}

export function drawMatch(canvas: HTMLCanvasElement, snapshot: MatchSnapshot, presentation: MatchPresentation): void {
  const context = canvas.getContext("2d");
  if (!context) return;

  const bounds = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssWidth = Math.max(320, Math.round(bounds.width));
  const cssHeight = Math.max(156, Math.round(bounds.height));
  const targetWidth = Math.round(cssWidth * dpr);
  const targetHeight = Math.round(cssHeight * dpr);

  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, cssWidth, cssHeight);
  context.fillStyle = "#0b100f";
  context.fillRect(0, 0, cssWidth, cssHeight);

  const pad = Math.max(7, Math.round(cssWidth * 0.012));
  const gap = Math.max(6, Math.round(cssWidth * 0.009));
  const laneWidth = (cssWidth - pad * 2 - gap) / 2;
  const laneHeight = Math.min(cssHeight - pad * 2, laneWidth / 480 * 250 + 28);
  const y = Math.round((cssHeight - laneHeight) / 2);

  drawLane(context, snapshot, snapshot.human, "You / keyboard", "human", pad, y, laneWidth, laneHeight, HUMAN);
  drawLane(
    context,
    snapshot,
    snapshot.agent,
    presentation.manualAgent ? "Opponent / manual" : presentation.agentName,
    presentation.agentDifficulty,
    pad + laneWidth + gap,
    y,
    laneWidth,
    laneHeight,
    AGENT,
  );

  if (snapshot.complete) {
    const result = snapshot.winner === "tie" ? "DRAW" : snapshot.winner === "human" ? "YOU WIN" : "AGENT WINS";
    rect(context, cssWidth * 0.5 - 88, cssHeight * 0.5 - 21, 176, 42, "rgba(7, 10, 9, 0.92)");
    context.fillStyle = snapshot.winner === "agent" ? AGENT.accent : HUMAN.accent;
    context.font = "900 16px ui-monospace, monospace";
    context.textAlign = "center";
    context.fillText(result, cssWidth * 0.5, cssHeight * 0.5 + 5);
    context.textAlign = "left";
  }
}

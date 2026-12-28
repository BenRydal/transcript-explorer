import type p5 from 'p5';
import type { IgsSketch } from '../p5/igs-sketch-instance';
import type { DataPoint } from '../../models/dataPoint';
import type { User } from '../../models/user';
import type { CodeEntry } from '../../stores/codeStore';
import type { HoverState } from '../../stores/hoverStore';
import type { Bounds } from './types/bounds';
import { formatTimeCompact } from '../core/time-utils';
import type { DrawTheme } from './draw-theme';

const DIM_ALPHA = 0.2;

/**
 * Runs a draw callback with optional alpha dimming, guaranteeing reset via try/finally.
 */
export function withDimming(ctx: CanvasRenderingContext2D, dim: boolean, fn: () => void): void {
	if (dim) ctx.globalAlpha = DIM_ALPHA;
	try {
		fn();
	} finally {
		if (dim) ctx.globalAlpha = 1.0;
	}
}

/**
 * Creates a Map from speaker name to User object for quick lookups.
 */
export function createUserMap(users: User[]): Map<string, User> {
	return new Map(users.map((u) => [u.name, u]));
}

/**
 * Cross-highlight state for dashboard mode.
 * Computed once per draw call, used to dim non-matching elements.
 */
export interface CrossHighlight {
	/** Whether cross-highlighting is active (dashboard mode with hover, mouse outside panel) */
	active: boolean;
	/** Speaker being highlighted (null if none) */
	speaker: string | null;
	/** Specific turn being highlighted (null if none) */
	turn: number | null;
	/** Multiple turns being highlighted, e.g., from turn network edge (null if none) */
	turns: number[] | null;
}

const NO_HIGHLIGHT: CrossHighlight = { active: false, speaker: null, turn: null, turns: null };

/**
 * Computes cross-highlight state for dashboard mode.
 * Returns inactive state if not in dashboard mode or mouse is inside the panel.
 */
export function getCrossHighlight(sk: IgsSketch, bounds: Bounds, dashboardToggle: boolean, hover: HoverState): CrossHighlight {
	if (!dashboardToggle) return NO_HIGHLIGHT;

	const hl = hover.dashboardHighlightSpeaker;
	const hlTurn = hover.dashboardHighlightTurn;
	const hlTurns = hover.dashboardHighlightAllTurns;

	if (hl == null && hlTurn == null && hlTurns == null) return NO_HIGHLIGHT;

	const mouseInPanel = sk.overRect(bounds.x, bounds.y, bounds.width, bounds.height);
	if (mouseInPanel) return NO_HIGHLIGHT;

	return {
		active: true,
		speaker: hl,
		turn: hlTurn,
		turns: hlTurns
	};
}

/**
 * Draws a horizontal time axis with tick marks and labels below the grid area.
 */
export function drawTimeAxis(
	sk: p5,
	bounds: Bounds,
	grid: { gx: number; gy: number; gw: number; gh: number },
	timeline: { leftMarker: number; rightMarker: number },
	theme: DrawTheme,
	isUntimed: boolean
): void {
	const fontSize = Math.max(8, Math.min(10, bounds.height * 0.025));
	sk.textSize(fontSize);
	sk.fill(theme.fgMuted);
	sk.noStroke();
	sk.textAlign(sk.CENTER, sk.TOP);

	const duration = timeline.rightMarker - timeline.leftMarker;
	const numTicks = Math.min(8, Math.floor(grid.gw / 60));

	for (let i = 0; i <= numTicks; i++) {
		const frac = i / numTicks;
		const time = timeline.leftMarker + frac * duration;
		const x = grid.gx + frac * grid.gw;

		// Tick mark
		sk.stroke(theme.border);
		sk.strokeWeight(1);
		sk.line(x, grid.gy + grid.gh, x, grid.gy + grid.gh + 5);

		sk.noStroke();
		sk.fill(theme.fgMuted);
		sk.textAlign(i === 0 ? sk.LEFT : sk.CENTER, sk.TOP);
		sk.text(isUntimed ? String(Math.round(time)) : formatTimeCompact(time), i === 0 ? x + 2 : x, grid.gy + grid.gh + 8);
	}
}

const PLAYHEAD_COLOR = '#ef4444';
const PLAYHEAD_WEIGHT = 1.5;

/**
 * Draws a vertical playhead line at the given time position within a region.
 */
export function drawPlayhead(sk: p5, currTime: number, leftMarker: number, rightMarker: number, region: Bounds): void {
	if (currTime <= leftMarker || currTime > rightMarker) return;
	const range = rightMarker - leftMarker;
	if (range <= 0) return;
	const x = region.x + ((currTime - leftMarker) / range) * region.width;
	sk.push();
	sk.stroke(PLAYHEAD_COLOR);
	sk.strokeWeight(PLAYHEAD_WEIGHT);
	sk.line(x, region.y, x, region.y + region.height);
	sk.pop();
}

const METRICS_SIZE = 100;
const fontHeights = new Map<string, { ascent: number; descent: number }>();

export function textHeights(sk: p5, textSize: number): { ascent: number; descent: number } {
	const font = String(sk.textFont());
	let unit = fontHeights.get(font);
	if (!unit) {
		sk.push();
		sk.textSize(METRICS_SIZE);
		unit = { ascent: sk.textAscent() / METRICS_SIZE, descent: sk.textDescent() / METRICS_SIZE };
		sk.pop();
		fontHeights.set(font, unit);
	}
	return { ascent: unit.ascent * textSize, descent: unit.descent * textSize };
}

export const TOOLTIP_MAX_TURNS = 10;
const TOOLTIP_PREVIEW_WORDS = 25;
const TURN_SEPARATOR = '<span style="opacity: 0.2">---</span>';

export function previewWords(text: string, limit: number): string {
	const words = text.split(/\s+/);
	return words.length <= limit ? text : `${words.slice(0, limit).join(' ')}... (${words.length - limit} more words)`;
}

export function disposeGraphics(graphics: p5.Graphics | null | undefined): void {
	try {
		graphics?.remove();
	} catch {
		return;
	}
}

export interface TurnPreview {
	wordCount: number;
	content: string;
}

/**
 * Formats an array of turns into tooltip HTML with truncation and separators.
 * Returns the turn lines section only (no header).
 */
export function formatTurnPreviewLines(turns: TurnPreview[], total = turns.length): string {
	const multiTurn = total > 1;
	const turnLines = turns.slice(0, TOOLTIP_MAX_TURNS).map((t) => {
		const text = multiTurn ? previewWords(t.content, TOOLTIP_PREVIEW_WORDS) : t.content;
		return `<span style="font-size: 0.85em; opacity: 0.6">${t.wordCount} words</span>\n${text}`;
	});
	const remaining = total - TOOLTIP_MAX_TURNS;
	if (remaining > 0) {
		turnLines.push(`<span style="font-size: 0.85em; opacity: 0.5">...and ${remaining} more turn${remaining !== 1 ? 's' : ''}</span>`);
	}
	return turnLines.join('\n' + TURN_SEPARATOR + '\n');
}

const NO_CODE_COLOR = '#999999';
const MULTI_CODE_COLOR = '#000000';

/**
 * Pre-compute a map from enabled code names to their colors.
 * Build once per draw cycle and pass to getWordColor/getDominantCodeColor.
 */
export function buildCodeColorMap(codeEntries: CodeEntry[]): Map<string, string> {
	const map = new Map<string, string>();
	for (const e of codeEntries) {
		if (e.enabled) map.set(e.code, e.color);
	}
	return map;
}

/**
 * Get the display color for a word, respecting code color mode.
 * When codeColorMode is off: speaker color.
 * When codeColorMode is on: gray (uncoded), code color (one code), black (multiple codes).
 */
export function getWordColor(codes: string[], speakerColor: string, codeColorMap: Map<string, string>, codeColorMode: boolean): string {
	if (!codeColorMode) return speakerColor;
	if (codes.length === 0) return NO_CODE_COLOR;

	const matchingColors: string[] = [];
	for (const code of codes) {
		const color = codeColorMap.get(code);
		if (color) matchingColors.push(color);
	}

	if (matchingColors.length === 0) return NO_CODE_COLOR;
	if (matchingColors.length === 1) return matchingColors[0];
	return MULTI_CODE_COLOR;
}

/**
 * Get the dominant code color for an aggregate group of DataPoints.
 * Counts how many words have each code across all points and returns the most frequent code's color.
 * Falls back to gray if no codes, black if there's an exact tie between multiple codes.
 */
export function getDominantCodeColor(points: DataPoint[], speakerColor: string, codeColorMap: Map<string, string>, codeColorMode: boolean): string {
	if (!codeColorMode || points.length === 0) return speakerColor;

	const codeCounts = new Map<string, number>();
	for (const dp of points) {
		for (const code of dp.codes) {
			codeCounts.set(code, (codeCounts.get(code) ?? 0) + 1);
		}
	}

	if (codeCounts.size === 0) return NO_CODE_COLOR;

	// Find the code(s) with the highest count
	let maxCount = 0;
	let topCodes: string[] = [];
	for (const [code, count] of codeCounts) {
		if (count > maxCount) {
			maxCount = count;
			topCodes = [code];
		} else if (count === maxCount) {
			topCodes.push(code);
		}
	}

	if (topCodes.length === 1) {
		const color = codeColorMap.get(topCodes[0]);
		return color ?? NO_CODE_COLOR;
	}

	// Exact tie between multiple codes
	return MULTI_CODE_COLOR;
}

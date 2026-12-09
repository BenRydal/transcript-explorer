/**
 * Turn-Taking Network Visualization
 *
 * A directed graph where nodes are speakers and weighted edges show
 * transition frequency  -  how often speaker A is followed by speaker B.
 *
 * With only 2-5 speakers, layout and rendering are trivially cheap  -
 * no offscreen buffer or caching needed. Everything redraws each frame.
 */

import type p5 from 'p5';
import { showTooltip } from '../../stores/tooltipStore';
import type { DataPoint } from '../../models/dataPoint';
import type { User } from '../../models/user';
import type { Bounds } from './types/bounds';
import { DEFAULT_SPEAKER_COLOR } from '../constants/ui';
import { withDimming, getCrossHighlight, getDominantCodeColor, escapeHtml } from './draw-utils';
import { DrawContext } from './draw-context';
import { pickTextColor } from './draw-theme';
import { formatTimeCompact } from '../core/time-utils';

const MIN_NODE_RADIUS_RATIO = 0.05;
const MAX_NODE_RADIUS_RATIO = 0.16;
const MIN_EDGE_WIDTH = 1;
const MAX_EDGE_WIDTH = 10;
const ARROW_SIZE = 8;
const SELF_LOOP_RADIUS_RATIO = 0.05;
const SELF_LOOP_GAP = Math.PI / 3;
const NODE_LABEL_RATIO = 0.025;
/** Characters kept when short labels are on. */
const SHORT_LABEL_CHARS = 5;
const EDGE_LABEL_RATIO = 0.02;
const OVERLAY_OPACITY = 180;
const EDGE_HIT_TOLERANCE = 8;
const EDGE_HIT_TOLERANCE_SQ = EDGE_HIT_TOLERANCE * EDGE_HIT_TOLERANCE;
const CURVE_OFFSET_FACTOR = 0.15;
const LAYOUT_RADIUS_FACTOR = 0.33;
/** Rendered height of one turn row in the tooltip (0.75em of the 22px tooltip font at 1.4 line height). */
const TOOLTIP_ROW_PX = 24;
/** Tooltip height spent on everything but turn rows: header, stats, divider, "+N more", padding. */
const TOOLTIP_CHROME_PX = 140;
/** Matches CanvasTooltip's POINTER_GAP + EDGE_PADDING. */
const TOOLTIP_MARGIN_PX = 40;
const TOOLTIP_MIN_ROWS = 3;
const TOOLTIP_ROW_STYLE = 'display: block; font-size: 0.75em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis';
const TOOLTIP_MUTED_STYLE = 'opacity: 0.55';
const RUG_HEIGHT = 10;
const RUG_BOTTOM_OFFSET = 18;
const RUG_SIDE_PADDING = 24;
const RUG_LABEL_SIZE = 9;

// --- Types ---

export interface NetworkData {
	transitions: Map<string, Map<string, { count: number; wordCount: number; turnStartPoints: DataPoint[] }>>;
	speakerStats: Map<string, { wordCount: number; turnCount: number; turnStartPoints: DataPoint[] }>;
	/** Turn numbers containing the search word (null when no search is active) */
	searchMatchingTurns: Set<number> | null;
	/** Word count per turn number, used to recompute edge wordCount after search filtering */
	turnWordCounts: Map<number, number>;
	/** Opening words of each turn, shown in hover previews */
	turnPreviews: Map<number, string>;
	/** Turn that immediately preceded each turn, so an edge can show both sides of a transition */
	previousTurn: Map<number, number>;
	/**
	 * Adjusted residual (z-score) per transition cell, precomputed from the full
	 * pre-filter matrix; `|z| >= 1.96` ~ p<0.05 two-tailed. Keyed "from→to".
	 */
	adjustedResiduals: Map<string, number>;
}

interface NodeLayout {
	speaker: string;
	x: number;
	y: number;
	radius: number;
	user: User | undefined;
	turnStartPoints: DataPoint[];
}

interface EdgeLayout {
	from: string;
	to: string;
	count: number;
	wordCount: number;
	weight: number;
	turnStartPoints: DataPoint[];
	isSelfLoop: boolean;
	/** Adjusted residual (z-score) from the lag-sequential analysis. */
	adjRes: number;
}

// Two-tailed p<0.05 threshold for the standard-normal distribution. Cells
// with |z| >= 1.96 deviate from chance under the independence null.
const Z_SIGNIFICANT = 1.96;
// Upper end of the |z| color/width mapping. Beyond this, tokens saturate.
const Z_MAX_VIS = 5;

interface Layout {
	nodes: NodeLayout[];
	nodeMap: Map<string, NodeLayout>;
	edges: EdgeLayout[];
	maxWeight: number;
	centerX: number;
	centerY: number;
}

type HoveredElement =
	| {
			type: 'node';
			speaker: string;
			snippetPoints: DataPoint[];
			node: NodeLayout;
	  }
	| {
			type: 'edge';
			speaker: string;
			snippetPoints: DataPoint[];
			edge: EdgeLayout;
	  };

// --- Geometry helpers ---

function getSelfLoopGeometry(node: NodeLayout, centerX: number, centerY: number, selfLoopRadius: number) {
	const dx = node.x - centerX;
	const dy = node.y - centerY;
	const dist = Math.sqrt(dx * dx + dy * dy);
	const outAngle = dist < 1 ? -Math.PI / 2 : Math.atan2(dy, dx);

	const loopDist = node.radius + selfLoopRadius;
	const inAngle = outAngle + Math.PI;
	const gapHalf = SELF_LOOP_GAP / 2;

	return {
		cx: node.x + Math.cos(outAngle) * loopDist,
		cy: node.y + Math.sin(outAngle) * loopDist,
		arcStart: inAngle + gapHalf,
		arcStop: inAngle + Math.PI * 2 - gapHalf,
		radius: selfLoopRadius
	};
}

function getCurvedEdgeGeometry(fromNode: NodeLayout, toNode: NodeLayout) {
	const dx = toNode.x - fromNode.x;
	const dy = toNode.y - fromNode.y;
	const dist = Math.sqrt(dx * dx + dy * dy);
	if (dist === 0) return null;

	const ux = dx / dist;
	const uy = dy / dist;

	const startX = fromNode.x + ux * fromNode.radius;
	const startY = fromNode.y + uy * fromNode.radius;
	const endX = toNode.x - ux * toNode.radius;
	const endY = toNode.y - uy * toNode.radius;
	const curveOffset = dist * CURVE_OFFSET_FACTOR;

	return {
		startX,
		startY,
		endX,
		endY,
		cpX: (startX + endX) / 2 + -uy * curveOffset,
		cpY: (startY + endY) / 2 + ux * curveOffset
	};
}

// --- Main class ---

export class TurnNetwork {
	private ctx: DrawContext;
	private bounds: Bounds;
	private selfLoopRadius: number;
	private minDim: number;
	private fullTranscriptMaxWordCount: number;

	constructor(ctx: DrawContext, bounds: Bounds) {
		this.ctx = ctx;
		this.bounds = bounds;
		this.minDim = Math.min(bounds.width, bounds.height);
		this.selfLoopRadius = Math.max(15, this.minDim * SELF_LOOP_RADIUS_RATIO);
		// For full transcript scaling, use the pre-computed largest word count by speaker
		this.fullTranscriptMaxWordCount = this.ctx.transcript.largestNumOfWordsByASpeaker;
	}

	draw(data: NetworkData): { snippetPoints: DataPoint[]; hoveredSpeaker: string | null; edgeTurns: number[] | null } {
		const layout = this.buildLayout(data);
		const hovered = this.findHovered(layout);

		const crossHighlight = getCrossHighlight(this.ctx.sk, this.bounds, this.ctx.config.dashboardToggle, this.ctx.hover);

		for (const edge of layout.edges) {
			const shouldDim =
				crossHighlight.active &&
				((crossHighlight.turns != null && !edge.turnStartPoints.some((p) => crossHighlight.turns!.includes(p.turnNumber))) ||
					(crossHighlight.speaker != null && edge.from !== crossHighlight.speaker && edge.to !== crossHighlight.speaker));
			withDimming(this.ctx.sk.drawingContext, shouldDim, () => {
				this.drawEdge(edge, layout, false);
			});
		}
		for (const node of layout.nodes) {
			const shouldDim =
				crossHighlight.active &&
				((crossHighlight.turns != null && !node.turnStartPoints.some((p) => crossHighlight.turns!.includes(p.turnNumber))) ||
					(crossHighlight.speaker != null && node.speaker !== crossHighlight.speaker));
			withDimming(this.ctx.sk.drawingContext, shouldDim, () => {
				this.drawNode(node, false);
			});
		}

		if (hovered) {
			this.ctx.sk.noStroke();
			// Dim-to-canvas overlay  -  uses theme.overlay so dark mode doesn't
			// flash a white sheet over the graph on hover.
			const overlayColor = this.ctx.sk.color(this.ctx.theme.overlay);
			overlayColor.setAlpha(OVERLAY_OPACITY);
			this.ctx.sk.fill(overlayColor);
			this.ctx.sk.rect(this.bounds.x, this.bounds.y, this.bounds.width, this.bounds.height);
			this.drawHighlighted(hovered, layout);
			this.drawTurnStartRug(hovered);
			this.showTooltipFor(hovered, layout, data);
		}

		const edgeTurns = hovered?.type === 'edge' ? hovered.edge.turnStartPoints.flatMap((p) => [p.turnNumber - 1, p.turnNumber]) : null;
		return { snippetPoints: hovered?.snippetPoints ?? [], hoveredSpeaker: hovered?.speaker ?? null, edgeTurns };
	}

	// --- Layout ---

	private buildLayout(data: NetworkData): Layout {
		const centerX = this.bounds.x + this.bounds.width / 2;
		const centerY = this.bounds.y + this.bounds.height / 2 + this.selfLoopRadius;

		const speakers = Array.from(data.speakerStats.keys()).filter((s) => this.ctx.userMap.get(s)?.enabled);
		if (speakers.length === 0) {
			return { nodes: [], nodeMap: new Map(), edges: [], maxWeight: 0, centerX, centerY };
		}

		// Sizing is linear against the largest speaker, which assumes speakers are
		// broadly comparable. In an AI session one participant can carry tens of
		// thousands of tokens of tool output while sub-agents carry hundreds, so
		// everything but the leader collapses into the bottom few percent of the
		// range: two speakers differing eightfold in the data end up about two
		// pixels apart on screen.
		//
		// For those transcripts, size by square root so the mapped value tracks
		// area rather than radius, which is how size is actually read. Human
		// transcripts keep the existing linear map so their rendering is
		// untouched.
		const useAreaScaling = this.ctx.transcript.sourceKind === 'ai';

		let maxWordCount = 0;
		if (!this.ctx.config.scaleToVisibleData && this.fullTranscriptMaxWordCount > 0) {
			maxWordCount = this.fullTranscriptMaxWordCount;
		} else {
			for (const stats of data.speakerStats.values()) {
				if (stats.wordCount > maxWordCount) maxWordCount = stats.wordCount;
			}
		}

		const scaleNodeRadius = (wordCount: number, max: number, min: number, cap: number) => {
			if (max <= 0) return min;
			const t = useAreaScaling ? Math.sqrt(wordCount / max) : wordCount / max;
			return min + Math.min(1, Math.max(0, t)) * (cap - min);
		};

		const layoutRadius = this.minDim * LAYOUT_RADIUS_FACTOR;
		const minNodeRadius = Math.max(15, this.minDim * MIN_NODE_RADIUS_RATIO);
		const maxNodeRadius = Math.max(25, this.minDim * MAX_NODE_RADIUS_RATIO);
		const nodes: NodeLayout[] = [];
		const nodeMap = new Map<string, NodeLayout>();

		for (let i = 0; i < speakers.length; i++) {
			const speaker = speakers[i];
			const stats = data.speakerStats.get(speaker)!;
			const angle = (i / speakers.length) * Math.PI * 2 - Math.PI / 2;
			const node: NodeLayout = {
				speaker,
				x: speakers.length === 1 ? centerX : centerX + Math.cos(angle) * layoutRadius,
				y: speakers.length === 1 ? centerY : centerY + Math.sin(angle) * layoutRadius,
				radius: scaleNodeRadius(stats.wordCount, maxWordCount, minNodeRadius, maxNodeRadius),
				user: this.ctx.userMap.get(speaker),
				turnStartPoints: stats.turnStartPoints
			};
			nodes.push(node);
			nodeMap.set(speaker, node);
		}

		let edges: EdgeLayout[] = [];
		for (const [from, targets] of data.transitions) {
			for (const [to, d] of targets) {
				if (!this.ctx.userMap.get(from)?.enabled || !this.ctx.userMap.get(to)?.enabled) continue;
				const adjRes = data.adjustedResiduals.get(`${from}→${to}`) ?? 0;
				edges.push({
					from,
					to,
					count: d.count,
					wordCount: d.wordCount,
					weight: 0,
					turnStartPoints: d.turnStartPoints,
					isSelfLoop: from === to,
					adjRes
				});
			}
		}

		if (this.ctx.config.turnNetworkHideSelfLoops) {
			edges = edges.filter((e) => !e.isSelfLoop);
		}
		if (this.ctx.config.turnNetworkMinTransitions > 1) {
			edges = edges.filter((e) => e.count >= this.ctx.config.turnNetworkMinTransitions);
		}

		// In statistical mode, only render edges whose lag-sequential z-score
		// is significant at the p<0.05 two-tailed threshold. Both above-chance
		// (positive) and below-chance (negative) residuals are kept  -  the
		// below-chance ones are worth seeing as "unexpectedly rare" patterns.
		if (this.ctx.config.turnNetworkStatisticalMode) {
			edges = edges.filter((e) => Math.abs(e.adjRes) >= Z_SIGNIFICANT);
		}

		const weightByWords = this.ctx.config.turnNetworkWeightByWords;
		const statsMode = this.ctx.config.turnNetworkStatisticalMode;
		let maxWeight = 0;
		for (const edge of edges) {
			// In statistical mode, edge weight is driven by |z| (clamped to
			// the visual range) so stronger above-chance effects render
			// thicker regardless of raw count. In raw mode, preserve the
			// existing count-vs-wordCount semantics.
			if (statsMode) {
				edge.weight = Math.min(Z_MAX_VIS, Math.max(Z_SIGNIFICANT, Math.abs(edge.adjRes)));
			} else {
				edge.weight = weightByWords ? edge.wordCount : edge.count;
			}
			if (edge.weight > maxWeight) maxWeight = edge.weight;
		}

		// Filter edges by search term (after maxWeight is locked in for stable scaling)
		if (data.searchMatchingTurns) {
			const matching = data.searchMatchingTurns;
			const filteredEdges: EdgeLayout[] = [];
			for (const edge of edges) {
				edge.turnStartPoints = edge.turnStartPoints.filter((p) => matching.has(p.turnNumber));
				if (edge.turnStartPoints.length === 0) continue;
				edge.count = edge.turnStartPoints.length;
				edge.wordCount = edge.turnStartPoints.reduce((sum, p) => sum + (data.turnWordCounts.get(p.turnNumber) ?? 0), 0);
				// Preserve statistical-mode weighting; only recompute raw
				// weight for count/word modes when the search narrows.
				if (!statsMode) {
					edge.weight = weightByWords ? edge.wordCount : edge.count;
				}
				filteredEdges.push(edge);
			}
			edges = filteredEdges;
		}

		return { nodes, nodeMap, edges, maxWeight, centerX, centerY };
	}

	// --- Drawing ---

	private drawNode(node: NodeLayout, highlight: boolean): void {
		const baseColor = node.user?.color || DEFAULT_SPEAKER_COLOR;
		const color = getDominantCodeColor(node.turnStartPoints, baseColor, this.ctx.codeColorMap, this.ctx.config.codeColorMode);
		const fillColor = this.ctx.sk.color(color);
		fillColor.setAlpha(highlight ? 255 : 200);

		this.ctx.sk.noStroke();
		this.ctx.sk.fill(fillColor);
		this.ctx.sk.ellipse(node.x, node.y, node.radius * 2);

		this.ctx.sk.noFill();
		this.ctx.sk.stroke(color);
		this.ctx.sk.strokeWeight(highlight ? 3 : 2);
		this.ctx.sk.ellipse(node.x, node.y, node.radius * 2);

		this.ctx.sk.noStroke();
		// The label sits on top of a speaker-colored circle (alpha 200 when
		// not highlighted, 255 when hovered). Pick a text color that has
		// contrast against the node color so the speaker name is readable
		// on both light and dark canvases. Using the base `color` (alpha-
		// agnostic) is fine here  -  the underlying hue controls luminance.
		this.ctx.sk.fill(pickTextColor(color, this.ctx.theme));
		this.ctx.sk.textSize(Math.max(8, this.minDim * NODE_LABEL_RATIO));
		this.ctx.sk.textAlign(this.ctx.sk.CENTER, this.ctx.sk.CENTER);
		// Agent speakers carry long generated identifiers that no node is wide
		// enough to show. Shortening keeps a crowded network readable; the full
		// name is still in the tooltip.
		const label = this.ctx.config.turnNetworkShortLabels
			? node.speaker.slice(0, SHORT_LABEL_CHARS)
			: this.truncateLabel(node.speaker, node.radius * 1.6);
		this.ctx.sk.text(label, node.x, node.y);
	}

	private drawEdge(edge: EdgeLayout, layout: Layout, highlight: boolean): void {
		const fromNode = layout.nodeMap.get(edge.from);
		const toNode = layout.nodeMap.get(edge.to);
		if (!fromNode || !toNode) return;

		const statsMode = this.ctx.config.turnNetworkStatisticalMode;

		let edgeColor: p5.Color;
		if (statsMode) {
			// Positive residuals (above-chance transitions) in the accent
			// token; negative residuals (unexpectedly rare transitions) in
			// the danger token. Alpha scales with |z| clamped to [1.96, 5].
			const baseHex = edge.adjRes >= 0 ? this.ctx.theme.accent : this.ctx.theme.danger;
			const magnitude = Math.min(Z_MAX_VIS, Math.max(Z_SIGNIFICANT, Math.abs(edge.adjRes)));
			const alphaT = (magnitude - Z_SIGNIFICANT) / (Z_MAX_VIS - Z_SIGNIFICANT);
			const alpha = highlight ? 255 : Math.round(120 + alphaT * 120);
			edgeColor = this.ctx.sk.color(baseHex);
			edgeColor.setAlpha(alpha);
		} else {
			const baseEdgeColor = fromNode.user?.color || DEFAULT_SPEAKER_COLOR;
			const resolvedEdgeColor = getDominantCodeColor(edge.turnStartPoints, baseEdgeColor, this.ctx.codeColorMap, this.ctx.config.codeColorMode);
			edgeColor = this.ctx.sk.color(resolvedEdgeColor);
			edgeColor.setAlpha(highlight ? 255 : 150);
		}
		const weight = this.edgeWeight(edge.weight, layout.maxWeight) + (highlight ? 1 : 0);

		// Negative residuals: dash the edge to signal "unexpectedly rare"
		// visually (in addition to color). Canvas 2D supports setLineDash.
		const sk2d = this.ctx.sk.drawingContext as CanvasRenderingContext2D;
		const prevDash = sk2d.getLineDash();
		if (statsMode && edge.adjRes < 0) {
			sk2d.setLineDash([6, 4]);
		}

		this.ctx.sk.stroke(edgeColor);
		this.ctx.sk.strokeWeight(weight);
		this.ctx.sk.noFill();

		if (edge.isSelfLoop) {
			const loop = getSelfLoopGeometry(fromNode, layout.centerX, layout.centerY, this.selfLoopRadius);
			this.ctx.sk.arc(loop.cx, loop.cy, loop.radius * 2, loop.radius * 2, loop.arcStart, loop.arcStop);

			const endX = loop.cx + loop.radius * Math.cos(loop.arcStop);
			const endY = loop.cy + loop.radius * Math.sin(loop.arcStop);
			const tanX = -Math.sin(loop.arcStop);
			const tanY = Math.cos(loop.arcStop);
			// Arrowhead fills use the same color sans alpha-dash so self-loop
			// arrows stay solid even when the loop stroke is dashed.
			sk2d.setLineDash(prevDash);
			this.drawArrowhead(endX - tanX * ARROW_SIZE, endY - tanY * ARROW_SIZE, endX, endY, edgeColor, weight);
		} else {
			const geom = getCurvedEdgeGeometry(fromNode, toNode);
			if (!geom) {
				sk2d.setLineDash(prevDash);
				return;
			}

			this.ctx.sk.beginShape();
			this.ctx.sk.vertex(geom.startX, geom.startY);
			this.ctx.sk.quadraticVertex(geom.cpX, geom.cpY, geom.endX, geom.endY);
			this.ctx.sk.endShape();

			// Restore dash before filled arrowhead so it renders solid.
			sk2d.setLineDash(prevDash);
			this.drawArrowhead(geom.cpX, geom.cpY, geom.endX, geom.endY, edgeColor, weight);

			// Edge label at bezier midpoint. In statistical mode show the
			// z-score (e.g. z=2.8); otherwise the raw weight.
			const lx = 0.25 * geom.startX + 0.5 * geom.cpX + 0.25 * geom.endX;
			const ly = 0.25 * geom.startY + 0.5 * geom.cpY + 0.25 * geom.endY;
			const labelText = statsMode ? `z=${edge.adjRes.toFixed(1)}` : String(edge.weight);
			const pillWidth = statsMode ? 34 : 20;
			this.ctx.sk.noStroke();
			const pillBg = this.ctx.sk.color(this.ctx.theme.bg);
			pillBg.setAlpha(200);
			this.ctx.sk.fill(pillBg);
			this.ctx.sk.rect(lx - pillWidth / 2, ly - 7, pillWidth, 14, 3);
			this.ctx.sk.fill(this.ctx.theme.fg);
			this.ctx.sk.textSize(Math.max(7, this.minDim * EDGE_LABEL_RATIO));
			this.ctx.sk.textAlign(this.ctx.sk.CENTER, this.ctx.sk.CENTER);
			this.ctx.sk.text(labelText, lx, ly);
		}

		// Belt-and-suspenders restore in case we returned through the self
		// loop branch without hitting the else branch.
		sk2d.setLineDash(prevDash);
	}

	private drawArrowhead(fromX: number, fromY: number, toX: number, toY: number, color: p5.Color, weight: number): void {
		const angle = Math.atan2(toY - fromY, toX - fromX);
		const size = ARROW_SIZE + weight * 0.5;
		this.ctx.sk.fill(color);
		this.ctx.sk.noStroke();
		this.ctx.sk.beginShape();
		this.ctx.sk.vertex(toX, toY);
		this.ctx.sk.vertex(toX - size * Math.cos(angle - Math.PI / 6), toY - size * Math.sin(angle - Math.PI / 6));
		this.ctx.sk.vertex(toX - size * Math.cos(angle + Math.PI / 6), toY - size * Math.sin(angle + Math.PI / 6));
		this.ctx.sk.endShape(this.ctx.sk.CLOSE);
	}

	private drawHighlighted(hovered: HoveredElement, layout: Layout): void {
		if (hovered.type === 'node') {
			for (const edge of layout.edges) {
				if (edge.from === hovered.speaker || edge.to === hovered.speaker) {
					this.drawEdge(edge, layout, true);
				}
			}
			this.drawNode(hovered.node, true);
		} else {
			this.drawEdge(hovered.edge, layout, true);
			const fromNode = layout.nodeMap.get(hovered.edge.from);
			const toNode = layout.nodeMap.get(hovered.edge.to);
			if (fromNode) this.drawNode(fromNode, true);
			if (toNode && toNode !== fromNode) this.drawNode(toNode, true);
		}
	}

	private edgeWeight(weight: number, maxWeight: number): number {
		return this.ctx.sk.map(weight, 1, Math.max(maxWeight, 1), MIN_EDGE_WIDTH, MAX_EDGE_WIDTH, true);
	}

	private truncateLabel(text: string, maxWidth: number): string {
		if (this.ctx.sk.textWidth(text) <= maxWidth) return text;
		// Hard clip with no ellipsis: spend the width on real letters, then drop one
		// more so the label sits a touch inside the circle rather than flush to it.
		let t = text;
		while (t.length > 0 && this.ctx.sk.textWidth(t) > maxWidth) t = t.slice(0, -1);
		return t.slice(0, -1);
	}

	// --- Hover detection ---

	private findHovered(layout: Layout): HoveredElement | null {
		if (!this.ctx.sk.overRect(this.bounds.x, this.bounds.y, this.bounds.width, this.bounds.height)) {
			return null;
		}
		const mx = this.ctx.sk.mouseX;
		const my = this.ctx.sk.mouseY;

		for (const node of layout.nodes) {
			const dx = mx - node.x;
			const dy = my - node.y;
			if (dx * dx + dy * dy <= node.radius * node.radius) {
				return { type: 'node', speaker: node.speaker, snippetPoints: node.turnStartPoints, node };
			}
		}

		for (const edge of layout.edges) {
			if (this.isNearEdge(mx, my, edge, layout)) {
				return { type: 'edge', speaker: edge.from, snippetPoints: edge.turnStartPoints, edge };
			}
		}

		return null;
	}

	private isNearEdge(mx: number, my: number, edge: EdgeLayout, layout: Layout): boolean {
		const fromNode = layout.nodeMap.get(edge.from);
		const toNode = layout.nodeMap.get(edge.to);
		if (!fromNode || !toNode) return false;

		if (edge.isSelfLoop) {
			const loop = getSelfLoopGeometry(fromNode, layout.centerX, layout.centerY, this.selfLoopRadius);
			const dist = Math.sqrt((mx - loop.cx) ** 2 + (my - loop.cy) ** 2);
			return Math.abs(dist - loop.radius) < EDGE_HIT_TOLERANCE;
		}

		const geom = getCurvedEdgeGeometry(fromNode, toNode);
		if (!geom) return false;

		for (let t = 0; t <= 1; t += 0.1) {
			const mt = 1 - t;
			const px = mt * mt * geom.startX + 2 * mt * t * geom.cpX + t * t * geom.endX;
			const py = mt * mt * geom.startY + 2 * mt * t * geom.cpY + t * t * geom.endY;
			if ((mx - px) ** 2 + (my - py) ** 2 < EDGE_HIT_TOLERANCE_SQ) return true;
		}

		return false;
	}

	// --- Tooltips ---

	/**
	 * Strip along the bottom of the panel with one tick per turn start, so every
	 * turn is visible even when the tooltip list has to stop at "+N more".
	 */
	private drawTurnStartRug(hovered: HoveredElement): void {
		const { startTime, endTime } = this.ctx.timeline;
		const range = endTime - startTime;
		if (range <= 0 || hovered.snippetPoints.length === 0) return;

		const sk = this.ctx.sk;
		const x0 = this.bounds.x + RUG_SIDE_PADDING;
		const x1 = this.bounds.x + this.bounds.width - RUG_SIDE_PADDING;
		const y = this.bounds.y + this.bounds.height - RUG_BOTTOM_OFFSET;
		const color = this.ctx.userMap.get(hovered.speaker)?.color || DEFAULT_SPEAKER_COLOR;

		sk.stroke(this.ctx.theme.border);
		sk.strokeWeight(1);
		sk.line(x0, y, x1, y);

		sk.stroke(color);
		sk.strokeWeight(1.5);
		for (const p of hovered.snippetPoints) {
			const x = sk.map(p.startTime, startTime, endTime, x0, x1, true);
			sk.line(x, y - RUG_HEIGHT, x, y);
		}

		const isUntimed = this.ctx.transcript.timingMode === 'untimed';
		const label = (t: number) => (isUntimed ? `word ${Math.round(t)}` : formatTimeCompact(t));
		sk.noStroke();
		sk.fill(this.ctx.theme.fgMuted);
		sk.textSize(RUG_LABEL_SIZE);
		sk.textAlign(sk.LEFT, sk.TOP);
		sk.text(label(startTime), x0, y + 3);
		sk.textAlign(sk.RIGHT, sk.TOP);
		sk.text(label(endTime), x1, y + 3);
	}

	/** Opening words of a turn, escaped, with an ellipsis only when the turn runs longer. */
	private turnPreview(turn: number, data: NetworkData): string {
		const preview = data.turnPreviews.get(turn) ?? '';
		const truncated = (data.turnWordCounts.get(turn) ?? 0) > preview.split(' ').length;
		return escapeHtml(preview) + (truncated ? '…' : '');
	}

	/**
	 * Fixed-width muted prefix column, so every turn's text starts at the same x
	 * whether the prefix is a short time, a long one, or the reply arrow.
	 */
	private prefixColumn(text: string, widthCh: number, align: 'left' | 'right' = 'left'): string {
		return `<span style="display: inline-block; width: ${widthCh}ch; margin-right: 0.6em; text-align: ${align}; font-variant-numeric: tabular-nums; ${TOOLTIP_MUTED_STYLE}">${text}</span>`;
	}

	private turnRowsHtml(hovered: HoveredElement, data: NetworkData, availablePx: number): string {
		let points = hovered.snippetPoints;
		// Edges are already narrowed by search in buildLayout; narrow node lists the same way.
		if (hovered.type === 'node' && data.searchMatchingTurns) {
			const matching = data.searchMatchingTurns;
			points = points.filter((p) => matching.has(p.turnNumber));
		}
		if (points.length === 0) return '';

		// An edge row is two lines: what the source said, then how the target replied.
		const linesPerRow = hovered.type === 'edge' ? 2 : 1;
		const fitRows = Math.floor((availablePx - TOOLTIP_CHROME_PX) / (TOOLTIP_ROW_PX * linesPerRow));
		const maxRows = Math.max(TOOLTIP_MIN_ROWS, fitRows);
		// Reserve the last row for "+N more" when the list does not fit.
		const shown = points.length <= maxRows ? points : points.slice(0, maxRows - 1);

		// Untimed transcripts have no time column; edges still need one for the reply arrow.
		const isUntimed = this.ctx.transcript.timingMode === 'untimed';
		const times = shown.map((p) => (isUntimed ? '' : formatTimeCompact(p.startTime)));
		const widthCh = Math.max(hovered.type === 'edge' ? 1 : 0, ...times.map((t) => t.length));

		const rows = shown.map((p, i) => {
			const time = widthCh > 0 ? this.prefixColumn(times[i], widthCh) : '';
			if (hovered.type === 'node') {
				return `<span style="${TOOLTIP_ROW_STYLE}">${time}${this.turnPreview(p.turnNumber, data)}</span>`;
			}
			// Edge points are the target's turn starts; the source's turn is the one before.
			const prev = data.previousTurn.get(p.turnNumber);
			const source = prev != null ? this.turnPreview(prev, data) : '';
			return (
				`<span style="${TOOLTIP_ROW_STYLE}">${time}${source}</span>` +
				`<span style="${TOOLTIP_ROW_STYLE}">${this.prefixColumn('↳', widthCh, 'right')}${this.turnPreview(p.turnNumber, data)}</span>`
			);
		});
		const remaining = points.length - shown.length;
		if (remaining > 0) {
			rows.push(`<span style="${TOOLTIP_ROW_STYLE}; ${TOOLTIP_MUTED_STYLE}">+${remaining} more turn${remaining !== 1 ? 's' : ''}</span>`);
		}
		return `<span style="display: block; margin-top: 6px; border-top: 1px solid currentColor; opacity: 0.25"></span>` + rows.join('');
	}

	private showTooltipFor(hovered: HoveredElement, layout: Layout, data: NetworkData): void {
		const baseTooltipColor = this.ctx.userMap.get(hovered.speaker)?.color || DEFAULT_SPEAKER_COLOR;
		const color = getDominantCodeColor(hovered.snippetPoints, baseTooltipColor, this.ctx.codeColorMap, this.ctx.config.codeColorMode);
		let content: string;

		const statsMode = this.ctx.config.turnNetworkStatisticalMode;
		const unit = this.ctx.config.turnNetworkWeightByWords ? 'word' : 'transition';
		const plural = (n: number) => `${n} ${unit}${n !== 1 ? 's' : ''}`;

		if (hovered.type === 'node') {
			// Sum the underlying count (or wordCount)  -  edge.weight changes
			// meaning in statistical mode and would give nonsense totals.
			const weightByWords = this.ctx.config.turnNetworkWeightByWords;
			let initiated = 0;
			let received = 0;
			for (const edge of layout.edges) {
				const w = weightByWords ? edge.wordCount : edge.count;
				if (edge.from === hovered.speaker) initiated += w;
				if (edge.to === hovered.speaker) received += w;
			}
			content =
				`<b>${hovered.speaker}</b>\n` +
				`<span style="font-size: 0.85em; opacity: 0.7">` +
				(this.ctx.transcript.sourceKind === 'ai'
					? `Called ${plural(initiated)}  ·  Returned ${plural(received)}</span>`
					: `Initiated ${plural(initiated)}  ·  Received ${plural(received)}</span>`);
		} else {
			// Edge tooltip. In statistical mode, lead with the z-score and a
			// plain-language label of what "significant" means here.
			const edge = hovered.edge;
			if (statsMode) {
				const dir = edge.adjRes >= 0 ? 'above chance' : 'below chance';
				content =
					`<b>${edge.from} → ${edge.to}</b>\n` +
					`<span style="font-size: 0.85em; opacity: 0.7">` +
					`z = ${edge.adjRes.toFixed(2)} (${dir})  ·  ${plural(edge.count)}</span>`;
			} else {
				content = `<b>${edge.from} → ${edge.to}</b>\n` + `<span style="font-size: 0.85em; opacity: 0.7">${plural(edge.count)}</span>`;
			}
		}

		const canvasBottom = this.bounds.y + this.bounds.height;
		const canvasHeight = this.ctx.sk.height;
		// Pin node tooltips to whichever side of the circle has more room so they
		// never cover the node, and size the turn list to that room.
		if (hovered.type === 'node') {
			const { node } = hovered;
			const spaceAbove = node.y - node.radius - TOOLTIP_MARGIN_PX;
			const spaceBelow = canvasHeight - (node.y + node.radius) - TOOLTIP_MARGIN_PX;
			const above = spaceAbove >= spaceBelow;
			content += this.turnRowsHtml(hovered, data, above ? spaceAbove : spaceBelow);
			const anchorY = above ? node.y - node.radius : node.y + node.radius;
			showTooltip(node.x, anchorY, content, color, canvasBottom, above ? 'above' : 'below');
		} else {
			const my = this.ctx.sk.mouseY;
			const spaceAbove = my - TOOLTIP_MARGIN_PX;
			const spaceBelow = canvasHeight - my - TOOLTIP_MARGIN_PX;
			const above = spaceAbove >= spaceBelow;
			content += this.turnRowsHtml(hovered, data, above ? spaceAbove : spaceBelow);
			showTooltip(this.ctx.sk.mouseX, my, content, color, canvasBottom, above ? 'above' : 'below');
		}
	}
}

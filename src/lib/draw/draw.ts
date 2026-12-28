import { get } from 'svelte/store';
import type { IgsSketch } from '../p5/igs-sketch-instance';
import { DataPoint } from '../../models/dataPoint';
import { TurnChart } from './turn-chart';
import { ContributionCloud } from './contribution-cloud';
import { SpeakerGarden } from './speaker-garden';
import { SpeakerHeatmap } from './speaker-heatmap';
import { TurnNetwork } from './turn-network';
import { WordRain } from './word-rain';
import { TurnLengthDistribution } from './turn-length-distribution';
import { SpeakerFingerprint } from './speaker-fingerprint';
import { QuestionFlow } from './question-flow';
import { WordJourney } from './word-journey';
import HoverStore from '../../stores/hoverStore';
import { resetTooltipFrame, finalizeTooltipFrame } from '../../stores/tooltipStore';
import type { Bounds } from './types/bounds';
import { CANVAS_SPACING } from '../constants/ui';
import { DrawContext } from './draw-context';
import { dashboardLayout } from './dashboard-layout';
import { canRenderDashboard, dashboardUnavailableReason } from './dashboard-capacity';
import type { VizStoreType } from '../../stores/vizStore';

interface DrawResult {
	hover: DataPoint | null;
	hoveredSpeaker: string | null;
	arrayOfFirstWords: DataPoint[];
	overflowBounds: Bounds[];
	/** Panel key that produced the hover (for turn-level cross-highlight) */
	hoverSource?: string;
	/** Turn numbers involved in a turn-network edge hover */
	edgeTurns?: number[] | null;
}

const emptyResult: DrawResult = { hover: null, hoveredSpeaker: null, arrayOfFirstWords: [], overflowBounds: [] };

function result(overrides: Partial<DrawResult>): DrawResult {
	return { ...emptyResult, ...overrides };
}

function sameItems<T>(a: readonly T[], b: readonly T[], same: (x: T, y: T) => boolean = Object.is): boolean {
	return a === b || (a.length === b.length && a.every((item, i) => same(item, b[i])));
}

function sameBounds(a: Bounds, b: Bounds): boolean {
	return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** Panels that produce turn-level (not just speaker-level) cross-highlighting */
const TURN_LEVEL_SOURCES = new Set(['turnChart', 'contributionCloud', 'speakerHeatmap']);

const TOGGLE_TO_PANEL: [keyof VizStoreType, string][] = [
	['speakerGardenToggle', 'speakerGarden'],
	['turnChartToggle', 'turnChart'],
	['contributionCloudToggle', 'contributionCloud'],
	['turnNetworkToggle', 'turnNetwork'],
	['wordRainToggle', 'wordRain'],
	['speakerHeatmapToggle', 'speakerHeatmap'],
	['turnLengthToggle', 'turnLength'],
	['speakerFingerprintToggle', 'speakerFingerprint'],
	['questionFlowToggle', 'questionFlow'],
	['wordJourneyToggle', 'wordJourney']
];

export class Draw {
	sk: IgsSketch;

	constructor(sketch: IgsSketch) {
		this.sk = sketch;
	}

	drawViz(): void {
		resetTooltipFrame();

		const ctx = new DrawContext(this.sk);

		let drawResult: DrawResult;
		const activePanel = TOGGLE_TO_PANEL.find(([toggle]) => ctx.config[toggle]);

		if (activePanel) {
			drawResult = this.updatePanel(activePanel[1], this.getFullScreenBounds(), ctx);
		} else if (canRenderDashboard(ctx.transcript.wordArray?.length ?? 0)) {
			drawResult = this.drawDashboard(ctx);
		} else {
			this.drawDashboardUnavailable(ctx);
			drawResult = result({});
		}

		this.applyDrawResult(drawResult, !activePanel);
		finalizeTooltipFrame();
	}

	/** Write draw results to stores. Single place for all store writes per frame. */
	applyDrawResult(r: DrawResult, isDashboard: boolean): void {
		// Compute cross-highlight fields for next frame
		let highlightSpeaker: string | null = null;
		let highlightTurn: number | null = null;
		let highlightTurns: number[] | null = null;

		if (isDashboard) {
			highlightSpeaker = r.hoveredSpeaker ?? null;
			if (r.edgeTurns && r.edgeTurns.length > 0) {
				// Edge hover in turn network: highlight specific turns, not speaker
				highlightTurns = r.edgeTurns;
				highlightSpeaker = null;
			} else if (highlightSpeaker && r.hoverSource && TURN_LEVEL_SOURCES.has(r.hoverSource) && r.hover) {
				highlightTurn = r.hover.turnNumber;
			}
		}

		const next = {
			hoveredDataPoint: r.hover,
			hoveredSpeaker: r.hoveredSpeaker,
			arrayOfFirstWords: r.arrayOfFirstWords,
			overflowBounds: r.overflowBounds,
			dashboardHighlightSpeaker: highlightSpeaker,
			dashboardHighlightTurn: highlightTurn,
			dashboardHighlightAllTurns: highlightTurns
		};
		const prev = get(HoverStore);
		const unchanged =
			prev.hoveredDataPoint === next.hoveredDataPoint &&
			prev.hoveredSpeaker === next.hoveredSpeaker &&
			sameItems(prev.arrayOfFirstWords, next.arrayOfFirstWords) &&
			sameItems(prev.overflowBounds, next.overflowBounds, sameBounds) &&
			prev.dashboardHighlightSpeaker === next.dashboardHighlightSpeaker &&
			prev.dashboardHighlightTurn === next.dashboardHighlightTurn &&
			sameItems(prev.dashboardHighlightAllTurns ?? [], next.dashboardHighlightAllTurns ?? []);
		if (!unchanged) HoverStore.set(next);
	}

	updatePanel(key: string, bounds: Bounds, ctx: DrawContext): DrawResult {
		switch (key) {
			case 'speakerGarden':
				return this.updateSpeakerGarden(bounds, ctx);
			case 'turnChart':
				return this.updateTurnChart(bounds, ctx);
			case 'contributionCloud':
				return this.updateContributionCloud(bounds, ctx);
			case 'turnNetwork':
				return this.updateTurnNetwork(bounds, ctx);
			case 'wordRain':
				return this.updateWordRain(bounds, ctx);
			case 'speakerHeatmap':
				return this.updateSpeakerHeatmap(bounds, ctx);
			case 'turnLength':
				return this.updateTurnLengthDistribution(bounds, ctx);
			case 'speakerFingerprint':
				return this.updateSpeakerFingerprint(bounds, ctx);
			case 'questionFlow':
				return this.updateQuestionFlow(bounds, ctx);
			case 'wordJourney':
				return this.updateWordJourney(bounds, ctx);
			default:
				return result({});
		}
	}

	updateSpeakerGarden(pos: Bounds, ctx: DrawContext): DrawResult {
		const garden = new SpeakerGarden(ctx, pos);
		const { hoveredSpeaker } = garden.draw(this.sk.dynamicData.getDynamicArrayForSpeakerGarden());
		return result({ hoveredSpeaker, arrayOfFirstWords: garden.localArrayOfFirstWords });
	}

	updateTurnChart(pos: Bounds, ctx: DrawContext): DrawResult {
		const turnChart = new TurnChart(ctx, pos);
		const { hoveredSpeaker } = turnChart.draw(this.sk.dynamicData.getDynamicArrayForTurnChart());
		// Prefer a hovered bubble / annotation. Otherwise, if the cursor is over
		// empty timeline space, synthesize a seek point at the time under the
		// cursor so a click plays from there (original turn-chart behavior).
		const selectedTurn = turnChart.userSelectedTurn.turn;
		let hover: DataPoint | null = (selectedTurn ? selectedTurn[0] : null) ?? turnChart.annotationHover ?? null;
		// Only the full-screen turn chart seeks on empty-timeline clicks; in a
		// dashboard panel a synthetic time-seek would muddy cross-highlighting.
		if (!hover && ctx.config.turnChartToggle && turnChart.cursorPlayheadTime !== null) {
			hover = new DataPoint(hoveredSpeaker ?? '', -1, '', turnChart.cursorPlayheadTime, turnChart.cursorPlayheadTime);
		}
		return result({ hover, hoveredSpeaker });
	}

	updateSpeakerHeatmap(pos: Bounds, ctx: DrawContext): DrawResult {
		const heatmap = new SpeakerHeatmap(ctx, pos);
		const { hoveredCell, hoveredSpeaker } = heatmap.draw(this.sk.dynamicData.getProcessedWords(true));
		return result({ hover: hoveredCell, hoveredSpeaker });
	}

	updateTurnLengthDistribution(pos: Bounds, ctx: DrawContext): DrawResult {
		const viz = new TurnLengthDistribution(ctx, pos);
		const { snippetPoints, hoveredSpeaker } = viz.draw(this.sk.dynamicData.getTurnSummaries());
		return result({ arrayOfFirstWords: snippetPoints, hoveredSpeaker });
	}

	updateTurnNetwork(pos: Bounds, ctx: DrawContext): DrawResult {
		const turnNetwork = new TurnNetwork(ctx, pos);
		const { snippetPoints, hoveredSpeaker, edgeTurns } = turnNetwork.draw(this.sk.dynamicData.getDynamicArrayForTurnNetwork());
		return result({ arrayOfFirstWords: snippetPoints, hoveredSpeaker, edgeTurns });
	}

	updateWordRain(pos: Bounds, ctx: DrawContext): DrawResult {
		const wordRain = new WordRain(ctx, pos);
		const { hoveredOccurrences, hoveredSpeaker, hasOverflow } = wordRain.draw(this.sk.dynamicData.getProcessedWords(true));
		return result({ arrayOfFirstWords: hoveredOccurrences, hoveredSpeaker, overflowBounds: hasOverflow ? [pos] : [] });
	}

	updateContributionCloud(pos: Bounds, ctx: DrawContext): DrawResult {
		const contributionCloud = new ContributionCloud(ctx, pos);
		const { hoveredWord, hasOverflow, hoveredSpeaker } = contributionCloud.draw(this.sk.dynamicData.getDynamicArraySortedForContributionCloud());
		return result({ hover: hoveredWord ?? null, overflowBounds: hasOverflow ? [pos] : [], hoveredSpeaker });
	}

	updateSpeakerFingerprint(pos: Bounds, ctx: DrawContext): DrawResult {
		const fingerprint = new SpeakerFingerprint(ctx, pos);
		const { snippetPoints, hoveredSpeaker } = fingerprint.draw(this.sk.dynamicData.getSpeakerFingerprints(ctx.config.scaleToVisibleData));
		return result({ arrayOfFirstWords: snippetPoints, hoveredSpeaker });
	}

	updateQuestionFlow(pos: Bounds, ctx: DrawContext): DrawResult {
		const viz = new QuestionFlow(ctx, pos);
		const { hoveredDataPoint, hoveredSpeaker } = viz.draw(this.sk.dynamicData.getQuestionAnswerPairs());
		return result({ hover: hoveredDataPoint, hoveredSpeaker });
	}

	updateWordJourney(pos: Bounds, ctx: DrawContext): DrawResult {
		const viz = new WordJourney(ctx, pos);
		const { hoveredDataPoint, hoveredSpeaker } = viz.draw(this.sk.dynamicData.getWordJourney(ctx.config.wordToSearch));
		return result({ hover: hoveredDataPoint, hoveredSpeaker });
	}

	drawDashboardUnavailable(ctx: DrawContext): void {
		const reason = dashboardUnavailableReason(ctx.transcript.wordArray?.length ?? 0);
		if (!reason) return;

		const sk = this.sk;
		sk.push();
		sk.noStroke();
		sk.fill(ctx.theme.fgMuted);
		sk.textAlign(sk.CENTER, sk.CENTER);
		sk.textSize(14);
		sk.text(reason, sk.width * 0.5, sk.height * 0.5, sk.width * 0.6);
		sk.pop();
	}

	drawDashboard(ctx: DrawContext): DrawResult {
		const panels = ctx.config.dashboardPanels;
		const boundsArray = this.getDashboardLayout(panels.length);
		this.drawDashboardDividers(boundsArray, panels.length, ctx);

		let mergedHover: DataPoint | null = null;
		let mergedHoveredSpeaker: string | null = null;
		let hoverSource: string | undefined;
		let mergedEdgeTurns: number[] | null | undefined;
		const mergedArrayOfFirstWords: DataPoint[] = [];
		const mergedOverflowBounds: Bounds[] = [];

		for (let i = 0; i < panels.length; i++) {
			const panelResult = this.updatePanel(panels[i], boundsArray[i], ctx);
			const hasHover = panelResult.hover != null || panelResult.hoveredSpeaker != null;

			if (!hoverSource && hasHover) {
				hoverSource = panels[i];
			}
			mergedHover ??= panelResult.hover;
			mergedHoveredSpeaker ??= panelResult.hoveredSpeaker;
			mergedEdgeTurns ??= panelResult.edgeTurns;
			mergedArrayOfFirstWords.push(...panelResult.arrayOfFirstWords);
			mergedOverflowBounds.push(...panelResult.overflowBounds);
		}

		return {
			hover: mergedHover,
			hoveredSpeaker: mergedHoveredSpeaker,
			arrayOfFirstWords: mergedArrayOfFirstWords,
			overflowBounds: mergedOverflowBounds,
			hoverSource,
			edgeTurns: mergedEdgeTurns ?? null
		};
	}

	drawDashboardDividers(boundsArray: Bounds[], count: number, ctx: DrawContext): void {
		this.sk.stroke(ctx.theme.border);
		this.sk.strokeWeight(2);
		const gap = CANVAS_SPACING;

		if (count === 2) {
			// Vertical divider between two side-by-side panels
			const verticalX = boundsArray[0].x + boundsArray[0].width + gap / 2;
			this.sk.line(verticalX, 0, verticalX, this.sk.height);
		} else if (count === 3) {
			// Horizontal divider below top panel + vertical divider in bottom half
			const horizontalY = boundsArray[0].y + boundsArray[0].height + gap / 2;
			const verticalX = boundsArray[1].x + boundsArray[1].width + gap / 2;
			this.sk.line(0, horizontalY, this.sk.width, horizontalY);
			this.sk.line(verticalX, horizontalY, verticalX, this.sk.height);
		} else if (count === 4) {
			// Cross: horizontal divider between rows + vertical divider between columns
			const horizontalY = boundsArray[0].y + boundsArray[0].height + gap / 2;
			const verticalX = boundsArray[0].x + boundsArray[0].width + gap / 2;
			this.sk.line(0, horizontalY, this.sk.width, horizontalY);
			this.sk.line(verticalX, 0, verticalX, this.sk.height);
		}
	}

	/**
	 * Get bounds for full screen visualization.
	 * Returns { x, y, width, height } where x,y is top-left and width,height are dimensions.
	 */
	getFullScreenBounds(): Bounds {
		const padding = CANVAS_SPACING;
		return {
			x: padding,
			y: padding,
			width: this.sk.width - padding * 2,
			height: this.sk.height - padding * 2
		};
	}

	/**
	 * Get bounds for dashboard layout with variable panel count.
	 * 2 panels: side-by-side
	 * 3 panels: 1 top full-width + 2 bottom
	 * 4 panels: 2x2 grid
	 */
	getDashboardLayout(count: number): Bounds[] {
		return dashboardLayout(this.sk.width, this.sk.height, count);
	}
}

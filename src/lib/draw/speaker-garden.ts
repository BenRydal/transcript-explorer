/**
 * Speaker Garden Visualization
 *
 * Displays speaker contributions as flowers.
 * - Stalk height = number of turns
 * - Flower size = number of words
 * - Color = speaker color
 *
 * Flower rendering (stalks, leaves, petals) is handled by flower-drawing.ts.
 */

import type p5 from 'p5';
import { showTooltip } from '../../stores/tooltipStore';
import type { DataPoint } from '../../models/dataPoint';
import type { Bounds } from './types/bounds';
import { normalizeWord } from '../core/string-utils';
import { withDimming, disposeGraphics, getCrossHighlight, getDominantCodeColor, type CrossHighlight } from './draw-utils';
import { memo, registerVizCacheReset } from './viz-cache-registry';
import { CANVAS_FONT_FAMILY, CANVAS_SPACING } from '../constants/ui';
import { drawFlower, BLOOM_REACH_PER_SIZE } from './flower-drawing';
import { DrawContext, scaleSource } from './draw-context';
import { flowerSize, stemFraction } from './garden-scaling';
import { speakerHeading, speakerLabel } from '../speakers/speaker-labels';
import { fitLabel } from './lane-layout';

const LABEL_STRIP_HEIGHT = 58;
const LABEL_STRIP_MAX_SHARE = 0.18;
const MIN_LABEL_STRIP = 24;
const LABEL_GAP = 6;
/** Share of the panel height kept above the turns axis for the tallest bloom. */
const HEADROOM_SHARE = 0.15;
/** Smallest headroom in pixels, for short panels. */
const MIN_HEADROOM = 25;

interface SpeakerMetrics {
	numOfTurns: number;
	numOfWords: number;
	bloomSize: number;
}

interface FlowerSpot {
	x: number;
	y: number;
	size: number;
	speaker: string;
	metrics: SpeakerMetrics;
	words: DataPoint[];
	color: p5.Color;
}

const turnCounts = new WeakMap<DataPoint[], number>();

let picture: { layer: p5.Graphics; owner: p5; width: number; height: number } | null = null;

registerVizCacheReset(() => {
	disposeGraphics(picture?.layer);
	picture = null;
});

function pictureFor(sk: p5): p5.Graphics {
	if (picture?.owner === sk && picture.width === sk.width && picture.height === sk.height) return picture.layer;
	disposeGraphics(picture?.layer);
	picture = { layer: sk.createGraphics(sk.width, sk.height), owner: sk, width: sk.width, height: sk.height };
	picture.layer.textFont(CANVAS_FONT_FAMILY);
	return picture.layer;
}

export class SpeakerGarden {
	ctx: DrawContext;
	largestNumOfWordsByASpeaker: number;
	largestNumOfTurnsByASpeaker: number;
	localArrayOfFirstWords: DataPoint[];
	bounds: Bounds;
	slotSpacing: number;
	/** The largest flower size; every flower is scaled up to it. */
	maxBloomSize: number;
	xPosCurFlower: number;
	yPosTop: number;
	yPosBottom: number;
	/** Space kept above the turns axis for the tallest flower's bloom. */
	headroom: number;
	hoveredSpeaker: string | null;
	private isAi: boolean;
	private showLabels: boolean;
	private labelStrip: number;
	private labelSize: number;

	constructor(ctx: DrawContext, pos: Bounds) {
		this.ctx = ctx;
		this.isAi = ctx.transcript.sourceKind === 'ai';
		const requestedStrip = Math.min(LABEL_STRIP_HEIGHT, pos.height * LABEL_STRIP_MAX_SHARE);
		this.showLabels = ctx.config.speakerGardenLabels !== false && requestedStrip >= MIN_LABEL_STRIP;
		this.labelStrip = this.showLabels ? requestedStrip : 0;
		this.labelSize = Math.max(8, Math.min(12, pos.height * 0.026));
		// When scaleToVisibleData is enabled, we'll compute these in draw() from visible data
		if (this.ctx.config.scaleToVisibleData) {
			this.largestNumOfWordsByASpeaker = 0;
			this.largestNumOfTurnsByASpeaker = 0;
		} else {
			const source = scaleSource(this.ctx);
			this.largestNumOfWordsByASpeaker = source.largestNumOfWordsByASpeaker;
			this.largestNumOfTurnsByASpeaker = source.largestNumOfTurnsByASpeaker;
		}
		this.localArrayOfFirstWords = [];
		this.bounds = pos;
		this.slotSpacing = this.getSlotSpacing(pos.width);
		// A fixed share of the panel, so the axis keeps one height whatever the
		// speaker count or scale lock.
		this.headroom = Math.max(pos.height * HEADROOM_SHARE, MIN_HEADROOM);
		// Flower size tops out at the smaller of the slot (for whichever has more
		// speakers, the lock or the loaded transcript, so locked sizes match in
		// pixels) and what fits the headroom, so the top bloom stays on the panel.
		const sizingSpeakers = Math.max(this.ctx.users.length, this.ctx.scaleLock?.speakerCount ?? 0);
		this.maxBloomSize = Math.min(pos.width / (sizingSpeakers + 1), this.headroom / BLOOM_REACH_PER_SIZE);
		this.xPosCurFlower = pos.x + this.slotSpacing;
		this.yPosTop = pos.y;
		this.yPosBottom = pos.y + pos.height - this.labelStrip;
		this.hoveredSpeaker = null;
	}

	draw(sortedAnimationWordArray: Record<string, DataPoint[]>): { hoveredSpeaker: string | null } {
		const searchTerm = this.ctx.config.wordToSearch ? normalizeWord(this.ctx.config.wordToSearch) : undefined;
		this.hoveredSpeaker = null;

		// Compute max values from visible data when scaleToVisibleData is enabled
		if (this.ctx.config.scaleToVisibleData) {
			this.computeMaxFromVisibleData(sortedAnimationWordArray);
		}

		const crossHighlight = getCrossHighlight(this.ctx.sk, this.bounds, this.ctx.config.dashboardToggle, this.ctx.hover);
		const sk = this.ctx.sk;
		const layer = pictureFor(sk);
		const { scaleToVisibleData, speakerGardenLabels, codeColorMode } = this.ctx.config;
		const inputs = [
			layer,
			sortedAnimationWordArray,
			this.ctx.users,
			this.ctx.transcript,
			searchTerm,
			...Object.values(this.bounds),
			scaleToVisibleData,
			this.ctx.scaleLock?.id,
			speakerGardenLabels,
			codeColorMode && [...this.ctx.codeColorMap].join(),
			this.ctx.theme.fg,
			crossHighlight.speaker,
			crossHighlight.turns,
			globalThis.document?.fonts?.status
		];
		const spots = memo('garden', inputs, () => {
			layer.clear();
			return this.paintFlowers(layer, sortedAnimationWordArray, searchTerm, crossHighlight);
		});

		sk.image(layer, 0, 0);
		// Neighboring blooms can overlap: the one drawn last sits on top and wins.
		const spot = spots.findLast((s) => sk.overCircle(s.x, s.y, 2 * s.size * BLOOM_REACH_PER_SIZE));
		if (spot) {
			this.hoveredSpeaker = spot.speaker;
			this.drawSpeakerTooltip(spot.speaker, spot.metrics.numOfTurns, spot.metrics.numOfWords, spot.words, spot.color);
		}
		return { hoveredSpeaker: this.hoveredSpeaker };
	}

	private paintFlowers(
		paper: p5.Graphics,
		sortedAnimationWordArray: Record<string, DataPoint[]>,
		searchTerm: string | undefined,
		crossHighlight: CrossHighlight
	): FlowerSpot[] {
		const spots: FlowerSpot[] = [];
		this.drawFlowerGuideLines(paper);

		for (const key in sortedAnimationWordArray) {
			if (sortedAnimationWordArray[key].length) {
				const user = this.ctx.userMap.get(sortedAnimationWordArray[key][0].speaker);
				if (user?.enabled) {
					let wordsToVisualize = sortedAnimationWordArray[key];
					if (searchTerm) {
						wordsToVisualize = wordsToVisualize.filter((w) => normalizeWord(w.word).includes(searchTerm));
					}

					if (wordsToVisualize.length > 0) {
						const shouldDim =
							crossHighlight.active &&
							((crossHighlight.speaker != null && wordsToVisualize[0].speaker !== crossHighlight.speaker) ||
								(crossHighlight.turns != null && !wordsToVisualize.some((w) => crossHighlight.turns!.includes(w.turnNumber))));
						withDimming(paper.drawingContext, shouldDim, () => {
							const spot = this.drawViz(paper, wordsToVisualize);
							if (spot) spots.push(spot);
						});
					}
				}
			}
			this.xPosCurFlower += this.slotSpacing;
		}
		return spots;
	}

	drawViz(paper: p5.Graphics, tempTurnArray: DataPoint[]): FlowerSpot | null {
		const metrics = this.calculateMetrics(tempTurnArray);
		const user = this.ctx.userMap.get(tempTurnArray[0].speaker);
		if (!user) return null;
		const resolvedColor = getDominantCodeColor(tempTurnArray, user.color, this.ctx.codeColorMap, this.ctx.config.codeColorMode);
		return this.drawFlowerVisualization(paper, paper.color(resolvedColor), metrics, tempTurnArray);
	}

	calculateMetrics(tempTurnArray: DataPoint[]): SpeakerMetrics {
		const numOfTurns = this.calculateNumOfTurns(tempTurnArray);
		const numOfWords = tempTurnArray.length;
		return {
			numOfTurns,
			numOfWords,
			bloomSize: this.getBloomSize(numOfWords)
		};
	}

	drawFlowerVisualization(paper: p5.Graphics, color: p5.Color, metrics: SpeakerMetrics, tempTurnArray: DataPoint[]): FlowerSpot {
		const { bloomSize, numOfTurns } = metrics;
		const speaker = tempTurnArray[0]?.speaker || '';
		const top = this.yPosTop + this.headroom;
		const fraction = stemFraction(numOfTurns, this.largestNumOfTurnsByASpeaker, this.isAi);
		const yPos = this.yPosBottom - fraction * (this.yPosBottom - top);

		drawFlower(paper, {
			xPos: this.xPosCurFlower,
			yPos,
			bottomY: this.yPosBottom,
			bloomSize,
			color
		});

		if (this.showLabels) this.drawSpeakerLabel(paper, speaker);

		return { x: this.xPosCurFlower, y: yPos, size: bloomSize, speaker, metrics, words: tempTurnArray, color };
	}

	drawSpeakerLabel(sk: p5.Graphics, speaker: string): void {
		const y = this.yPosBottom + LABEL_GAP;

		sk.push();
		sk.noStroke();
		sk.fill(this.ctx.theme.fg);
		sk.textSize(this.labelSize);
		sk.textAlign(sk.CENTER, sk.TOP);
		const budget = this.slotSpacing * 1.6;
		sk.text(fitLabel(sk, speakerLabel(this.ctx.users, speaker).text, budget), this.xPosCurFlower, y);
		sk.pop();
	}

	drawFlowerGuideLines(paper: p5.Graphics): void {
		const top = this.yPosTop + this.headroom;
		const halfSpacing = CANVAS_SPACING / 2;
		const theme = this.ctx.theme;

		paper.stroke(theme.fg);
		paper.strokeWeight(2);
		paper.line(this.bounds.x, top, this.bounds.x, this.yPosBottom);
		paper.line(this.bounds.x - halfSpacing, top, this.bounds.x + halfSpacing, top);

		paper.fill(theme.fg);
		paper.noStroke();
		paper.textAlign(paper.LEFT, paper.BASELINE);
		paper.textSize(Math.max(10, Math.min(16, this.bounds.height * 0.04)));
		paper.text(`${this.largestNumOfTurnsByASpeaker} Turns`, this.bounds.x - halfSpacing, top - halfSpacing);
	}

	calculateNumOfTurns(objects: DataPoint[]): number {
		let turns = turnCounts.get(objects);
		if (turns === undefined) turnCounts.set(objects, (turns = new Set(objects.map((obj) => obj.turnNumber)).size));
		return turns;
	}

	drawSpeakerTooltip(speaker: string, numOfTurns: number, numOfWords: number, turnArray: DataPoint[], speakerColor: p5.Color): void {
		const MAX_FIRST_WORDS = 50;

		const firstWords = new Set<number>();
		const wordsToDisplay: string[] = [];

		turnArray.forEach((element) => {
			if (!firstWords.has(element.turnNumber)) {
				firstWords.add(element.turnNumber);
				this.localArrayOfFirstWords.push(element);
				wordsToDisplay.push(element.word);
			}
		});

		const totalWords = this.ctx.transcript.totalNumOfWords;
		const totalTurns = this.ctx.transcript.totalConversationTurns;
		const wordPercent = totalWords > 0 ? Math.round((numOfWords / totalWords) * 100) : 0;
		const turnPercent = totalTurns > 0 ? Math.round((numOfTurns / totalTurns) * 100) : 0;

		let firstWordsLine: string;
		if (wordsToDisplay.length <= MAX_FIRST_WORDS) {
			firstWordsLine = wordsToDisplay.join(', ');
		} else {
			const remaining = wordsToDisplay.length - MAX_FIRST_WORDS;
			firstWordsLine = wordsToDisplay.slice(0, MAX_FIRST_WORDS).join(', ') + `... (and ${remaining} more turns)`;
		}

		const statsLine = `${numOfWords} total words (${wordPercent}%)\n${numOfTurns} turns (${turnPercent}%)`;
		const tooltipContent = `${speakerHeading(this.ctx.users, speaker)}\n<b>First word of each turn:</b>\n${firstWordsLine}\n\n${statsLine}`;

		showTooltip(this.ctx.sk.mouseX, this.ctx.sk.mouseY, tooltipContent, speakerColor.toString(), this.bounds.y + this.bounds.height);
	}

	getSlotSpacing(pixelWidth: number): number {
		return pixelWidth / (this.ctx.users.length + 1);
	}

	getBloomSize(words: number): number {
		return flowerSize(words, this.largestNumOfWordsByASpeaker, this.maxBloomSize, this.isAi);
	}

	/**
	 * Computes the maximum words and turns from the visible data (for scaleToVisibleData mode).
	 */
	private computeMaxFromVisibleData(data: Record<string, DataPoint[]>): void {
		let maxWords = 0;
		let maxTurns = 0;
		for (const key in data) {
			const words = data[key];
			if (words.length === 0) continue;
			const user = this.ctx.userMap.get(words[0].speaker);
			if (!user?.enabled) continue;
			maxWords = Math.max(maxWords, words.length);
			maxTurns = Math.max(maxTurns, this.calculateNumOfTurns(words));
		}
		this.largestNumOfWordsByASpeaker = Math.max(maxWords, 1);
		this.largestNumOfTurnsByASpeaker = Math.max(maxTurns, 1);
	}
}

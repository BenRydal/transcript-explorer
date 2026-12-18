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
import { withDimming, getCrossHighlight, getDominantCodeColor, type CrossHighlight } from './draw-utils';
import { memo } from './viz-cache-registry';
import { CANVAS_FONT_FAMILY, CANVAS_SPACING } from '../constants/ui';
import { drawFlower } from './flower-drawing';
import { DrawContext } from './draw-context';
import { flowerRadius, stemFraction, MIN_FLOWER_RADIUS } from './garden-scaling';
import { speakerHeading, speakerLabel } from '../speakers/speaker-labels';
import { truncateMiddle } from './lane-layout';

const LABEL_STRIP_HEIGHT = 58;
const LABEL_STRIP_MAX_SHARE = 0.18;
const MIN_LABEL_STRIP = 24;
const LABEL_GAP = 6;

interface SpeakerMetrics {
	numOfTurns: number;
	numOfWords: number;
	scaledWordArea: number;
}

interface FlowerSpot {
	x: number;
	y: number;
	area: number;
	speaker: string;
	metrics: SpeakerMetrics;
	words: DataPoint[];
	color: p5.Color;
}

const turnCounts = new WeakMap<DataPoint[], number>();

let picture: { layer: p5.Graphics; owner: p5; width: number; height: number } | null = null;

function pictureFor(sk: p5): p5.Graphics {
	if (picture?.owner === sk && picture.width === sk.width && picture.height === sk.height) return picture.layer;
	if (picture?.owner === sk) picture.layer.remove();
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
	maxCircleRadius: number;
	maxCircleArea: number;
	xPosCurCircle: number;
	yPosTop: number;
	yPosBottom: number;
	maxFlowerRadius: number;
	hoveredSpeaker: string | null;
	private isAi: boolean;
	private showLabels: boolean;
	private labelStrip: number;
	private labelSize: number;
	private spots: FlowerSpot[] = [];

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
			this.largestNumOfWordsByASpeaker = this.ctx.transcript.largestNumOfWordsByASpeaker;
			this.largestNumOfTurnsByASpeaker = this.ctx.transcript.largestNumOfTurnsByASpeaker;
		}
		this.localArrayOfFirstWords = [];
		this.bounds = pos;
		this.maxCircleRadius = this.getMaxCircleRadius(pos.width);
		this.maxCircleArea = Math.PI * this.maxCircleRadius * this.maxCircleRadius;
		this.xPosCurCircle = pos.x + this.maxCircleRadius;
		this.yPosTop = pos.y;
		this.yPosBottom = pos.y + pos.height - this.labelStrip;
		this.maxFlowerRadius = this.calculateMaxFlowerRadius();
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
		const screen = this.ctx;
		const layer = pictureFor(screen.sk);
		const { scaleToVisibleData, speakerGardenLabels, codeColorMode } = screen.config;
		const inputs = [
			layer,
			sortedAnimationWordArray,
			screen.users,
			screen.transcript,
			searchTerm,
			...Object.values(this.bounds),
			scaleToVisibleData,
			speakerGardenLabels,
			codeColorMode && [...screen.codeColorMap].join(),
			screen.theme.fg,
			crossHighlight.speaker,
			crossHighlight.turns?.join(),
			globalThis.document?.fonts?.status
		];
		const spots = memo('garden', inputs, () => {
			layer.clear();
			this.ctx = { ...screen, sk: layer as unknown as DrawContext['sk'] };
			this.paintFlowers(sortedAnimationWordArray, searchTerm, crossHighlight);
			this.ctx = screen;
			return this.spots;
		});

		screen.sk.image(layer, 0, 0);
		for (const spot of spots) {
			if (!screen.sk.overCircle(spot.x, spot.y, spot.area)) continue;
			this.hoveredSpeaker = spot.speaker;
			this.drawSpeakerTooltip(spot.speaker, spot.metrics.numOfTurns, spot.metrics.numOfWords, spot.words, spot.color);
		}
		return { hoveredSpeaker: this.hoveredSpeaker };
	}

	private paintFlowers(sortedAnimationWordArray: Record<string, DataPoint[]>, searchTerm: string | undefined, crossHighlight: CrossHighlight): void {
		this.spots = [];
		this.drawFlowerGuideLines();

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
						withDimming(this.ctx.sk.drawingContext, shouldDim, () => {
							this.drawViz(wordsToVisualize);
						});
					}
				}
			}
			this.xPosCurCircle += this.maxCircleRadius;
		}
	}

	drawViz(tempTurnArray: DataPoint[]): void {
		const metrics = this.calculateMetrics(tempTurnArray);
		const user = this.ctx.userMap.get(tempTurnArray[0].speaker);
		if (!user) return;
		const resolvedColor = getDominantCodeColor(tempTurnArray, user.color, this.ctx.codeColorMap, this.ctx.config.codeColorMode);
		const color = this.ctx.sk.color(resolvedColor);
		this.drawFlowerVisualization(color, metrics, tempTurnArray);
	}

	calculateMetrics(tempTurnArray: DataPoint[]): SpeakerMetrics {
		const numOfTurns = this.calculateNumOfTurns(tempTurnArray);
		const numOfWords = tempTurnArray.length;
		return {
			numOfTurns,
			numOfWords,
			scaledWordArea: this.getScaledArea(numOfWords)
		};
	}

	drawFlowerVisualization(color: p5.Color, metrics: SpeakerMetrics, tempTurnArray: DataPoint[]): void {
		const { scaledWordArea, numOfTurns } = metrics;
		const speaker = tempTurnArray[0]?.speaker || '';
		const top = this.yPosTop + this.maxFlowerRadius;
		const fraction = stemFraction(numOfTurns, this.largestNumOfTurnsByASpeaker, this.isAi);
		const yPos = this.yPosBottom - fraction * (this.yPosBottom - top);

		drawFlower(this.ctx.sk, {
			xPos: this.xPosCurCircle,
			yPos,
			bottomY: this.yPosBottom,
			scaledWordArea,
			color
		});

		if (this.showLabels) this.drawSpeakerLabel(speaker);

		this.spots.push({ x: this.xPosCurCircle, y: yPos, area: scaledWordArea, speaker, metrics, words: tempTurnArray, color });
	}

	drawSpeakerLabel(speaker: string): void {
		const sk = this.ctx.sk;
		const y = this.yPosBottom + LABEL_GAP;

		sk.push();
		sk.noStroke();
		sk.fill(this.ctx.theme.fg);
		sk.textSize(this.labelSize);
		sk.textAlign(sk.CENTER, sk.TOP);
		const budget = this.maxCircleRadius * 1.6;
		sk.text(
			truncateMiddle(speakerLabel(this.ctx.users, speaker).text, budget, (t) => sk.textWidth(t)),
			this.xPosCurCircle,
			y
		);
		sk.pop();
	}

	drawFlowerGuideLines(): void {
		const top = this.yPosTop + this.maxFlowerRadius;
		const halfSpacing = CANVAS_SPACING / 2;
		const theme = this.ctx.theme;

		this.ctx.sk.stroke(theme.fg);
		this.ctx.sk.strokeWeight(2);
		this.ctx.sk.line(this.bounds.x, top, this.bounds.x, this.yPosBottom);
		this.ctx.sk.line(this.bounds.x - halfSpacing, top, this.bounds.x + halfSpacing, top);

		this.ctx.sk.fill(theme.fg);
		this.ctx.sk.noStroke();
		this.ctx.sk.textAlign(this.ctx.sk.LEFT, this.ctx.sk.BASELINE);
		this.ctx.sk.textSize(Math.max(10, Math.min(16, this.bounds.height * 0.04)));
		this.ctx.sk.text(`${this.largestNumOfTurnsByASpeaker} Turns`, this.bounds.x - halfSpacing, top - halfSpacing);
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

	getMaxCircleRadius(pixelWidth: number): number {
		return pixelWidth / (this.ctx.users.length + 1);
	}

	getScaledArea(value: number): number {
		const radiusFromWidth = Math.sqrt(this.maxCircleArea / Math.PI);
		return flowerRadius(value, this.largestNumOfWordsByASpeaker, radiusFromWidth, this.isAi);
	}

	calculateMaxFlowerRadius(): number {
		const radiusFromWidth = Math.sqrt(this.maxCircleArea / Math.PI);
		const maxHeightForFlower = this.bounds.height * 0.25;
		return Math.max(Math.min(radiusFromWidth, maxHeightForFlower), MIN_FLOWER_RADIUS);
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

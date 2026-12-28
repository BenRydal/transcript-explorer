import type p5 from 'p5';
import { get } from 'svelte/store';
import VideoStore from '../../stores/videoStore';
import { showTooltip } from '../../stores/tooltipStore';
import { formatTimeCompact } from '../core/time-utils';
import type { DataPoint } from '../../models/dataPoint';
import type { User } from '../../models/user';
import type { Bounds } from './types/bounds';
import { CANVAS_SPACING } from '../constants/ui';
import { drawPlayhead, getWordColor } from './draw-utils';
import { DrawContext, scaleSource } from './draw-context';
import { MIN_BUBBLE_SIZE, turnBubbleHeight, bubbleScaleTicks } from './turn-chart-scaling';
import { silentGaps, concurrentSpans, type ActorSpan } from './strip-intervals';
import { speakerHeading } from '../speakers/speaker-labels';
import { actorGroupOf, groupSizes, ACTOR_GROUPS, type ActorGroup } from './actor-groups';

function formatDuration(seconds: number): string {
	if (seconds < 1) return `${Math.round(seconds * 1000)}ms`;
	if (seconds < 10) return `${seconds.toFixed(1)}s`;
	if (seconds < 60) return `${Math.round(seconds)}s`;
	const m = Math.floor(seconds / 60);
	const r = Math.round(seconds % 60);
	return r === 0 ? `${m}m` : `${m}m ${r}s`;
}

const TOOLTIP_WORD_LIMIT = 400;

// Vertical padding so bubbles don't touch the top/bottom edges
const VERTICAL_PADDING = 12;

// Annotation strip constants
const STRIP_HEIGHT_RATIO = 0.1;
const MIN_STRIP_HEIGHT = 20;
const MAX_STRIP_HEIGHT = 32;
const GAP_COLOR = '#94a3b8';
const USER_GAP_COLOR = '#c08b5c';
const MARKER_HEIGHT = 8;
const ROW_GAP = 2;
const MIN_MARKER_WIDTH = 2;
const MIN_GAP_SECONDS = 0.75;
const LEGEND_DOT_RADIUS = 5;
const LEGEND_DOT_LEFT_OFFSET = 8;
const LEGEND_DOT_SPACING = 8;

interface SelectedTurn {
	turn: DataPoint[] | '';
	color: string;
	xCenter: number;
	yCenter: number;
	width: number;
	height: number;
}

interface TurnRange {
	speaker: string;
	startTime: number;
	endTime: number;
	firstDataPoint: DataPoint;
}

interface AnnotationMarker {
	x: number;
	w: number;
	y: number;
	h: number;
	color: string;
	firstDataPoint: DataPoint;
	tooltipContent: string;
}

export class TurnChart {
	ctx: DrawContext;
	bounds: Bounds;
	userMap: Map<string, { user: User; index: number }>;
	verticalLayoutSpacing: number;
	/** Lane height bubbles are sized against; see getSizingLane. */
	private sizingLane: number;
	yPosHalfHeight: number;
	userSelectedTurn: SelectedTurn;
	yPosSeparate: number;
	annotationHover: DataPoint | null = null;
	/**
	 * Time (in transcript seconds) under the cursor when it's over the chart
	 * but not over a specific turn bubble. Lets a click on empty timeline
	 * space play from that point  -  the original "seek to time under cursor"
	 * behavior. Null when the cursor isn't hovering a seekable spot.
	 */
	cursorPlayheadTime: number | null = null;
	private stripBounds: Bounds | null;
	private panelBottom: number;
	private maxTurnLength: number;
	private useAreaScaling: boolean;
	private groupByKind: boolean;
	private colorByKind: boolean;
	private separated = false;
	private groupIndex: Map<ActorGroup, number> = new Map();
	private groupLabels: string[] = [];

	constructor(ctx: DrawContext, pos: Bounds) {
		this.ctx = ctx;
		const showStrip = this.ctx.transcript.timingMode !== 'untimed' && this.ctx.config.silenceOverlapToggle;
		const stripHeight = showStrip ? Math.max(MIN_STRIP_HEIGHT, Math.min(MAX_STRIP_HEIGHT, pos.height * STRIP_HEIGHT_RATIO)) : 0;
		this.bounds = {
			x: pos.x,
			y: pos.y + VERTICAL_PADDING,
			width: pos.width,
			height: pos.height - stripHeight - VERTICAL_PADDING * 2
		};
		this.stripBounds = showStrip
			? {
					x: pos.x,
					y: pos.y + pos.height - stripHeight,
					width: pos.width,
					height: stripHeight
				}
			: null;
		this.panelBottom = pos.y + pos.height;
		this.userMap = new Map(this.ctx.users.map((user, index) => [user.name, { user, index }]));
		this.yPosHalfHeight = this.bounds.y + this.bounds.height / 2;
		this.userSelectedTurn = { turn: '', color: '', xCenter: 0, yCenter: 0, width: 0, height: 0 };
		this.useAreaScaling = this.ctx.transcript.sourceKind === 'ai';
		this.groupByKind = this.useAreaScaling && this.ctx.config.turnChartGroupByKind === true;
		this.separated = this.groupByKind || this.ctx.config.separateToggle === true;
		this.colorByKind = this.useAreaScaling && this.ctx.config.turnChartColorByKind === true;
		if (this.groupByKind) this.buildGroups();
		// Lane layout needs groupByKind and the groups, so it comes after them.
		this.verticalLayoutSpacing = this.getVerticalLayoutSpacing(this.bounds.height);
		this.yPosSeparate = this.getYPosTopSeparate();
		this.sizingLane = this.getSizingLane();
		// When scaleToVisibleData is enabled, we'll compute this in draw() from visible data
		this.maxTurnLength = this.ctx.config.scaleToVisibleData ? 0 : scaleSource(this.ctx).largestTurnLength;
	}

	buildGroups(): void {
		const groups = groupSizes(this.ctx.users);
		this.groupIndex = new Map(groups.map(([group], i) => [group, i]));
		this.groupLabels = groups.map(([group, size]) => (size > 1 ? `${ACTOR_GROUPS[group].label} (${size})` : ACTOR_GROUPS[group].label));
	}

	private laneCount(): number {
		return this.groupByKind ? Math.max(1, this.groupIndex.size) : this.ctx.users?.length || 0;
	}

	private laneIndexFor(speaker: string, speakerIndex: number): number {
		if (!this.groupByKind) return speakerIndex;
		const role = this.userMap.get(speaker)?.user.role;
		return this.groupIndex.get(actorGroupOf(role)) ?? 0;
	}

	getYPosTopSeparate(): number {
		const total = this.laneCount();
		const centerIndex = (total - 1) / 2;
		return this.yPosHalfHeight - centerIndex * this.verticalLayoutSpacing;
	}

	/** Draws the main chart */
	draw(sortedAnimationWordArray: Record<number, DataPoint[]>): { hoveredSpeaker: string | null } {
		this.userSelectedTurn = { turn: '', color: '', xCenter: 0, yCenter: 0, width: 0, height: 0 }; // Reset each frame
		this.annotationHover = null;

		// Compute max turn length from visible data when scaleToVisibleData is enabled
		if (this.ctx.config.scaleToVisibleData) {
			this.maxTurnLength = this.computeMaxTurnLength(sortedAnimationWordArray);
		}

		this.drawTimeline();
		if (this.separated) this.drawTimeGridlines();
		if (this.groupByKind) this.drawGroupLabels();
		if (this.useAreaScaling && !this.separated) this.drawScaleTicks();
		this.ctx.sk.textSize(this.ctx.sk.toolTipTextSize);
		for (const key in sortedAnimationWordArray) {
			const turnArray = sortedAnimationWordArray[key];
			if (!turnArray.length) continue;
			const userData = this.userMap.get(turnArray[0].speaker);
			if (userData && this.testShouldDraw(userData.user, turnArray)) {
				this.drawBubs(turnArray, userData.user, userData.index);
			}
		}
		if (this.userSelectedTurn.turn && this.userSelectedTurn.color) {
			const sel = this.userSelectedTurn;
			this.ctx.sk.noFill();
			this.ctx.sk.stroke(sel.color);
			this.ctx.sk.strokeWeight(2);
			this.ctx.sk.ellipse(sel.xCenter, sel.yCenter, sel.width, sel.height);
			this.drawText(sel.turn as DataPoint[], sel.color);
		}
		if (this.stripBounds) {
			this.drawAnnotationStrip(sortedAnimationWordArray);
		}

		// Playhead: video playing → video time, animating → animation time, otherwise → follow mouse
		const videoState = get(VideoStore);
		const isTimed = this.ctx.transcript.timingMode !== 'untimed';
		const playheadRegion: Bounds = { x: this.bounds.x, y: this.bounds.y, width: this.bounds.width, height: this.panelBottom - this.bounds.y };
		let playheadTime: number | null = null;
		if (videoState.isLoaded && videoState.isPlaying && isTimed) {
			playheadTime = videoState.currentTime;
		} else if (this.ctx.timeline.isAnimating) {
			playheadTime = this.ctx.timeline.currTime;
		} else if (this.ctx.sk.overRect(this.bounds.x, this.bounds.y, this.bounds.width, this.panelBottom - this.bounds.y)) {
			const frac = (this.ctx.sk.mouseX - this.bounds.x) / this.bounds.width;
			playheadTime = this.ctx.timeline.leftMarker + frac * (this.ctx.timeline.rightMarker - this.ctx.timeline.leftMarker);
		}
		if (playheadTime !== null) {
			drawPlayhead(this.ctx.sk, playheadTime, this.ctx.timeline.leftMarker, this.ctx.timeline.rightMarker, playheadRegion);
		}

		// Capture the time under the cursor so a click on empty timeline space
		// (no bubble) still plays from there. Only meaningful when timed and the
		// cursor is actually over the chart region.
		if (isTimed && this.ctx.sk.overRect(this.bounds.x, this.bounds.y, this.bounds.width, this.panelBottom - this.bounds.y)) {
			const frac = (this.ctx.sk.mouseX - this.bounds.x) / this.bounds.width;
			this.cursorPlayheadTime = this.ctx.timeline.leftMarker + frac * (this.ctx.timeline.rightMarker - this.ctx.timeline.leftMarker);
		} else {
			this.cursorPlayheadTime = null;
		}

		const turn = this.userSelectedTurn.turn;
		const hoveredTurnPoint = turn ? (turn as DataPoint[])[0] : null;
		return { hoveredSpeaker: hoveredTurnPoint?.speaker ?? null };
	}

	testShouldDraw(user: User, array: DataPoint[]): boolean {
		if (!user.enabled) return false;
		const mouseInPanel = this.ctx.sk.overRect(this.bounds.x, this.bounds.y, this.bounds.width, this.bounds.height);
		if (this.ctx.config.dashboardToggle && !mouseInPanel && !this.ctx.sk.shouldDraw(array[0])) return false;
		if (this.ctx.config.wordToSearch) {
			const combinedString = array.map(({ word }) => word).join(' ');
			if (!combinedString.includes(this.ctx.config.wordToSearch)) return false;
		}
		return true;
	}

	/** Draws the timeline axis */
	drawTimeline(): void {
		const start = this.bounds.x;
		const end = this.bounds.x + this.bounds.width;
		const y = this.yPosHalfHeight;
		const tickLength = CANVAS_SPACING / 2;
		const theme = this.ctx.theme;
		this.ctx.sk.stroke(theme.fg);
		this.ctx.sk.strokeWeight(2);
		this.ctx.sk.fill(theme.fg);
		// Draw timeline and ticks
		this.ctx.sk.line(start, y - tickLength, start, y + tickLength);
		this.ctx.sk.line(end, y - tickLength, end, y + tickLength);
		this.ctx.sk.line(start, y, end, y);

		// Time labels
		const isUntimed = this.ctx.transcript.timingMode === 'untimed';
		if (isUntimed) return;
		const numTicks = Math.min(8, Math.floor(this.bounds.width / 60));
		this.ctx.sk.textSize(Math.max(10, Math.min(13, this.bounds.height * 0.035)));
		this.ctx.sk.fill(theme.fg);
		this.ctx.sk.noStroke();
		this.ctx.sk.textAlign(this.ctx.sk.CENTER, this.ctx.sk.TOP);
		const duration = this.ctx.timeline.rightMarker - this.ctx.timeline.leftMarker;
		for (let i = 0; i <= numTicks; i++) {
			const frac = i / numTicks;
			const time = this.ctx.timeline.leftMarker + frac * duration;
			const x = start + frac * this.bounds.width;
			// Tick mark
			this.ctx.sk.stroke(theme.fg);
			this.ctx.sk.strokeWeight(1);
			this.ctx.sk.line(x, y, x, y + tickLength);
			// Label
			this.ctx.sk.noStroke();
			this.ctx.sk.text(formatTimeCompact(time), x, y + tickLength + 2);
		}
	}

	drawGroupLabels(): void {
		const sk = this.ctx.sk;
		sk.push();
		sk.noStroke();
		sk.textAlign(sk.LEFT, sk.CENTER);
		sk.textSize(Math.max(9, Math.min(12, this.bounds.height * 0.03)));
		this.groupLabels.forEach((label, i) => {
			sk.fill(this.ctx.theme.fgMuted);
			sk.text(label, this.bounds.x + 4, this.yPosSeparate + this.verticalLayoutSpacing * i);
		});
		sk.pop();
	}

	drawTimeGridlines(): void {
		const isUntimed = this.ctx.transcript.timingMode === 'untimed';
		if (isUntimed) return;

		const sk = this.ctx.sk;
		const numTicks = Math.min(8, Math.floor(this.bounds.width / 60));
		if (numTicks <= 0) return;

		const rule = sk.color(this.ctx.theme.fgMuted);
		rule.setAlpha(26);
		sk.push();
		sk.stroke(rule);
		sk.strokeWeight(1);
		for (let i = 0; i <= numTicks; i++) {
			const x = this.bounds.x + (i / numTicks) * this.bounds.width;
			sk.line(x, this.bounds.y, x, this.bounds.y + this.bounds.height);
		}
		sk.pop();
	}

	drawScaleTicks(): void {
		const ticks = bubbleScaleTicks(this.maxTurnLength, this.bounds.height, true);
		if (ticks.length === 0) return;

		const sk = this.ctx.sk;
		const x = this.bounds.x;
		sk.push();
		sk.textAlign(sk.LEFT, sk.BOTTOM);
		sk.textSize(9);
		for (const tick of ticks) {
			const y = this.yPosHalfHeight - tick.halfHeight;
			const rule = sk.color(this.ctx.theme.fgMuted);
			rule.setAlpha(38);
			sk.stroke(rule);
			sk.strokeWeight(1);
			sk.line(x, y, x + this.bounds.width, y);

			sk.noStroke();
			sk.fill(this.ctx.theme.fgMuted);
			sk.text(tick.words >= 1000 ? `${tick.words / 1000}k` : String(tick.words), x + 3, y - 1);
		}
		sk.pop();
	}

	/** Draws turn bubbles */
	drawBubs(turnArray: DataPoint[], user: User, speakerIndex: number): void {
		const turnData = turnArray[0];
		const xStart = this.getPixelValueFromTime(turnData.startTime);
		const xEnd = this.getPixelValueFromTime(turnData.endTime);
		const width = this.useAreaScaling ? Math.max(MIN_BUBBLE_SIZE, xEnd - xStart) : xEnd - xStart;
		const xCenter = (xStart + xEnd) / 2;
		const [height, yCenter] = this.getCoordinates(turnArray.length, this.laneIndexFor(turnData.speaker, speakerIndex));

		const color =
			this.groupByKind || this.colorByKind
				? ACTOR_GROUPS[actorGroupOf(user.role)].color
				: getWordColor(turnData.codes, user.color, this.ctx.codeColorMap, this.ctx.config.codeColorMode);
		this.setStrokes(this.ctx.sk.color(color));
		this.ctx.sk.ellipse(xCenter, yCenter, width, height);

		const selected = this.userSelectedTurn;
		const smallest = !selected.turn || width * height <= selected.width * selected.height;
		if (smallest && this.ctx.sk.overRect(xCenter - width / 2, yCenter - height / 2, width, height)) {
			this.userSelectedTurn = { turn: turnArray, color, xCenter, yCenter, width, height };
		}
	}

	/** Determines the coordinates for turn bubbles */
	getCoordinates(turnLength: number, speakerIndex: number): [number, number] {
		let lane: number, yCenter: number;
		if (this.separated) {
			lane = this.sizingLane;
			yCenter = this.yPosSeparate + this.verticalLayoutSpacing * speakerIndex;
		} else {
			lane = this.bounds.height;
			yCenter = this.yPosHalfHeight;
		}
		return [turnBubbleHeight(turnLength, this.maxTurnLength, lane, this.useAreaScaling), yCenter];
	}

	setStrokes(color: p5.Color): void {
		this.ctx.sk.noStroke();
		color.setAlpha(200);
		this.ctx.sk.fill(color);
	}

	drawText(turnArray: DataPoint[], speakerColor: string): void {
		const speaker = turnArray[0].speaker;
		const provenance = turnArray[0].provenance;
		const truncated = turnArray.length > TOOLTIP_WORD_LIMIT;
		const shown = truncated ? turnArray.slice(0, TOOLTIP_WORD_LIMIT) : turnArray;
		const combined =
			shown.map((e) => e.word).join(' ') +
			(truncated ? ` <span style="opacity: 0.6">... ${turnArray.length - TOOLTIP_WORD_LIMIT} more words</span>` : '');
		const name = speakerHeading(this.ctx.users, speaker);
		const heading = this.useAreaScaling ? `${name} <span style="font-size: 0.85em; opacity: 0.7">· ${turnArray.length} words</span>` : name;
		const note =
			provenance !== undefined && provenance !== 'measured'
				? `\n<span style="font-size: 0.85em; opacity: 0.7">Duration ${provenance === 'marker' ? 'not recorded' : 'estimated'}</span>`
				: '';
		showTooltip(this.ctx.sk.mouseX, this.ctx.sk.mouseY, `${heading}\n${combined}${note}`, speakerColor, this.panelBottom);
	}

	getVerticalLayoutSpacing(height: number): number {
		return height / Math.max(1, this.laneCount());
	}

	/**
	 * Under a scale lock, bubbles size against whichever has more lanes, the
	 * lock or the loaded transcript (speakers, or actor groups when grouping by
	 * kind), so a turn draws the same size across datasets and still fits its
	 * lane.
	 */
	private getSizingLane(): number {
		const lock = this.ctx.scaleLock;
		if (!lock) return this.verticalLayoutSpacing;
		const locked = this.groupByKind ? lock.groupCount : lock.speakerCount;
		return this.bounds.height / Math.max(1, this.laneCount(), locked);
	}

	getPixelValueFromTime(timeValue: number): number {
		return this.ctx.sk.map(timeValue, this.ctx.timeline.leftMarker, this.ctx.timeline.rightMarker, this.bounds.x, this.bounds.x + this.bounds.width);
	}

	// ---- Annotation Strip ----

	private drawAnnotationStrip(turnData: Record<number, DataPoint[]>): void {
		const strip = this.stripBounds!;
		const topRowY = strip.y + (strip.height - MARKER_HEIGHT * 2 - ROW_GAP) / 2;
		const bottomRowY = topRowY + MARKER_HEIGHT + ROW_GAP;

		// Separator line
		this.ctx.sk.stroke(this.ctx.theme.border);
		this.ctx.sk.strokeWeight(1);
		this.ctx.sk.line(strip.x, strip.y, strip.x + strip.width, strip.y);

		// Build turn ranges from the data we already have
		const turns = this.getTurnRanges(turnData);
		const markers = [...this.buildOverlapMarkers(turns, topRowY), ...this.buildGapMarkers(turns, bottomRowY)];

		const overlapColor = this.ctx.theme.danger;
		const dotX = strip.x + LEGEND_DOT_LEFT_OFFSET;
		this.ctx.sk.noStroke();
		this.ctx.sk.fill(overlapColor);
		this.ctx.sk.ellipse(dotX, topRowY + MARKER_HEIGHT / 2, LEGEND_DOT_RADIUS, LEGEND_DOT_RADIUS);
		const gapKey = this.ctx.transcript.sourceKind === 'ai' ? [USER_GAP_COLOR, GAP_COLOR] : [GAP_COLOR];
		gapKey.forEach((c, i) => {
			this.ctx.sk.fill(c);
			this.ctx.sk.ellipse(dotX + i * LEGEND_DOT_SPACING, bottomRowY + MARKER_HEIGHT / 2, LEGEND_DOT_RADIUS, LEGEND_DOT_RADIUS);
		});

		// Draw markers
		this.ctx.sk.noStroke();
		for (const m of markers) {
			const c = this.ctx.sk.color(m.color);
			c.setAlpha(180);
			this.ctx.sk.fill(c);
			this.ctx.sk.rect(m.x, m.y, m.w, m.h, 2);
		}

		// Hover
		if (this.ctx.sk.overRect(strip.x, strip.y, strip.width, strip.height)) {
			for (const m of markers) {
				if (this.ctx.sk.overRect(m.x, m.y, m.w, m.h)) {
					this.ctx.sk.noFill();
					this.ctx.sk.stroke(m.color);
					this.ctx.sk.strokeWeight(2);
					this.ctx.sk.rect(m.x - 1, m.y - 1, m.w + 2, m.h + 2, 2);
					showTooltip(this.ctx.sk.mouseX, this.ctx.sk.mouseY, m.tooltipContent, m.color, this.panelBottom);
					this.annotationHover = m.firstDataPoint;
					break;
				}
			}
		}
	}

	private getTurnRanges(turnData: Record<number, DataPoint[]>): TurnRange[] {
		const ranges: TurnRange[] = [];
		for (const key in turnData) {
			const words = turnData[key];
			if (!words.length) continue;
			const userData = this.userMap.get(words[0].speaker);
			if (!userData?.user.enabled) continue;
			ranges.push({
				speaker: words[0].speaker,
				startTime: words[0].startTime,
				endTime: words[words.length - 1].endTime,
				firstDataPoint: words[0]
			});
		}
		return ranges.sort((a, b) => a.startTime - b.startTime);
	}

	private get overlapLabel(): string {
		return this.ctx.transcript.sourceKind === 'ai' ? 'Concurrent' : 'Overlap';
	}

	private isHumanSpeaker(speaker: string): boolean {
		return this.userMap.get(speaker)?.user.role === 'user';
	}

	private gapAttribution(nextSpeaker: string): { label: string; color: string } {
		if (this.ctx.transcript.sourceKind !== 'ai') return { label: 'Silence', color: GAP_COLOR };
		if (this.isHumanSpeaker(nextSpeaker)) return { label: 'User thinking', color: USER_GAP_COLOR };
		return { label: 'Model working', color: GAP_COLOR };
	}

	private buildOverlapMarkers(turns: TurnRange[], rowY: number): AnnotationMarker[] {
		const markers: AnnotationMarker[] = [];
		const isAi = this.ctx.transcript.sourceKind === 'ai';
		const spans: ActorSpan[] = turns
			.filter((t) => !isAi || !this.isHumanSpeaker(t.speaker))
			.map((t) => ({ speaker: t.speaker, start: t.startTime, end: t.endTime }));

		for (const span of concurrentSpans(spans, 2, MIN_GAP_SECONDS)) {
			const x = this.getPixelValueFromTime(span.start);
			const xEnd = this.getPixelValueFromTime(span.end);
			const duration = span.end - span.start;
			markers.push({
				x,
				w: Math.max(MIN_MARKER_WIDTH, xEnd - x),
				y: rowY,
				h: MARKER_HEIGHT,
				color: this.ctx.theme.danger,
				firstDataPoint: turns[0].firstDataPoint,
				tooltipContent: `<b>${this.overlapLabel} · ${formatDuration(duration)}</b>\n<span style="font-size: 0.85em; opacity: 0.7">${span.peak} at once\n${formatTimeCompact(span.start)} - ${formatTimeCompact(span.end)}</span>`
			});
		}
		return markers;
	}

	private buildGapMarkers(turns: TurnRange[], rowY: number): AnnotationMarker[] {
		const markers: AnnotationMarker[] = [];
		const spans = turns.map((t) => ({ start: t.startTime, end: t.endTime }));
		const from = this.ctx.timeline.leftMarker;
		const to = this.ctx.timeline.rightMarker;

		for (const gap of turns.length ? silentGaps(spans, from, to, MIN_GAP_SECONDS) : []) {
			const gapDuration = gap.end - gap.start;
			const next = turns.find((t) => t.startTime >= gap.end);
			const previous = [...turns].reverse().find((t) => t.endTime <= gap.start);
			const x = this.getPixelValueFromTime(gap.start);
			const xEnd = this.getPixelValueFromTime(gap.end);
			const { label, color } = this.gapAttribution(next?.speaker ?? '');
			markers.push({
				x,
				w: Math.max(MIN_MARKER_WIDTH, xEnd - x),
				y: rowY,
				h: MARKER_HEIGHT,
				color,
				firstDataPoint: (previous ?? next ?? turns[0]).firstDataPoint,
				tooltipContent: `<b>${label} · ${formatDuration(gapDuration)}</b>\n<span style="font-size: 0.85em; opacity: 0.7">nobody active\n${formatTimeCompact(gap.start)} - ${formatTimeCompact(gap.end)}</span>`
			});
		}
		return markers;
	}

	/**
	 * Computes the maximum turn length from the visible data (for scaleToVisibleData mode).
	 */
	private computeMaxTurnLength(data: Record<number, DataPoint[]>): number {
		let max = 1;
		for (const key in data) {
			const words = data[key];
			if (words.length === 0) continue;
			const userData = this.userMap.get(words[0].speaker);
			if (!userData?.user.enabled) continue;
			max = Math.max(max, words.length);
		}
		return max;
	}
}

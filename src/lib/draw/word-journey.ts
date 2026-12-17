import { showTooltip } from '../../stores/tooltipStore';
import { formatTimeCompact } from '../core/time-utils';
import type { DataPoint } from '../../models/dataPoint';
import type { Bounds } from './types/bounds';
import type { WordOccurrence } from '../core/dynamic-data';
import { withDimming, getCrossHighlight, drawTimeAxis, getWordColor } from './draw-utils';
import { speakerHeading, speakerLabel } from '../speakers/speaker-labels';
import { DrawContext } from './draw-context';
import {
	orderLanes,
	partitionLanes,
	laneFrame,
	laneY,
	drawLaneLabel,
	drawAbsentRow,
	clusterByLane,
	clusterRadius,
	type Cluster,
	type LaneFrame
} from './lane-layout';

const DOT_RADIUS = 6;
const FIRST_DOT_RADIUS = 10;
const MAX_CLUSTER_RADIUS = 15;
const LANE_LINE_WEIGHT = 2;
const HOVER_OUTLINE_WEIGHT = 2;

const THREAD_WEIGHT = 1;
const THREAD_ALPHA = 90;

function absentRowLabel(hiddenCount: number, word: string): string {
	return `${hiddenCount} never used "${word}"`.toUpperCase();
}

interface RenderedOccurrence {
	occurrence: WordOccurrence;
	x: number;
	speaker: string;
}

interface RenderedCluster extends Cluster<RenderedOccurrence> {
	y: number;
	radius: number;
	time: number;
	isFirst: boolean;
	isFirstBySpeaker: boolean;
}

export class WordJourney {
	private ctx: DrawContext;
	private bounds: Bounds;
	private speakers: string[];
	private timeline: { leftMarker: number; rightMarker: number };
	private frame: LaneFrame;

	constructor(ctx: DrawContext, bounds: Bounds) {
		this.ctx = ctx;
		this.bounds = bounds;
		this.speakers = this.ctx.users.filter((u) => u.enabled).map((u) => u.name);
		this.timeline = { leftMarker: this.ctx.timeline.leftMarker, rightMarker: this.ctx.timeline.rightMarker };
		this.frame = laneFrame(ctx.sk, bounds, this.labels(this.speakers), null);
	}

	draw(data: { word: string; occurrences: WordOccurrence[] }): { hoveredDataPoint: DataPoint | null; hoveredSpeaker: string | null } {
		if (!data.word || this.speakers.length === 0) {
			this.drawCenteredMessage(data.word ? 'No matching words found' : 'Type a word in the Filter search box to see its journey');
			return { hoveredDataPoint: null, hoveredSpeaker: null };
		}

		if (data.occurrences.length === 0) {
			this.drawCenteredMessage(`No occurrences of "${data.word}" found in transcript`);
			return { hoveredDataPoint: null, hoveredSpeaker: null };
		}

		const counts = new Map<string, number>();
		for (const occ of data.occurrences) counts.set(occ.speaker, (counts.get(occ.speaker) ?? 0) + 1);

		const ordered = orderLanes(this.speakers, counts, this.ctx.config.wordJourneyLaneOrder);
		const { present, absent } = partitionLanes(ordered, counts);
		const hideAbsent = this.ctx.config.wordJourneyHideAbsent && present.length > 0;
		const lanes = hideAbsent ? present : ordered;
		const hiddenCount = hideAbsent ? absent.length : 0;

		const absentLabel = hiddenCount > 0 ? absentRowLabel(hiddenCount, data.word) : null;
		this.frame = laneFrame(this.ctx.sk, this.bounds, this.labels(lanes), absentLabel);
		this.drawTitle(data.word, data.occurrences.length, present.length, ordered.length);
		this.drawSpeakerLanes(lanes, counts);
		drawTimeAxis(this.ctx.sk, this.bounds, this.frame, this.timeline, this.ctx.theme, this.ctx.transcript.timingMode === 'untimed');

		const clusters = this.buildClusters(data.occurrences, lanes);
		const hovered = this.findHoveredCluster(clusters);
		this.drawThread(clusters);
		this.drawClusters(clusters, hovered);

		if (absentLabel) drawAbsentRow(this.ctx.sk, this.bounds, this.frame, absentLabel, this.ctx.theme.fg);

		if (hovered) {
			this.showClusterTooltip(hovered);
			const lead = hovered.members[0].occurrence;
			return { hoveredDataPoint: lead.dataPoint, hoveredSpeaker: lead.speaker };
		}

		return { hoveredDataPoint: null, hoveredSpeaker: null };
	}

	private labels(speakers: string[]): string[] {
		return speakers.map((speaker) => speakerLabel(this.ctx.users, speaker).text);
	}

	private drawCenteredMessage(message: string): void {
		this.ctx.sk.fill(this.ctx.theme.fgMuted);
		this.ctx.sk.noStroke();
		this.ctx.sk.textAlign(this.ctx.sk.CENTER, this.ctx.sk.CENTER);
		this.ctx.sk.textSize(20);
		this.ctx.sk.text(message, this.bounds.x + this.bounds.width / 2, this.bounds.y + this.bounds.height / 2);
	}

	private drawTitle(word: string, count: number, carrying: number, total: number): void {
		this.ctx.sk.noStroke();
		this.ctx.sk.textAlign(this.ctx.sk.LEFT, this.ctx.sk.TOP);
		this.ctx.sk.textSize(Math.max(10, Math.min(14, this.bounds.height * 0.03)));

		const headline = `"${word}" - ${count} occurrence${count !== 1 ? 's' : ''}`;
		this.ctx.sk.fill(this.ctx.theme.fg);
		this.ctx.sk.text(headline, this.bounds.x + 10, this.bounds.y + 8);

		if (total > 1) {
			const width = this.ctx.sk.textWidth(headline);
			this.ctx.sk.fill(this.ctx.theme.fgMuted);
			this.ctx.sk.text(`· carried by ${carrying} of ${total} actors`, this.bounds.x + 18 + width, this.bounds.y + 8);
		}
	}

	private drawSpeakerLanes(lanes: string[], counts: ReadonlyMap<string, number>): void {
		this.ctx.sk.textSize(this.frame.labelSize);

		for (let i = 0; i < lanes.length; i++) {
			const speaker = lanes[i];
			const user = this.ctx.userMap.get(speaker);
			const y = laneY(this.frame, i);
			const carries = (counts.get(speaker) ?? 0) > 0;

			this.ctx.sk.fill(carries ? this.ctx.theme.fg : this.ctx.theme.fgMuted);
			drawLaneLabel(this.ctx.sk, this.bounds, this.frame, speakerLabel(this.ctx.users, speaker).text, y);

			const c = this.ctx.sk.color(user?.color || '#cccccc');
			c.setAlpha(carries ? 60 : 22);
			this.ctx.sk.stroke(c);
			this.ctx.sk.strokeWeight(LANE_LINE_WEIGHT);
			this.ctx.sk.line(this.frame.gx, y, this.frame.gx + this.frame.gw, y);
		}
	}

	private buildClusters(occurrences: WordOccurrence[], lanes: string[]): RenderedCluster[] {
		const duration = this.timeline.rightMarker - this.timeline.leftMarker;
		const laneIndex = new Map(lanes.map((s, i) => [s, i]));

		const rendered: RenderedOccurrence[] = [];
		for (const occ of occurrences) {
			if (!laneIndex.has(occ.speaker)) continue;
			const x = this.frame.gx + (duration > 0 ? ((occ.startTime - this.timeline.leftMarker) / duration) * this.frame.gw : 0);
			rendered.push({ occurrence: occ, x, speaker: occ.speaker });
		}

		const base = Math.max(3, Math.min(DOT_RADIUS, this.frame.laneHeight * 0.35));
		const firstBase = Math.max(base + 2, Math.min(FIRST_DOT_RADIUS, this.frame.laneHeight * 0.5));

		const clusters = clusterByLane(rendered, base).map((cluster): RenderedCluster => {
			const isFirst = cluster.members.some((m) => m.occurrence.isFirst);
			const isFirstBySpeaker = cluster.members.some((m) => m.occurrence.isFirstBySpeaker);
			const radius = isFirst ? firstBase : clusterRadius(cluster.members.length, base, MAX_CLUSTER_RADIUS);
			return {
				...cluster,
				y: laneY(this.frame, laneIndex.get(cluster.speaker) ?? 0),
				radius,
				time: Math.min(...cluster.members.map((m) => m.occurrence.startTime)),
				isFirst,
				isFirstBySpeaker
			};
		});

		clusters.sort((a, b) => a.time - b.time);
		return clusters;
	}

	private findHoveredCluster(clusters: RenderedCluster[]): RenderedCluster | null {
		if (!this.ctx.sk.overRect(this.bounds.x, this.bounds.y, this.bounds.width, this.bounds.height)) return null;

		const mx = this.ctx.sk.mouseX;
		const my = this.ctx.sk.mouseY;
		for (const cluster of clusters) {
			if (this.ctx.sk.dist(mx, my, cluster.x, cluster.y) <= cluster.radius + 4) return cluster;
		}
		return null;
	}

	private drawThread(clusters: RenderedCluster[]): void {
		const crossHighlight = getCrossHighlight(this.ctx.sk, this.bounds, this.ctx.config.dashboardToggle, this.ctx.hover);
		this.ctx.sk.strokeWeight(THREAD_WEIGHT);

		for (let i = 1; i < clusters.length; i++) {
			const prev = clusters[i - 1];
			const curr = clusters[i];

			const shouldDim =
				crossHighlight.active && crossHighlight.speaker != null && prev.speaker !== crossHighlight.speaker && curr.speaker !== crossHighlight.speaker;

			withDimming(this.ctx.sk.drawingContext, shouldDim, () => {
				const c = this.ctx.sk.color(this.ctx.theme.fgMuted);
				c.setAlpha(THREAD_ALPHA);
				this.ctx.sk.stroke(c);
				this.ctx.sk.line(prev.x, prev.y, curr.x, curr.y);
			});
		}
	}

	private drawClusters(clusters: RenderedCluster[], hovered: RenderedCluster | null): void {
		const crossHighlight = getCrossHighlight(this.ctx.sk, this.bounds, this.ctx.config.dashboardToggle, this.ctx.hover);

		for (const cluster of clusters) {
			const lead = cluster.members[0].occurrence;
			const user = this.ctx.userMap.get(cluster.speaker);
			const color = this.ctx.sk.color(
				getWordColor(lead.dataPoint.codes, user?.color || '#999999', this.ctx.codeColorMap, this.ctx.config.codeColorMode)
			);
			const shouldDim = crossHighlight.active && crossHighlight.speaker != null && cluster.speaker !== crossHighlight.speaker;

			withDimming(this.ctx.sk.drawingContext, shouldDim, () => {
				if (cluster === hovered) {
					this.ctx.sk.stroke(color);
					this.ctx.sk.strokeWeight(HOVER_OUTLINE_WEIGHT);
				} else {
					this.ctx.sk.noStroke();
				}

				color.setAlpha(220);
				this.ctx.sk.fill(color);

				if (cluster.isFirst) this.drawStar(cluster.x, cluster.y, cluster.radius);
				else if (cluster.isFirstBySpeaker) this.drawDiamond(cluster.x, cluster.y, cluster.radius);
				else this.ctx.sk.ellipse(cluster.x, cluster.y, cluster.radius * 2, cluster.radius * 2);

				if (cluster.members.length > 1) this.drawClusterCount(cluster);
			});
		}
	}

	private drawClusterCount(cluster: RenderedCluster): void {
		const size = cluster.radius * 1.1;
		if (size < 8) return;

		this.ctx.sk.noStroke();
		this.ctx.sk.fill(this.ctx.theme.bg);
		this.ctx.sk.textSize(size);
		this.ctx.sk.textAlign(this.ctx.sk.CENTER, this.ctx.sk.CENTER);
		this.ctx.sk.text(String(cluster.members.length), cluster.x, cluster.y + 0.5);
	}

	private drawStar(x: number, y: number, radius: number): void {
		const points = 5;
		this.ctx.sk.beginShape();
		for (let i = 0; i < points * 2; i++) {
			const angle = (this.ctx.sk.TWO_PI * i) / (points * 2) - this.ctx.sk.HALF_PI;
			const r = i % 2 === 0 ? radius : radius * 0.5;
			this.ctx.sk.vertex(x + this.ctx.sk.cos(angle) * r, y + this.ctx.sk.sin(angle) * r);
		}
		this.ctx.sk.endShape(this.ctx.sk.CLOSE);
	}

	private drawDiamond(x: number, y: number, radius: number): void {
		this.ctx.sk.quad(x, y - radius, x + radius, y, x, y + radius, x - radius, y);
	}

	private showClusterTooltip(cluster: RenderedCluster): void {
		const lead = cluster.members[0].occurrence;
		const user = this.ctx.userMap.get(lead.speaker);
		const merged = cluster.members.length > 1;

		let content = speakerHeading(this.ctx.users, lead.speaker);
		if (merged) {
			content += `<span style="opacity: 0.7"> · ${cluster.members.length} occurrences</span>`;
		}
		content += `\n${this.highlightWordInText(lead.turnContent, lead.matchedWord)}`;

		if (cluster.isFirst) content += '\n<span style="color: gold">First occurrence</span>';
		else if (cluster.isFirstBySpeaker) content += '\n<span style="opacity: 0.7">First by this speaker</span>';

		const last = cluster.members[cluster.members.length - 1].occurrence;
		const span = merged
			? `Turns ${lead.turnNumber}–${last.turnNumber} · ${formatTimeCompact(cluster.time)}`
			: `Turn ${lead.turnNumber} · ${formatTimeCompact(lead.startTime)}`;
		content += `\n<span style="font-size: 0.85em; opacity: 0.6">${span}</span>`;

		const tooltipColor = getWordColor(lead.dataPoint.codes, user?.color || '#999999', this.ctx.codeColorMap, this.ctx.config.codeColorMode);
		showTooltip(this.ctx.sk.mouseX, this.ctx.sk.mouseY, content, tooltipColor, this.bounds.y + this.bounds.height);
	}

	private highlightWordInText(text: string, matchedWord: string): string {
		const escaped = matchedWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const regex = new RegExp(`(${escaped})`, 'gi');
		return text.replace(regex, '<b>$1</b>');
	}
}

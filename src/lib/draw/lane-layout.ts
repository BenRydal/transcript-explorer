import type { IgsSketch } from '../p5/igs-sketch-instance';
import type p5 from 'p5';
import type { Bounds } from './types/bounds';
import { registerVizCacheReset } from './viz-cache-registry';

export type LaneOrder = 'uptake' | 'default' | 'alpha';

export interface LanePartition {
	present: string[];
	absent: string[];
}

export function orderLanes(speakers: readonly string[], counts: ReadonlyMap<string, number>, order: LaneOrder): string[] {
	const original = new Map(speakers.map((s, i) => [s, i]));
	const ordered = [...speakers];

	if (order === 'alpha') {
		ordered.sort((a, b) => a.localeCompare(b));
	} else if (order === 'uptake') {
		ordered.sort((a, b) => {
			const delta = (counts.get(b) ?? 0) - (counts.get(a) ?? 0);
			return delta !== 0 ? delta : (original.get(a) ?? 0) - (original.get(b) ?? 0);
		});
	}

	return ordered;
}

export function partitionLanes(ordered: readonly string[], counts: ReadonlyMap<string, number>): LanePartition {
	const present: string[] = [];
	const absent: string[] = [];
	for (const speaker of ordered) {
		((counts.get(speaker) ?? 0) > 0 ? present : absent).push(speaker);
	}
	return { present, absent };
}

export function truncateMiddle(label: string, maxWidth: number, measure: (text: string) => number): string {
	if (maxWidth <= 0) return '';
	if (measure(label) <= maxWidth) return label;

	const ellipsis = '…';
	if (measure(ellipsis) > maxWidth) return '';

	let head = 0;
	let tail = 0;
	for (;;) {
		const nextHead = head + 1;
		const canGrowHead = nextHead + tail < label.length && measure(label.slice(0, nextHead) + ellipsis + label.slice(label.length - tail)) <= maxWidth;
		if (canGrowHead) head = nextHead;

		const nextTail = tail + 1;
		const canGrowTail = head + nextTail < label.length && measure(label.slice(0, head) + ellipsis + label.slice(label.length - nextTail)) <= maxWidth;
		if (canGrowTail) tail = nextTail;

		if (!canGrowHead && !canGrowTail) break;
	}

	if (head === 0 && tail === 0) return ellipsis;
	return label.slice(0, head) + ellipsis + label.slice(label.length - tail);
}

const fitted = new Map<string, string>();
registerVizCacheReset(() => fitted.clear());

export function fitLabel(sk: p5, label: string, maxWidth: number): string {
	const key = `${sk.textSize()}|${maxWidth}|${globalThis.document?.fonts?.status}|${label}`;
	let text = fitted.get(key);
	if (text === undefined) fitted.set(key, (text = truncateMiddle(label, maxWidth, (part) => sk.textWidth(part))));
	return text;
}

export interface Clusterable {
	x: number;
	speaker: string;
}

export interface Cluster<T extends Clusterable> {
	members: T[];
	x: number;
	speaker: string;
}

export function clusterByLane<T extends Clusterable>(items: readonly T[], minGap: number): Cluster<T>[] {
	const byLane = new Map<string, T[]>();
	for (const item of items) {
		const bucket = byLane.get(item.speaker);
		if (bucket) bucket.push(item);
		else byLane.set(item.speaker, [item]);
	}

	const clusters: Cluster<T>[] = [];
	for (const [speaker, laneItems] of byLane) {
		let current: T[] = [];
		for (const item of laneItems) {
			if (current.length > 0 && item.x - current[current.length - 1].x > minGap) {
				clusters.push(makeCluster(current, speaker));
				current = [];
			}
			current.push(item);
		}
		if (current.length > 0) clusters.push(makeCluster(current, speaker));
	}

	return clusters;
}

function makeCluster<T extends Clusterable>(members: T[], speaker: string): Cluster<T> {
	const first = members[0].x;
	const last = members[members.length - 1].x;
	return { members, x: (first + last) / 2, speaker };
}

export function clusterRadius(n: number, base: number, cap: number): number {
	if (n <= 1) return base;
	return Math.min(cap, base * Math.sqrt(n));
}

const GUTTER_MIN = 60;
const GUTTER_MAX = 220;
const GUTTER_PAD = 14;
const RIGHT_MARGIN = 20;
const TOP_MARGIN = 30;
const BOTTOM_MARGIN = 50;
const ABSENT_ROW_HEIGHT = 24;

export interface LaneFrame {
	gx: number;
	gy: number;
	gw: number;
	gh: number;
	laneHeight: number;
	labelSize: number;
}

export function laneFrame(sk: IgsSketch, bounds: Bounds, lanes: readonly string[], absentLabel: string | null, reserved = 0): LaneFrame {
	const labelSize = Math.max(9, Math.min(11, bounds.height * 0.025));
	sk.textSize(labelSize);
	const widest = Math.max(0, ...[...lanes, absentLabel ?? ''].map((label) => sk.textWidth(label)));
	const gutter = Math.min(GUTTER_MAX, Math.max(GUTTER_MIN, Math.min(widest + GUTTER_PAD, bounds.width * 0.28)));
	const gh = bounds.height - TOP_MARGIN - BOTTOM_MARGIN - (absentLabel ? ABSENT_ROW_HEIGHT : 0) - reserved;
	return {
		gx: bounds.x + gutter,
		gy: bounds.y + TOP_MARGIN,
		gw: bounds.width - gutter - RIGHT_MARGIN,
		gh,
		laneHeight: gh / Math.max(1, lanes.length),
		labelSize
	};
}

export function laneY(frame: LaneFrame, index: number): number {
	return frame.gy + frame.laneHeight * (index + 0.5);
}

export function drawLaneLabel(sk: IgsSketch, bounds: Bounds, frame: LaneFrame, label: string, y: number): void {
	sk.textAlign(sk.RIGHT, sk.CENTER);
	sk.noStroke();
	sk.text(fitLabel(sk, label, frame.gx - bounds.x - 10), frame.gx - 10, y);
}

export function drawAbsentRow(sk: IgsSketch, bounds: Bounds, frame: LaneFrame, label: string, color: string): void {
	sk.push();
	sk.fill(color);
	sk.textStyle(sk.BOLD);
	sk.textSize(frame.labelSize);
	drawLaneLabel(sk, bounds, frame, label, frame.gy + frame.gh + ABSENT_ROW_HEIGHT / 2);
	sk.pop();
}

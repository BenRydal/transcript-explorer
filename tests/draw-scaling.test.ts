import { describe, expect, it } from 'vitest';
import { groupSizes } from '../src/lib/draw/actor-groups';
import { canRenderDashboard, dashboardUnavailableReason } from '../src/lib/draw/dashboard-capacity';
import { dashboardLayout } from '../src/lib/draw/dashboard-layout';
import { flowerRadius, stemFraction } from '../src/lib/draw/garden-scaling';
import { cellOpacity } from '../src/lib/draw/heatmap-scaling';
import { clusterByLane, clusterRadius, orderLanes, truncateMiddle } from '../src/lib/draw/lane-layout';
import { concurrentSpans, silentGaps } from '../src/lib/draw/strip-intervals';
import { bubbleScaleTicks, turnBubbleHeight } from '../src/lib/draw/turn-chart-scaling';
import { assignActorColors } from '../src/lib/ui/actor-colors';
import type { SpeakerRole, User } from '../src/models/user';

describe('garden', () => {
	it('sizes a bloom by area between a visible floor and the column width', () => {
		expect([0, 2500, 10_000, 99_999].map((words) => flowerRadius(words, 10_000, 100, false))).toEqual([25, 62.5, 100, 100]);
		expect(flowerRadius(0, 10_000, 100, true)).toBe(40);
	});

	it('still separates speakers when the column is narrower than the floor', () => {
		const radii = [1000, 500, 250, 60, 10].map((words) => flowerRadius(words, 1000, 18, true));
		expect(new Set(radii).size).toBe(5);
		expect(flowerRadius(500, 1000, 0, true)).toBe(0);
	});

	it('draws stems in proportion for people and by square root for AI sessions', () => {
		expect(stemFraction(25, 100, false)).toBe(0.25);
		expect(stemFraction(25, 100, true)).toBe(0.5);
		expect([stemFraction(200, 100, false), stemFraction(0, 0, true)]).toEqual([1, 0]);
	});
});

describe('heatmap', () => {
	it('shades people in proportion and AI sessions by log, from quiet to busiest', () => {
		expect([0, 50, 100, 999].map((words) => cellOpacity(words, 100, false))).toEqual([0, 137.5, 230, 230]);
		expect(cellOpacity(9, 99, true)).toBeCloseTo(137.5);
	});
});

describe('turn chart', () => {
	it('gives turn height in proportion for people and by square root, never invisible, for AI sessions', () => {
		expect([25, 100].map((words) => turnBubbleHeight(words, 100, 600, false))).toEqual([150, 600]);
		expect([1, 2500, 10_000, 99_999].map((words) => turnBubbleHeight(words, 10_000, 600, true))).toEqual([6, 300, 600, 600]);
		expect(turnBubbleHeight(1, 1_000_000, 600, true)).toBe(5);
	});

	it('marks the largest powers of ten that are tall enough to label', () => {
		expect(bubbleScaleTicks(10_000, 600, true)).toEqual([
			{ words: 100, halfHeight: 30 },
			{ words: 1000, halfHeight: expect.closeTo(94.87, 2) },
			{ words: 10_000, halfHeight: 300 }
		]);
		expect(bubbleScaleTicks(10_000, 100, true).map((tick) => tick.words)).toEqual([1000, 10_000]);
	});
});

describe('silence and overlap strips', () => {
	const span = (start: number, end: number, speaker = 'a') => ({ speaker, start, end });

	it('finds silence between, before and after turns, but not under a long turn', () => {
		expect(silentGaps([span(20, 30), span(2, 12), span(4, 6)], 0, 40)).toEqual([
			{ start: 0, end: 2 },
			{ start: 12, end: 20 },
			{ start: 30, end: 40 }
		]);
		expect(silentGaps([span(0, 5), span(5, 9), span(9.5, 12)], 0, 12, 0.75)).toEqual([]);
		expect(silentGaps([span(50, 60)], 0, 40)).toEqual([{ start: 0, end: 40 }]);
	});

	it('reports each stretch of overlap once with how many speakers were active', () => {
		const spans = [span(0, 10, 'a'), span(1, 9, 'b'), span(2, 8, 'c'), span(20, 24, 'a'), span(22, 26, 'b')];
		expect(concurrentSpans(spans)).toEqual([
			{ start: 1, end: 9, peak: 3 },
			{ start: 22, end: 24, peak: 2 }
		]);
		expect(concurrentSpans(spans, 2, 3)).toHaveLength(1);
	});

	it('does not count back-to-back turns or one speaker twice', () => {
		expect(concurrentSpans([span(0, 5, 'a'), span(5, 10, 'b'), span(6, 8, 'b')])).toEqual([]);
		expect(concurrentSpans([span(0, 10, 'a'), span(0, 5, 'b'), span(5, 10, 'c')])).toMatchObject([{ peak: 2 }, { peak: 2 }]);
	});
});

describe('lanes', () => {
	const counts = new Map([
		['Ben', 3],
		['Claude', 12],
		['Ada', 12]
	]);

	it.each([
		['default', ['Ben', 'Claude', 'Ada']],
		['uptake', ['Claude', 'Ada', 'Ben']],
		['alpha', ['Ada', 'Ben', 'Claude']]
	] as const)('orders by %s', (order, expected) => {
		expect(orderLanes(['Ben', 'Claude', 'Ada'], counts, order)).toEqual(expected);
	});

	it('shortens a long name in the middle, so its kind and id both survive', () => {
		const measure = (text: string) => text.length * 6;
		expect(truncateMiddle('Agent:explore:a2b1', 60, measure)).toBe('Agent…a2b1');
		expect(['Claude', 'Tool:Read'].map((name) => truncateMiddle(name, 36, measure))).toEqual(['Claude', 'Too…ad']);
		expect([8, 2, -20].map((width) => truncateMiddle('Tool:Read', width, measure))).toEqual(['…', '', '']);
	});

	it('merges marks that would touch, within one lane only', () => {
		const marks = [100, 106, 113].map((x) => ({ x, speaker: 'a' }));
		const clusters = clusterByLane([...marks, { x: 100, speaker: 'b' }], 6);
		expect(clusters.map(({ x, speaker, members }) => [speaker, x, members.length])).toEqual([
			['a', 103, 2],
			['a', 113, 1],
			['b', 100, 1]
		]);
		expect([1, 4, 400].map((size) => clusterRadius(size, 6, 15))).toEqual([6, 12, 15]);
	});
});

describe('AI participants', () => {
	const roles: [string, SpeakerRole | undefined][] = [
		['BEN', 'user'],
		['CLAUDE', 'assistant'],
		...Array.from({ length: 16 }, (_, i): [string, SpeakerRole] => [`TOOL:${i}`, 'tool']),
		...Array.from({ length: 7 }, (_, i): [string, SpeakerRole] => [`AGENT:${i}`, 'agent'])
	];

	it('groups by kind in a fixed order and leaves out empty kinds', () => {
		const users = roles.map(([name, role]): User => ({ name, role, enabled: true, color: '' }));
		expect(groupSizes([...users].reverse())).toEqual([
			['person', 1],
			['primary', 1],
			['agents', 7],
			['tools', 16]
		]);
		expect(groupSizes(users.slice(0, 1))).toEqual([['person', 1]]);
	});

	it('gives every participant its own color, shaded within its kind', () => {
		const known = new Map(roles.filter((entry): entry is [string, SpeakerRole] => entry[1] !== undefined));
		const colors = assignActorColors([...known.keys()], known);
		expect(new Set(colors.values()).size).toBe(25);
		expect([colors.get('BEN'), colors.get('CLAUDE')]).toEqual(['#e69f00', '#0072b2']);
	});
});

describe('dashboard', () => {
	it('is refused, with the reason, above 50,000 words', () => {
		expect([canRenderDashboard(50_000), canRenderDashboard(50_001)]).toEqual([true, false]);
		expect(dashboardUnavailableReason(50_000)).toBeNull();
		expect(dashboardUnavailableReason(104_148)).toContain('104,148');
	});

	it.each([
		[2, ['left full', 'right full']],
		[3, ['wide top', 'left bottom', 'right bottom']],
		[4, ['left top', 'right top', 'left bottom', 'right bottom']]
	])('places %d panels without overlap', (count, expected) => {
		const described = dashboardLayout(1400, 700, count).map(({ x, y, width, height }) => {
			const column = width > 700 ? 'wide' : x < 700 ? 'left' : 'right';
			return `${column} ${height > 350 ? 'full' : y < 350 ? 'top' : 'bottom'}`;
		});
		expect(described).toEqual(expected);
	});

	it('never hands a view a panel without size', () => {
		for (const panel of dashboardLayout(1, 0, 4)) expect(Math.min(panel.width, panel.height)).toBeGreaterThan(0);
	});
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';

vi.mock('$app/environment', () => ({ browser: false }));

import { parseCSVRows } from '../src/lib/core/csv-txt-parser';
import { createTranscriptFromParsedText } from '../src/lib/core/transcript-factory';
import { applyTranscriptResult } from '../src/lib/core/transcript-lifecycle';
import { lockFitWarning, lockScales, scaleModeOf, setScaleMode } from '../src/lib/core/scale-lock';
import { updateTimelineFromData } from '../src/lib/core/timing-utils';
import { QuestionFlow } from '../src/lib/draw/question-flow';
import { SpeakerGarden } from '../src/lib/draw/speaker-garden';
import { BLOOM_REACH_PER_SIZE } from '../src/lib/draw/flower-drawing';
import { TurnLengthDistribution } from '../src/lib/draw/turn-length-distribution';
import { TurnChart } from '../src/lib/draw/turn-chart';
import { resetVizCaches } from '../src/lib/draw/viz-cache-registry';
import type { DrawContext } from '../src/lib/draw/draw-context';
import type { QuestionAnswerPair } from '../src/lib/core/dynamic-data';
import type { DataPoint } from '../src/models/dataPoint';
import ScaleLockStore, { type ScaleLock } from '../src/stores/scaleLockStore';
import TimelineStore from '../src/stores/timelineStore';
import TranscriptStore from '../src/stores/transcriptStore';
import TranscriptTitleStore from '../src/stores/transcriptTitleStore';
import VizStore, { initialViz } from '../src/stores/vizStore';
import { toasts } from '../src/stores/toastStore';

vi.stubGlobal('requestAnimationFrame', () => 0);

/** A timed transcript whose turns have the given word counts, one per 10s. */
function transcriptOf(turnLengths: number[]) {
	const rows = turnLengths.map((words, i) => ({
		speaker: i % 2 ? 'Ben' : 'Ada',
		content: Array(words).fill('word').join(' '),
		start: i * 10,
		end: i * 10 + 9
	}));
	return createTranscriptFromParsedText(parseCSVRows(rows));
}

function load(turnLengths: number[], title = '') {
	TranscriptTitleStore.set(title);
	applyTranscriptResult(transcriptOf(turnLengths));
}

beforeEach(() => {
	setScaleMode('full');
	VizStore.set(initialViz);
	resetVizCaches();
});

describe('locking scales', () => {
	it('freezes the loaded dataset, its time axis and its bin counts', () => {
		load([5, 20, 8], 'Classroom A');
		VizStore.update((viz) => ({ ...viz, heatmapBinCount: 12, turnLengthBinCount: 6, scaleToVisibleData: true }));

		setScaleMode('locked');

		const lock = get(ScaleLockStore)!;
		expect(lock.label).toBe('Classroom A');
		expect(lock.transcript.largestTurnLength).toBe(20);
		expect(lock.timelineEnd).toBe(get(TimelineStore).endTime);
		expect([lock.heatmapBinCount, lock.turnLengthBinCount]).toEqual([12, 6]);
		expect(scaleModeOf(get(VizStore).scaleToVisibleData, lock)).toBe('locked');
	});

	it('keeps the locked time axis when a shorter or longer dataset loads, and gives it back on unlock', () => {
		load([5, 5, 5, 5]);
		setScaleMode('locked');
		const lockedEnd = get(TimelineStore).endTime;

		load([5]);
		expect(get(TimelineStore)).toMatchObject({ endTime: lockedEnd, leftMarker: 0, rightMarker: lockedEnd });
		load([5, 5, 5, 5, 5, 5, 5, 5]);
		expect(get(TimelineStore).endTime).toBe(lockedEnd);

		setScaleMode('full');
		expect(get(ScaleLockStore)).toBeNull();
		expect(get(TimelineStore).endTime).toBeGreaterThan(lockedEnd);
		expect(get(TimelineStore).rightMarker).toBe(get(TimelineStore).endTime);
	});

	it('does not let edits stretch a locked time axis', () => {
		load([5, 5]);
		setScaleMode('locked');
		const lockedEnd = get(TimelineStore).endTime;
		updateTimelineFromData(transcriptOf([5, 5, 5, 5, 5]).transcript.wordArray);
		expect(get(TimelineStore).endTime).toBe(lockedEnd);
		updateTimelineFromData(transcriptOf([5, 5, 5, 5, 5]).transcript.wordArray, false);
		expect(get(TimelineStore)).toMatchObject({ endTime: lockedEnd, rightMarker: lockedEnd });
	});

	it('re-locks to the loaded dataset with its own time axis', () => {
		load([5, 5]);
		setScaleMode('locked');
		const firstEnd = get(TimelineStore).endTime;
		load([5, 5, 5, 5, 5, 5]);
		lockScales();
		const lock = get(ScaleLockStore)!;
		expect(lock.timelineEnd).toBeGreaterThan(firstEnd);
		expect(lock.transcript.wordArray).toBe(get(TranscriptStore).wordArray);
	});

	it('warns when a loaded dataset does not fit the locked axes', () => {
		load([5, 5]);
		setScaleMode('locked');
		const before = get(toasts).length;
		load([5, 5, 5, 5, 5]);
		expect(get(toasts).length).toBe(before + 1);

		const lock = { timelineEnd: 60, transcript: { timingMode: 'startEnd' } } as ScaleLock;
		expect(lockFitWarning(lock, { timingMode: 'startEnd' }, 50)).toBeNull();
		expect(lockFitWarning(lock, { timingMode: 'startEnd' }, 90)).toContain('only the first');
		expect(lockFitWarning(lock, { timingMode: 'untimed' }, 10)).toContain('counts seconds');
	});

	it('cannot lock with nothing loaded', () => {
		TranscriptStore.update((transcript) => ({ ...transcript, wordArray: [] }));
		setScaleMode('locked');
		expect(get(ScaleLockStore)).toBeNull();
	});
});

/** A canvas that records calls, for drawing a visualization without p5. */
function canvas(transcript: Record<string, unknown>, scaleLock: Partial<ScaleLock> | null, config: Record<string, unknown> = {}) {
	const calls: [name: string, ...args: unknown[]][] = [];
	const sk = new Proxy({ drawingContext: {}, mouseX: -1, mouseY: -1 } as Record<string, unknown>, {
		get: (target, name: string) =>
			name in target
				? target[name]
				: (...args: unknown[]) => {
						calls.push([name, ...args]);
						return name === 'color' ? { setAlpha: () => {} } : name === 'textWidth' ? String(args[0]).length * 6 : 0;
					}
	});
	const users = ['Ada', 'Ben'].map((name) => ({ name, enabled: true, color: '#0072B2' }));
	const ctx = {
		sk,
		users,
		userMap: new Map(users.map((user) => [user.name, user])),
		codeColorMap: new Map(),
		hover: {},
		transcript: { sourceKind: 'human', ...transcript },
		scaleLock,
		timeline: { leftMarker: 0, rightMarker: 100 },
		theme: new Proxy({}, { get: () => '#888888' }),
		config: { wordToSearch: '', scaleToVisibleData: false, turnLengthBinCount: 121, ...config }
	} as unknown as DrawContext;
	const texts = () => calls.filter(([name]) => name === 'text').map(([, text]) => String(text));
	return { ctx, calls, texts };
}

describe('visualizations under a lock', () => {
	it('size garden flowers in pixels against the locked maximum and speaker count, within each slot, on an axis of one height', () => {
		const garden = (speakers: number, scaleLock: Partial<ScaleLock> | null) => {
			const view = canvas({ largestNumOfWordsByASpeaker: 100, largestNumOfTurnsByASpeaker: 59 }, scaleLock);
			view.ctx.users = Array.from({ length: speakers }, (_, i) => ({ name: `S${i}`, enabled: true, color: '#0072B2' })) as DrawContext['users'];
			return new SpeakerGarden(view.ctx, { x: 0, y: 0, width: 1000, height: 400 });
		};
		const lock = {
			id: 3,
			// 12 speakers on the 1000px panel: the slot, not the headroom, limits flower size
			speakerCount: 12,
			transcript: { largestNumOfWordsByASpeaker: 400, largestNumOfTurnsByASpeaker: 59 } as ScaleLock['transcript']
		};
		expect(garden(3, lock).getBloomSize(100)).toBeLessThan(garden(3, null).getBloomSize(100));
		// Up to the locked speaker count, the same words draw the same size
		expect(garden(3, lock).getBloomSize(100)).toBe(garden(12, lock).getBloomSize(100));
		expect(garden(3, null).getBloomSize(100)).toBeGreaterThan(garden(12, null).getBloomSize(100));
		// More speakers than the lock: flowers shrink to fit their slots
		for (const speakers of [3, 12, 20]) {
			const flowers = garden(speakers, lock);
			expect(flowers.getBloomSize(400)).toBeLessThanOrEqual(flowers.slotSpacing);
		}
		const axisTops = [garden(2, lock), garden(20, lock), garden(2, null), garden(20, null)].map((flowers) => flowers.headroom);
		expect(new Set(axisTops).size).toBe(1);
	});

	it('keep the biggest bloom within the headroom above the axis when there are few speakers', () => {
		const view = canvas({ largestNumOfWordsByASpeaker: 100, largestNumOfTurnsByASpeaker: 59 }, null);
		view.ctx.users = ['Ada', 'Ben'].map((name) => ({ name, enabled: true, color: '#0072B2' })) as DrawContext['users'];
		const flowers = new SpeakerGarden(view.ctx, { x: 0, y: 0, width: 1000, height: 400 });
		expect(flowers.getBloomSize(100) * BLOOM_REACH_PER_SIZE).toBeCloseTo(flowers.headroom);
		// Capped as a scale, not per flower: smaller speakers still draw smaller
		expect(flowers.getBloomSize(25)).toBeLessThan(flowers.getBloomSize(100));
	});

	it('size separate-lane turn chart bubbles in pixels against the locked longest turn and lane count, within each lane', () => {
		const roles = ['user', 'assistant', 'agent', 'tool'];
		const chart = (speakers: number, scaleLock: Partial<ScaleLock> | null, config: Record<string, unknown> = {}) => {
			const view = canvas({ sourceKind: 'ai', largestTurnLength: 100 }, scaleLock, { separateToggle: true, ...config });
			view.ctx.users = Array.from({ length: speakers }, (_, i) => ({
				name: `S${i}`,
				role: roles[i % 4],
				enabled: true,
				color: '#0072B2'
			})) as DrawContext['users'];
			return new TurnChart(view.ctx, { x: 0, y: 0, width: 1000, height: 400 });
		};
		const height = (speakers: number, scaleLock: Partial<ScaleLock> | null, config?: Record<string, unknown>) =>
			chart(speakers, scaleLock, config).getCoordinates(100, 0)[0];
		const lock = { id: 4, speakerCount: 8, groupCount: 4, transcript: { largestTurnLength: 400 } as ScaleLock['transcript'] };
		const grouped = { turnChartGroupByKind: true };
		expect(height(8, lock)).toBeLessThan(height(8, null));
		// Up to the locked speaker or group count, the same turn draws the same size
		expect(height(2, lock)).toBe(height(8, lock));
		expect(height(2, null)).toBeGreaterThan(height(8, null));
		expect(height(2, lock, grouped)).toBe(height(8, lock, grouped)); // 2 groups vs 4
		expect(height(2, null, grouped)).toBeGreaterThan(height(8, null, grouped));
		// A lock on a human transcript (one group) leaves group lanes as they are
		const humanLock = { id: 5, speakerCount: 2, groupCount: 1, transcript: { largestTurnLength: 100 } as ScaleLock['transcript'] };
		expect(height(8, humanLock, grouped)).toBe(height(8, null, grouped));
		// More speakers or groups than the lock: bubbles fit their lane
		const smallLock = { id: 6, speakerCount: 2, groupCount: 2, transcript: { largestTurnLength: 400 } as ScaleLock['transcript'] };
		for (const config of [{}, grouped]) {
			for (const speakers of [2, 8, 20]) {
				const turns = chart(speakers, smallLock, config);
				expect(turns.getCoordinates(400, 0)[0]).toBeLessThanOrEqual(turns.verticalLayoutSpacing);
			}
		}
	});

	it('gives each actor group a lane that fills the chart when grouping by kind', () => {
		const view = canvas({ sourceKind: 'ai', largestTurnLength: 100 }, null, { turnChartGroupByKind: true });
		view.ctx.users = ['user', 'assistant', 'assistant', 'tool', 'tool', 'tool'].map((role, i) => ({
			name: `S${i}`,
			role,
			enabled: true,
			color: '#0072B2'
		})) as DrawContext['users'];
		const chart = new TurnChart(view.ctx, { x: 0, y: 0, width: 1000, height: 400 });
		expect(chart.verticalLayoutSpacing * 3).toBeCloseTo((chart as unknown as { bounds: { height: number } }).bounds.height);
	});

	it('size question flow nodes against the locked longest turn, capped at the largest node', () => {
		const pair = {
			questionSpeaker: 'Ada',
			answerSpeaker: 'Ben',
			startTime: 10,
			questionFirstWord: { codes: [], startTime: 10 },
			questionContent: 'what now then?',
			answerFirstWord: { codes: [], startTime: 15 },
			answerContent: 'this'
		} as unknown as QuestionAnswerPair;
		const diameters = (scaleLock: Partial<ScaleLock> | null) => {
			const view = canvas({ largestTurnLength: 100 }, scaleLock);
			new QuestionFlow(view.ctx, { x: 0, y: 0, width: 1000, height: 400 }).draw([pair]);
			return view.calls.filter(([name]) => name === 'ellipse').map(([, , , w]) => w as number);
		};
		const unlocked = diameters(null);
		const locked = diameters({ id: 1, transcript: { largestTurnLength: 1 } as ScaleLock['transcript'] });
		expect(Math.max(...unlocked)).toBeLessThan(48);
		expect(locked.every((d) => d === 48)).toBe(true);
	});

	it('bins turn lengths on the locked dataset, so the x-axis matches across datasets', () => {
		const turns = (lengths: number[]) =>
			lengths.map((wordCount, i) => ({
				speaker: 'Ada',
				wordCount,
				content: 'x',
				firstDataPoint: { turnNumber: i, codes: [] } as unknown as DataPoint
			}));
		const locked = transcriptOf([1, 50, 101]).transcript;
		const labels = (scaleLock: Partial<ScaleLock> | null) => {
			const view = canvas({ wordArray: [] }, scaleLock, { turnLengthBinCount: 4 });
			new TurnLengthDistribution(view.ctx, { x: 0, y: 0, width: 600, height: 300 }).draw(turns([10, 12, 14]));
			return view.texts().filter((text) => /^\d/.test(text) && text.includes('-'));
		};
		expect(labels(null)).toEqual([]); // one-word bins from 10 to 14, labelled without a range
		expect(labels({ id: 2, transcript: locked })).toEqual(['1-25', '26-50', '51-75', '76-100', '101-125']);
	});
});

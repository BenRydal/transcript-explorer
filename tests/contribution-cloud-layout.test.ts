import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import Papa from 'papaparse';
import { ContributionCloud } from '../src/lib/draw/contribution-cloud';
import { AI_MIN_SCALE, calculateScaling, clearScalingCache } from '../src/lib/draw/contribution-cloud-scaling';
import { parseCSVRows } from '../src/lib/core/csv-txt-parser';
import { createTranscriptFromParsedText } from '../src/lib/core/transcript-factory';
import type { DrawContext } from '../src/lib/draw/draw-context';
import type { DataPoint } from '../src/models/dataPoint';

let heightMeasurements = 0;
const sk = {
	textSize: () => {},
	textFont: () => 'sans-serif',
	push: () => {},
	pop: () => {},
	textWidth: (s: string) => String(s).length * 6,
	textAscent: () => ++heightMeasurements && 5,
	textDescent: () => 2
} as never;

const config = {
	separateToggle: false,
	repeatedWordsToggle: false,
	repeatWordSliderValue: 5,
	dashboardToggle: true,
	scaleToVisibleData: false,
	wordToSearch: ''
} as never;

function loadWords(id: string) {
	const rows = Papa.parse(readFileSync(`static/data/${id}/conversation.csv`, 'utf8'), {
		header: true,
		skipEmptyLines: 'greedy',
		dynamicTyping: true,
		transformHeader: (h: string) => h.trim().toLowerCase()
	}).data as Record<string, unknown>[];
	const { transcript } = createTranscriptFromParsedText(parseCSVRows(rows));
	return { words: transcript.wordArray, maxCount: transcript.maxCountOfMostRepeatedWord };
}

function cloudFor(bounds: { x: number; y: number; width: number; height: number }, maxCount: number) {
	const ctx = {
		sk,
		config,
		users: [],
		userMap: new Map(),
		codeColorMap: new Map(),
		theme: { bg: '#ffffff' },
		transcript: { maxCountOfMostRepeatedWord: maxCount }
	} as unknown as DrawContext;
	return new ContributionCloud(ctx, bounds);
}

function layout(words: DataPoint[], maxCount: number, bounds: { x: number; y: number; width: number; height: number }) {
	clearScalingCache(true);
	const scaling = calculateScaling(sk, words, bounds, config, maxCount);
	return { ...cloudFor(bounds, maxCount).calculateWordPositions(words, scaling), scaling };
}

describe('contribution cloud layout', () => {
	const PANEL = { x: 0, y: 0, width: 925, height: 425 };

	it('stops once the buffer is full instead of laying out the whole transcript', () => {
		const { words, maxCount } = loadWords('web-design-multi-agent');
		const { positions, overflow } = layout(words, maxCount, PANEL);

		expect(words.length).toBeGreaterThan(100_000);
		expect(overflow).toBe(true);
		expect(positions.length).toBeLessThan(words.length / 2);
	});

	it('keeps every laid-out word within reach of the buffer', () => {
		const { words, maxCount } = loadWords('web-design-multi-agent');
		const { positions, scaling } = layout(words, maxCount, PANEL);

		for (const p of positions) {
			expect(p.y).toBeLessThanOrEqual(PANEL.height + scaling.lineHeight);
		}
	});

	it('lays out in transcript order, so what is shown is still the opening of the session', () => {
		const { words, maxCount } = loadWords('web-design-multi-agent');
		const { positions } = layout(words, maxCount, PANEL);

		expect(positions[0].word.word).toBe(words[0].word);
		for (let i = 1; i < positions.length; i++) {
			expect(positions[i].y).toBeGreaterThanOrEqual(positions[i - 1].y);
		}
	});

	it('measures the font height once, not once per word', () => {
		const { words, maxCount } = loadWords('example-5');
		expect(layout(words, maxCount, PANEL).positions.length).toBeGreaterThan(100);
		expect(heightMeasurements).toBeLessThanOrEqual(1);
	});

	it('does not flag overflow when everything fits', () => {
		const { words, maxCount } = loadWords('web-design-chat');
		const { positions, overflow } = layout(words, maxCount, { x: 0, y: 0, width: 1800, height: 1400 });

		expect(overflow).toBe(false);
		expect(positions.length).toBe(words.length);
	});
});

describe('legibility floor on AI transcripts', () => {
	const FULL = { x: 0, y: 0, width: 1800, height: 800 };

	it('keeps text large enough to read', () => {
		const { words, maxCount } = loadWords('web-design-multi-agent');
		clearScalingCache(true);
		const scaling = calculateScaling(sk, words, FULL, config, maxCount, AI_MIN_SCALE);

		expect(scaling.minTextSize).toBeGreaterThanOrEqual(9);
	});

	it('cuts the draw calls that made it stall', () => {
		const { words, maxCount } = loadWords('web-design-multi-agent');

		clearScalingCache(true);
		const before = cloudFor(FULL, maxCount).calculateWordPositions(words, calculateScaling(sk, words, FULL, config, maxCount, 0.15));
		clearScalingCache(true);
		const after = cloudFor(FULL, maxCount).calculateWordPositions(words, calculateScaling(sk, words, FULL, config, maxCount, AI_MIN_SCALE));

		expect(after.positions.length).toBeLessThan(before.positions.length / 5);
		expect(after.overflow).toBe(true);
	});
});

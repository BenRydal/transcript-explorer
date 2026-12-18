import { describe, expect, it } from 'vitest';
import { QuestionFlow } from '../src/lib/draw/question-flow';
import { SpeakerGarden } from '../src/lib/draw/speaker-garden';
import { WordJourney } from '../src/lib/draw/word-journey';
import { TurnChart } from '../src/lib/draw/turn-chart';
import type { DrawContext } from '../src/lib/draw/draw-context';
import type { QuestionAnswerPair, WordOccurrence } from '../src/lib/core/dynamic-data';
import type { DataPoint } from '../src/models/dataPoint';
import type { SpeakerRole } from '../src/models/user';

const BOUNDS = { x: 0, y: 0, width: 1000, height: 400 };
const ROLES: Record<string, SpeakerRole> = { Ben: 'user', Claude: 'assistant', 'Tool:Ask': 'tool', 'Tool:Read': 'tool', 'Agent:Plan': 'agent' };
const PEOPLE = Object.keys(ROLES);

function canvas(config: Record<string, unknown>, sourceKind = 'ai', mouseOver = false) {
	const calls: [name: string, ...args: unknown[]][] = [];
	const answers: Record<string, (...args: never[]) => unknown> = {
		textWidth: (text: string) => text.length * 6,
		color: () => ({ setAlpha: () => {} }),
		map: (value: number, fromLow: number, fromHigh: number, low: number, high: number) =>
			low + ((value - fromLow) / (fromHigh - fromLow)) * (high - low),
		dist: () => 9999,
		overRect: () => mouseOver,
		overCircle: () => false
	};
	const sk = new Proxy({ drawingContext: {}, TWO_PI: Math.PI * 2, mouseX: -1, mouseY: -1 } as Record<string, unknown>, {
		get: (target, name: string, self) =>
			name in target
				? target[name]
				: name === 'createGraphics'
					? () => self
					: (...args: never[]) => {
							calls.push([name, ...args]);
							return answers[name]?.(...args) ?? 0;
						}
	});
	const users = PEOPLE.map((name) => ({ name, role: ROLES[name], enabled: name !== 'Tool:Read', color: '#0072B2' }));
	const ctx = {
		sk,
		users,
		userMap: new Map(users.map((user) => [user.name, user])),
		codeColorMap: new Map(),
		hover: {},
		transcript: { sourceKind, largestTurnLength: 100, largestNumOfWordsByASpeaker: 100, largestNumOfTurnsByASpeaker: 10 },
		timeline: { leftMarker: 0, rightMarker: 100 },
		theme: new Proxy({}, { get: () => '#888888' }),
		config: { wordToSearch: '', ...config }
	} as unknown as DrawContext;
	const at = (label: string) => calls.find(([name, text]) => name === 'text' && text === label)?.[3];
	const count = (name: string) => calls.filter(([called]) => called === name).length;
	const texts = () => calls.filter(([called]) => called === 'text').map(([, text]) => String(text));
	return { ctx, at, count, texts };
}

describe('Question Flow', () => {
	const pair = (questionSpeaker: string, answerSpeaker: string, startTime = 10) =>
		({
			questionSpeaker,
			answerSpeaker,
			startTime,
			questionFirstWord: { codes: [], startTime },
			questionContent: 'what now?',
			answerFirstWord: { codes: [], startTime: startTime + 5 },
			answerContent: 'this'
		}) as unknown as QuestionAnswerPair;
	const draw = (pairs: QuestionAnswerPair[], config: Record<string, unknown>, sourceKind?: string) => {
		const view = canvas(config, sourceKind);
		new QuestionFlow(view.ctx, BOUNDS).draw(pairs);
		return view;
	};

	it('collapses speakers who took no part into a count, unless asked to show them', () => {
		const hidden = draw([pair('Ben', 'Claude')], { questionFlowHideAbsent: true }).texts();
		expect(hidden).toEqual(expect.arrayContaining(['Ben', 'Claude', '2 NEITHER ASKED NOR ANSWERED']));
		expect(hidden).not.toContain('Plan');
		const shown = draw([pair('Ben', 'Claude')], { questionFlowHideAbsent: false }).texts();
		expect(shown).toContain('Plan');
		expect(shown.join()).not.toContain('NEITHER');
	});

	it('marks tool and agent questions by shape with a key, in AI sessions only', () => {
		const pairs = [pair('Ben', 'Claude'), pair('Tool:Ask', 'Ben', 40), pair('Agent:Plan', 'Claude', 70)];
		const marked = draw(pairs, { questionFlowTypeMarks: true });
		expect(marked.texts()).toEqual(expect.arrayContaining(['Conversational', 'Structured elicitation', 'Inter-agent']));
		expect(marked.texts()).not.toContain('?');
		const only = (asker: string) => draw([pair(asker, 'Claude')], { questionFlowTypeMarks: true });
		expect(['Ben', 'Tool:Ask', 'Agent:Plan'].map((asker) => [only(asker).count('ellipse'), only(asker).count('rect')])).toEqual([
			[2, 0],
			[1, 1],
			[1, 0]
		]);
		const plain = draw(pairs, { questionFlowTypeMarks: true }, 'human');
		expect(plain.texts()).toContain('?');
		expect(plain.texts()).not.toContain('Inter-agent');
		expect(marked.count('rect') - plain.count('rect')).toBe(2);
	});
});

describe('Word Journey', () => {
	const said = (speaker: string, startTime: number, flags: Partial<WordOccurrence> = {}) =>
		({ speaker, startTime, turnNumber: 1, dataPoint: { codes: [] }, matchedWord: 'tide', turnContent: 'tide', ...flags }) as WordOccurrence;
	const draw = (occurrences: WordOccurrence[], config: Record<string, unknown> = {}) => {
		const view = canvas({ wordJourneyHideAbsent: true, wordJourneyLaneOrder: 'default', ...config });
		new WordJourney(view.ctx, BOUNDS).draw({ word: 'tide', occurrences });
		return view;
	};

	it('gives a lane only to speakers who used the word and counts the rest', () => {
		const view = draw([said('Claude', 10), said('Ben', 50)]);
		const texts = view.texts();
		expect([view.at('Ben'), view.at('Claude')]).toEqual([30 + 296 / 4, 30 + (296 * 3) / 4]);
		expect(texts.filter((text) => PEOPLE.includes(text))).toEqual(['Ben', 'Claude']);
		expect(texts).toEqual(expect.arrayContaining(['· carried by 2 of 4 actors', '2 NEVER USED "TIDE"']));
		expect(draw([said('Ben', 10)], { wordJourneyHideAbsent: false }).texts()).toContain('Plan');
	});

	it('marks the first use with a star, a first use by speaker with a diamond, and merges marks that touch', () => {
		const view = draw([said('Ben', 10, { isFirst: true }), said('Claude', 40, { isFirstBySpeaker: true }), said('Ben', 80), said('Ben', 80.1)]);
		expect([view.count('beginShape'), view.count('quad'), view.count('ellipse')]).toEqual([1, 1, 1]);
		expect(view.texts()).toContain('2');
	});

	it('labels the axis in words when there are no times', () => {
		const view = canvas({ wordJourneyLaneOrder: 'default' });
		view.ctx.transcript.timingMode = 'untimed';
		new WordJourney(view.ctx, BOUNDS).draw({ word: 'tide', occurrences: [said('Ben', 10)] });
		expect(view.texts()).toContain('100');
		expect(draw([said('Ben', 10)]).texts()).toContain('1:40');
	});

	it('says so when nobody used the word', () => {
		expect(draw([]).texts()).toEqual(['No occurrences of "tide" found in transcript']);
	});
});

describe('Turn Chart', () => {
	it('still draws when every speaker is hidden', () => {
		const view = canvas({ silenceOverlapToggle: true }, 'human');
		expect(() => new TurnChart(view.ctx, BOUNDS).draw({})).not.toThrow();
	});

	it('hovers the smallest turn under the mouse, so a long one cannot cover it', () => {
		const turn = (speaker: string, startTime: number, endTime: number) => [{ speaker, word: 'tide', turnNumber: 1, codes: [], startTime, endTime }];
		const turns = { 1: turn('Ben', 40, 45), 2: turn('Claude', 0, 100) } as unknown as Record<number, DataPoint[]>;
		expect(new TurnChart(canvas({}, 'ai', true).ctx, BOUNDS).draw(turns).hoveredSpeaker).toBe('Ben');
	});
});

describe('Speaker Garden', () => {
	const words = (speaker: string) => [{ speaker, word: 'tide', turnNumber: 1, codes: [], startTime: 0 }] as unknown as DataPoint[];
	const draw = (height: number, config: Record<string, unknown> = {}) => {
		const view = canvas({ speakerGardenLabels: true, ...config });
		const garden = new SpeakerGarden(view.ctx, { ...BOUNDS, height });
		garden.draw(Object.fromEntries(PEOPLE.map((name) => [name, words(name)])));
		return { texts: view.texts(), strip: height - garden.yPosBottom };
	};

	it('names enabled speakers under their flowers when labels are on and there is room', () => {
		const full = draw(400);
		expect(full.texts).toEqual(expect.arrayContaining(['Ben', 'Claude']));
		expect(full.texts).not.toContain('Read');
		expect(full.strip).toBe(58);
		for (const bare of [draw(400, { speakerGardenLabels: false }), draw(130)]) {
			expect(bare.texts).not.toContain('Ben');
			expect(bare.strip).toBe(0);
		}
	});

	it('draws only speakers who used the searched word', () => {
		expect(draw(400, { wordToSearch: 'moon' }).texts).not.toContain('Ben');
	});
});

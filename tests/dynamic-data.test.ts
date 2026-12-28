import { beforeEach, describe, expect, it } from 'vitest';
import { DynamicData } from '../src/lib/core/dynamic-data';
import { parseCSVRows } from '../src/lib/core/csv-txt-parser';
import { createTranscriptFromParsedText } from '../src/lib/core/transcript-factory';
import { handleSpeakerRename } from '../src/lib/speakers/speaker-handlers';
import TranscriptStore from '../src/stores/transcriptStore';
import TimelineStore from '../src/stores/timelineStore';
import UserStore from '../src/stores/userStore';
import VizStore from '../src/stores/vizStore';

function load(turns: [speaker: string, content: string, role?: string][]): DynamicData {
	const rows = turns.map(([speaker, content, role], i) => ({ te_source_kind: 'ai', speaker, content, role, start: i * 10, end: i * 10 + 5 }));
	const { transcript, users } = createTranscriptFromParsedText(parseCSVRows(rows));
	UserStore.set(users);
	TranscriptStore.set(transcript);
	TimelineStore.update((timeline) => ({ ...timeline, leftMarker: 0, rightMarker: 1000 }));
	const data = new DynamicData();
	data.setEndIndex(transcript.wordArray.length);
	return data;
}

describe('which turns count as questions', () => {
	const questions = (content: string, role = 'user') =>
		load([
			['Ada', content, role],
			['Ben', 'noted', 'user']
		]).getQuestionAnswerPairs().length;

	it.each([
		'that holds, right?',
		'she asked "are you sure?"',
		'I read https://example.com/?q=1 but does that hold? I think so',
		'where is it',
		'so **does it hold?** Yes',
		'they ask “why?” a lot'
	])('counts "%s"', (content) => expect(questions(content)).toBe(1));

	it.each(['see https://eric.ed.gov/?id=EJ11 for details', 'eric.ed.gov/?id=EJ11', 'const x = a?.b', 'the effect was small'])(
		'ignores "%s"',
		(content) => expect(questions(content)).toBe(0)
	);

	it('ignores question marks in tool output', () => {
		expect(questions('are you sure?', 'tool')).toBe(0);
	});
});

describe('who answers a question', () => {
	const answers = (...turns: [string, string, string][]) =>
		load(turns)
			.getQuestionAnswerPairs()
			.map((pair) => [pair.questionSpeaker, pair.answerSpeaker]);

	it('credits Claude, not the tool it used first', () => {
		expect(answers(['Ada', 'does it work?', 'user'], ['Tool:Bash', 'ls', 'tool'], ['Claude', 'yes it does', 'assistant'])).toEqual([
			['ADA', 'CLAUDE']
		]);
	});

	it('leaves a question Claude asked and then moved past unanswered', () => {
		expect(
			answers(
				['Claude', 'shall we start?', 'assistant'],
				['Tool:Bash', 'ls', 'tool'],
				['Claude', 'starting now', 'assistant'],
				['Ada', 'thanks', 'user']
			)
		).toEqual([['CLAUDE', null]]);
	});

	it('counts a choice made in a question prompt as the answer', () => {
		expect(answers(['Claude', 'which one?', 'assistant'], ['Tool:AskUserQuestion', 'the first', 'tool'])).toEqual([
			['CLAUDE', 'TOOL:ASKUSERQUESTION']
		]);
	});
});

describe('renaming a speaker', () => {
	it('keeps the speaker in views that were already drawn', () => {
		const data = load([
			['Ada', 'one two', 'user'],
			['Ben', 'three', 'user']
		]);
		data.getDynamicArrayForTurnNetwork();
		handleSpeakerRename('ADA', 'Teacher');
		expect([...data.getDynamicArrayForTurnNetwork().speakerStats.keys()]).toEqual(['Teacher', 'BEN']);
	});
});

describe('word journey', () => {
	it('is worked out once per search, and again when a speaker is hidden', () => {
		const data = load([
			['Ada', 'the tide rises', 'user'],
			['Ben', 'the tide falls', 'user']
		]);
		const first = data.getWordJourney('tide');
		expect(first.occurrences.map((found) => found.speaker)).toEqual(['ADA', 'BEN']);
		expect(data.getWordJourney('tide')).toBe(first);
		UserStore.update((users) => users.map((user) => (user.name === 'BEN' ? { ...user, enabled: false } : user)));
		expect(data.getWordJourney('tide').occurrences.map((found) => found.speaker)).toEqual(['ADA']);
	});
});

describe('speaker sort order', () => {
	let data: DynamicData;
	beforeEach(() => {
		VizStore.update((viz) => ({ ...viz, speakerSortOrder: 'default' }));
		data = load([
			['Cy', 'one'],
			['Ada', 'one two three'],
			['Ben', 'one two']
		]);
	});

	it.each([
		['garden', () => Object.keys(data.getDynamicArrayForSpeakerGarden())],
		['network', () => [...data.getDynamicArrayForTurnNetwork().speakerStats.keys()]]
	] as const)('reorders the %s after it has already been drawn once', (_, speakers) => {
		expect(speakers()).toEqual(['CY', 'ADA', 'BEN']);
		VizStore.update((viz) => ({ ...viz, speakerSortOrder: 'words' }));
		expect(speakers()).toEqual(['ADA', 'BEN', 'CY']);
		VizStore.update((viz) => ({ ...viz, speakerSortOrder: 'alpha' }));
		expect(speakers()).toEqual(['ADA', 'BEN', 'CY']);
	});
});

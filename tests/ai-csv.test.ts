import { describe, expect, it } from 'vitest';
import { parseCSVRows } from '../src/lib/core/csv-txt-parser';
import { createTranscriptFromParsedText } from '../src/lib/core/transcript-factory';

const row = (fields: Record<string, unknown>) => ({ speaker: 'Claude', content: 'hello there', start: 5, end: 9, role: 'assistant', ...fields });
const ai = (fields: Record<string, unknown> = {}) => row({ te_source_kind: 'ai', ...fields });

describe('declaring an AI session', () => {
	it('needs the marker, so a study with an Agent speaker and a role column stays human', () => {
		const parsed = parseCSVRows([row({ speaker: 'Agent', event_type: 'message' })]);
		expect(parsed.sourceKind).toBe('human');
		expect(parsed.speakerRoles).toBeUndefined();
		expect(parseCSVRows([ai()]).sourceKind).toBe('ai');
	});
});

describe('timing lens', () => {
	const rows = [ai({ start_record: 8.9, start_floor: 2 })];

	it.each([
		['record', 8.9],
		['work', 5],
		['floor', 2]
	] as const)('%s starts the turn at %d', (lens, start) => {
		expect(parseCSVRows(rows, 3, lens).turns[0]).toMatchObject({ startTime: start, endTime: 9 });
	});

	it('falls back to start when the file has no lens columns', () => {
		expect(parseCSVRows([ai()], 3, 'floor').turns[0].startTime).toBe(5);
	});
});

describe('speaker roles', () => {
	it('takes tools and agents from the name and everyone else from the most active role', () => {
		const roles = parseCSVRows([
			ai({ speaker: 'User', role: 'user' }),
			ai({ speaker: 'Claude', role: 'tool' }),
			ai({ speaker: 'Claude', role: 'assistant' }),
			ai({ speaker: 'Agent:Explore:a1', role: 'user' }),
			ai({ speaker: 'Agent:Explore:a1', role: 'assistant' }),
			ai({ speaker: 'Tool:CreateAgent', role: 'agent' }),
			ai({ speaker: 'Observer', role: 'teacher' })
		]).speakerRoles;
		expect([...roles!]).toEqual([
			['USER', 'user'],
			['CLAUDE', 'assistant'],
			['AGENT:EXPLORE:A1', 'agent'],
			['TOOL:CREATEAGENT', 'tool']
		]);
	});
});

describe('provenance', () => {
	it('reaches every word, survives a copy, and ignores unknown values', () => {
		const words = (provenance: string) => createTranscriptFromParsedText(parseCSVRows([ai({ provenance })])).transcript.wordArray;
		expect(words('marker').map((word) => word.copyWith({ startTime: 1 }).provenance)).toEqual(['marker', 'marker']);
		expect(words('guessed')[0].provenance).toBeUndefined();
	});
});

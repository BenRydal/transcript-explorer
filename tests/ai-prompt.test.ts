import { describe, expect, it } from 'vitest';
import { AI_TRANSCRIPT_PROMPT, parsePastedCsv } from '../src/lib/core/ai-prompt';
import { parseCSVRows } from '../src/lib/core/csv-txt-parser';

const header = AI_TRANSCRIPT_PROMPT.split('\n').find((line) => line.startsWith('te_source_kind,'))!;

describe('a reply to the any-provider prompt', () => {
	it('loads as an untimed AI session with speakers, roles and quoted text intact', () => {
		const rows = parsePastedCsv(
			['```csv', header, 'ai,User,user,message,,"Say ""hi"", please"', 'ai,ChatGPT,assistant,tool_call,search,"look up hi"', '```'].join('\n')
		);
		const parsed = parseCSVRows(rows!);
		expect(parsed.sourceKind).toBe('ai');
		expect(parsed.detectedTimingMode).toBe('untimed');
		expect(parsed.turns.map((turn) => [turn.speaker, turn.content])).toEqual([
			['USER', 'Say "hi", please'],
			['CHATGPT', 'look up hi']
		]);
		expect(parsed.speakerRoles?.get('USER')).toBe('user');
	});

	it('joins a reply that was continued with the header repeated', () => {
		const rows = parsePastedCsv([header, 'ai,User,user,message,,one', '```', header, 'ai,Claude,assistant,message,,two'].join('\n'));
		expect(rows?.map((row) => row.content)).toEqual(['one', 'two']);
	});

	it('reads only the code block when the AI adds a sentence around it, and keeps text that looks like a number', () => {
		const rows = parsePastedCsv(
			['Here is your transcript, as asked:', '', '```csv', header, 'ai,User,user,message,,007', '```', 'Anything else?'].join('\n')
		);
		expect(rows?.map((row) => [row.speaker, row.content])).toEqual([['User', '007']]);
	});

	it('leaves ordinary pasted dialogue to the text parser', () => {
		expect(parsePastedCsv('Alice: hello, Bob\nBob: hi, Alice')).toBeNull();
	});
});

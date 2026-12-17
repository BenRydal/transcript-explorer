import { describe, expect, it } from 'vitest';
import { AGENT_TRANSCRIPT_PROMPT, AI_TRANSCRIPT_PROMPT, parsePastedCsv } from '../src/lib/core/ai-prompt';
import { parseCSVRows } from '../src/lib/core/csv-txt-parser';

const header = AI_TRANSCRIPT_PROMPT.split('\n').find((line) => line.startsWith('te_source_kind,'))!;

describe('a reply to the any-provider prompt', () => {
	it('loads as an untimed AI session with speakers, roles and quoted text intact', () => {
		const rows = parsePastedCsv(
			['```csv', header, 'ai,User,user,message,,"Say ""hi"", please"', 'ai,ChatGPT,assistant,tool_call,search,"look up hi"', '```'].join('\n')
		);
		const parsed = parseCSVRows(rows!.rows);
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
		expect(rows?.rows.map((row) => row.content)).toEqual(['one', 'two']);
	});

	it('reads only the code block when the AI adds a sentence around it, and keeps text that looks like a number', () => {
		const rows = parsePastedCsv(
			['Here is your transcript, as asked:', '', '```csv', header, 'ai,User,user,message,,007', '```', 'Anything else?'].join('\n')
		);
		expect(rows?.rows.map((row) => [row.speaker, row.content])).toEqual([['User', '007']]);
	});

	it('notices a reply that was cut off inside its last turn, and still loads the rest', () => {
		const whole = [header, 'ai,User,user,message,,one', 'ai,ChatGPT,assistant,message,,"Here it is:', '```python', 'x = 1'];
		expect(parsePastedCsv(whole.join('\n'))).toMatchObject({ cutOff: true, rows: [{ content: 'one' }, { speaker: 'ChatGPT' }] });
		expect(parsePastedCsv([...whole, '```', 'Done."'].join('\n'))).toMatchObject({ cutOff: false });
	});

	it('survives quotes the AI forgot to double, as ChatGPT does inside code', () => {
		const code = ['```python id="4vb96c"', 'print("a", "b")', 'x = ""', '```', '', 'That prints two letters.'];
		const reply = [header, `ai,ChatGPT,assistant,message,,"${code[0]}`, ...code.slice(1, -1), `${code.at(-1)}"`, 'ai,User,user,message,,"Thanks"'];
		const parsed = parsePastedCsv(reply.join('\n'));
		expect(parsed?.cutOff).toBe(false);
		expect(parsed?.rows.map((row) => row.speaker)).toEqual(['ChatGPT', 'User']);
		expect(parsed?.rows[0].content).toContain('print("a", "b")');
		expect(parsed?.rows[0].content).toContain('That prints two letters.');
	});

	it('reads times when the AI could supply them, and reads other CSV files as usual', () => {
		const timed = parsePastedCsv([`${header},start,end`, 'ai,User,user,message,,"Hi, there",0,4.5'].join('\n'));
		expect(timed?.rows).toMatchObject([{ content: 'Hi, there', start: '0', end: '4.5' }]);
		expect(parsePastedCsv('speaker,content\nAda,"one, two"')?.rows).toEqual([{ speaker: 'Ada', content: 'one, two' }]);
	});

	it('drops the note Claude adds after the table, even when the note has quotes in it', () => {
		const reply = [
			'````',
			header,
			'ai,User,user,message,,"Hi"',
			'ai,Claude,assistant,message,,"Hello"',
			'````',
			'',
			'I left out the "start" column.'
		];
		expect(parsePastedCsv(reply.join('\n'))).toMatchObject({ cutOff: false, rows: [{ content: 'Hi' }, { content: 'Hello' }] });
	});

	it('reads a reply that quotes every field, as Claude does', () => {
		const parsed = parsePastedCsv(
			[header, '"ai","User","user","message","","Say ""hi"""', '"ai","Tool:Read","tool","tool_result","Read","1,2"'].join('\n')
		);
		expect(parsed?.rows.map((row) => [row.speaker, row.tool_name, row.content])).toEqual([
			['User', '', 'Say "hi"'],
			['Tool:Read', 'Read', '1,2']
		]);
	});

	it('asks chat apps for a code block and coding agents for a file, never both', () => {
		expect(AI_TRANSCRIPT_PROMPT).toContain('four backticks');
		expect(AGENT_TRANSCRIPT_PROMPT).toContain('transcript.csv');
		expect(AGENT_TRANSCRIPT_PROMPT).not.toContain('code block');
	});

	it('leaves ordinary pasted dialogue to the text parser', () => {
		expect(parsePastedCsv('Alice: hello, Bob\nBob: hi, Alice')).toBeNull();
	});
});

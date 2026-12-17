import { describe, expect, it } from 'vitest';
import { convertClaudeCodeSession, type AiTranscriptRow, type SessionFile } from '../src/lib/core/ai-session';

const SESSION = 'sess-0001';
const AGENT_FILE_ID = 'abcdef12xyz';

function line(entry: Record<string, unknown>): string {
	return JSON.stringify({ sessionId: SESSION, ...entry });
}

function at(seconds: number): string {
	return new Date(Date.UTC(2026, 0, 5, 10, 0, 0) + seconds * 1000).toISOString();
}

function userText(uuid: string, seconds: number, content: string, extra: Record<string, unknown> = {}): string {
	return line({ type: 'user', uuid, timestamp: at(seconds), message: { role: 'user', content }, ...extra });
}

function assistant(uuid: string, seconds: number, content: unknown[], extra: Record<string, unknown> = {}): string {
	return line({ type: 'assistant', uuid, timestamp: at(seconds), message: { role: 'assistant', model: 'model-x', content }, ...extra });
}

function toolResult(uuid: string, seconds: number, toolUseId: string, content: string): string {
	return line({
		type: 'user',
		uuid,
		timestamp: at(seconds),
		message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUseId, content }] }
	});
}

function notification(uuid: string, seconds: number, taskId: string, toolUseId: string, result: string): string {
	const body = `<task-notification>\n<task-id>${taskId}</task-id>\n<tool-use-id>${toolUseId}</tool-use-id>\n<status>completed</status>\n<summary>done</summary>\n<result>${result}</result>\n</task-notification>`;
	return userText(uuid, seconds, body);
}

const MAIN_LINES = [
	JSON.stringify({ type: 'mode', mode: 'default' }),
	userText('u1', 0, 'Please list the files in /Users/zed/work/app and tell me what you find'),
	userText('u-meta', 1, 'Base directory for this skill', { isMeta: true }),
	assistant('a1', 5, [
		{ type: 'text', text: 'Looking now.' },
		{ type: 'tool_use', id: 'toolu_BASH1', name: 'Bash', input: { command: 'ls /home/zed/app', description: 'List files' } }
	]),
	toolResult('r1', 6, 'toolu_BASH1', 'a.txt\nb.txt\nsee /home/zed/app/notes.md'),
	assistant('a2', 8, [
		{
			type: 'tool_use',
			id: 'toolu_AGENT000001',
			name: 'Agent',
			input: { subagent_type: 'Explore', description: 'Scan', prompt: 'Scan it in /Users/zed/work/app' }
		}
	]),
	notification('n1', 30, 'zzzzzzzz', 'toolu_AGENT000001', '&lt;b&gt;ok&lt;/b&gt; &amp; done'),
	notification('n2', 31, `${AGENT_FILE_ID}`, 'toolu_OTHER', 'Final report text.'),
	assistant('a3', 40, [{ type: 'text', text: 'All finished.' }]),
	line({ type: 'system', subtype: 'turn_duration', uuid: 's1', parentUuid: 'a3', timestamp: at(40.5), durationMs: 4000 })
];

const AGENT_LINES = [
	line({ type: 'user', uuid: 'g1', timestamp: at(10), isSidechain: true, agentId: AGENT_FILE_ID, message: { role: 'user', content: 'Scan it' } }),
	line({
		type: 'assistant',
		uuid: 'g2',
		timestamp: at(20),
		isSidechain: true,
		agentId: AGENT_FILE_ID,
		attributionAgent: 'Explore',
		message: { role: 'assistant', model: 'model-x', content: [{ type: 'text', text: 'Final report text.' }] }
	})
];

function nestedFiles(): SessionFile[] {
	return [
		{ path: `proj/${SESSION}.jsonl`, text: MAIN_LINES.join('\n') },
		{ path: `proj/${SESSION}/subagents/agent-${AGENT_FILE_ID}.jsonl`, text: AGENT_LINES.join('\n') },
		{ path: `proj/${SESSION}/subagents/agent-${AGENT_FILE_ID}.meta.json`, text: '{"agentType":"Explore"}' }
	];
}

function byContent(rows: AiTranscriptRow[], fragment: string): AiTranscriptRow {
	const found = rows.find((row) => row.content.includes(fragment));
	if (!found) throw new Error(`no row containing ${fragment}`);
	return found;
}

describe('convertClaudeCodeSession', () => {
	const rows = convertClaudeCodeSession(nestedFiles()).rows;

	it('separates a typed turn from a tool result and strips local paths', () => {
		const human = byContent(rows, 'Please list the files');
		expect(human).toMatchObject({
			speaker: 'User',
			role: 'user',
			event_type: 'message',
			content: 'Please list the files in <path> and tell me what you find'
		});

		const result = byContent(rows, 'a.txt');
		expect(result).toMatchObject({ speaker: 'Tool:Bash', role: 'tool', event_type: 'tool_result', content: 'a.txt\nb.txt\nsee notes.md' });
	});

	it('skips harness-injected isMeta entries', () => {
		expect(rows.some((row) => row.content.includes('Base directory'))).toBe(false);
	});

	it('keeps what a person typed alongside an image, and not the interruption marker', () => {
		const typed = (uuid: string, seconds: number, text: string) =>
			line({ type: 'user', uuid, timestamp: at(seconds), message: { role: 'user', content: [{ type: 'image' }, { type: 'text', text }] } });
		const log = [typed('i1', 0, 'What does this chart show?'), typed('i2', 3, '[Request interrupted by user]')].join('\n');
		expect(convertClaudeCodeSession([{ path: 'a.jsonl', text: log }]).rows.map((row) => [row.speaker, row.content])).toEqual([
			['User', 'What does this chart show?']
		]);
	});

	it('does not credit the person with text the harness attaches to a tool result', () => {
		const content = [
			{ type: 'tool_result', tool_use_id: 't1', content: 'ok' },
			{ type: 'text', text: 'system reminder' }
		];
		const log = line({ type: 'user', uuid: 'x1', timestamp: at(0), message: { role: 'user', content } });
		expect(convertClaudeCodeSession([{ path: 'a.jsonl', text: log }]).rows.map((row) => row.role)).toEqual(['tool']);
	});

	it('pairs a tool call with its result through the tool use id', () => {
		const call = byContent(rows, '$ ls');
		expect(call).toMatchObject({
			speaker: 'Tool:Bash',
			event_type: 'tool_call',
			tool_use_id: 'toolu_BASH1',
			content: '[List files]\n$ ls <path>'
		});
		expect(rows.filter((row) => row.tool_use_id === 'toolu_BASH1').map((row) => row.event_type)).toEqual(['tool_call', 'tool_result']);
	});

	it('attributes a task notification to the agent and drops one the agent already reported', () => {
		const kept = byContent(rows, '<b>ok');
		expect(kept).toMatchObject({
			role: 'agent',
			event_type: 'agent_result',
			content: '<b>ok</b> & done'
		});
		expect(kept.speaker).toBe('Agent:Explore:toolu_AGENT0');
		expect(rows.filter((row) => row.content === 'Final report text.')).toHaveLength(1);
		expect(rows.some((row) => row.role === 'user' && row.content.includes('task-notification'))).toBe(false);
	});

	it('merges the sub-agent log under its own name and relabels the spawn as a tool call', () => {
		const work = byContent(rows, 'Final report text.');
		expect(work).toMatchObject({ speaker: 'Agent:Explore:abcdef12' });
		expect(byContent(rows, 'Agent spawned')).toMatchObject({
			speaker: 'Tool:CreateAgent',
			content: '[Agent spawned: Explore] Scan\n\nPrompt: Scan it in <path>'
		});
		expect(rows.filter((row) => row.speaker === 'Agent:Explore:abcdef12')).toHaveLength(2);
	});

	it('gives the same rows from bare file names in any order', () => {
		const bare = nestedFiles()
			.map((file) => ({ ...file, path: file.path.split('/').pop() ?? file.path }))
			.reverse();
		expect(convertClaudeCodeSession(bare).rows).toEqual(rows);
	});

	it('tolerates lines that are not JSON, blank, or not objects', () => {
		const noisy = [
			{
				path: `${SESSION}.jsonl`,
				text: ['{"broken":', '', '   ', '[1,2]', ...MAIN_LINES.slice(0, 2), 'garbage', ...MAIN_LINES.slice(2)].join('\r\n')
			}
		];
		const noisyRows = convertClaudeCodeSession(noisy).rows;
		expect(noisyRows.map((row) => row.content)).toContain('All finished.');
	});
});

describe('timing', () => {
	const timed = (lines: string[], extra: SessionFile[] = []) =>
		convertClaudeCodeSession([{ path: `${SESSION}.jsonl`, text: lines.join('\n') }, ...extra]).rows.map((row) => [
			row.start,
			row.end,
			row.start_record,
			row.start_floor,
			row.provenance
		]);
	const words = (count: number) => Array(count).fill('word').join(' ');
	const say = (uuid: string, seconds: number, text: string) => assistant(uuid, seconds, [{ type: 'text', text }]);
	const opening = say('a0', 0, 'Hi.');

	it('counts from the first message and shows a reply as reading-speed time before it', () => {
		expect(timed([opening, say('a1', 30, words(30)), say('a2', 60, 'Done.')]).slice(1)).toEqual([
			[20, 30, 29.9, 1, 'estimated'],
			[58, 60, 59.9, 30, 'estimated']
		]);
	});

	it('does not let a reply start before earlier work ended', () => {
		expect(timed([opening, say('a1', 10, 'Yes.'), say('a2', 14, words(90))])[2]).toEqual([10, 14, 13.9, 10, 'estimated']);
	});

	it('gives a message the time it took to type, or a marker when it was too fast to have been typed', () => {
		expect(timed([opening, userText('u1', 21, words(20))])[1]).toEqual([11, 21, 20.9, 1, 'estimated']);
		expect(timed([opening, userText('u1', 21, words(40))])[1]).toEqual([1, 21, 20.9, 1, 'estimated']);
		expect(timed([opening, userText('u1', 21, words(41))])[1]).toEqual([20, 21, 20.9, 1, 'marker']);
	});

	it('uses the recorded length of a turn, cut off at the message that prompted it', () => {
		const turn = (ms: number) => line({ type: 'system', subtype: 'turn_duration', uuid: 's', parentUuid: 'a1', timestamp: at(41), durationMs: ms });
		expect(timed([userText('u1', 20, 'Go'), say('a1', 40, 'Done.'), turn(4000)])[1]).toEqual([16, 20, 19.9, 1, 'measured']);
		expect(timed([opening, userText('u1', 20, 'Go'), say('a1', 40, 'Done.'), turn(30000)])[2]).toEqual([20, 40, 39.9, 20, 'measured']);
	});

	it('gives a tool row a half-second marker and an agent the span until its result', () => {
		const call = (id: string, name: string) => assistant(`c-${id}`, 10, [{ type: 'tool_use', id, name, input: {} }]);
		expect(timed([opening, call('t1', 'Bash')])[1]).toEqual([10, 10.5, 10.4, 1, 'marker']);
		expect(timed([opening, call('t1', 'Agent'), toolResult('r1', 45, 't1', 'report')])[1]).toEqual([10, 45, 44.9, 1, 'measured']);
	});
});

describe('choosing files', () => {
	it('names the session it loaded and refuses two at once', () => {
		const [main] = nestedFiles();
		expect(convertClaudeCodeSession([{ path: 'package.json', text: '{}' }, main]).name).toBe(`${SESSION}.jsonl`);
		const other = { path: 'other.jsonl', text: main.text.replaceAll(SESSION, 'sess-0002') };
		expect(() => convertClaudeCodeSession([main, other])).toThrowError('2 sessions were selected. Load one session at a time.');
	});

	it('leaves out an agent log that belongs to another session', () => {
		const foreign = { path: 'agent-ffff.jsonl', text: AGENT_LINES.join('\n').replaceAll(SESSION, 'sess-9999') };
		const [main] = nestedFiles();
		expect(convertClaudeCodeSession([main, foreign]).rows).toEqual(convertClaudeCodeSession([main]).rows);
	});
});

describe('no usable session', () => {
	it('explains plainly when nothing can be converted', () => {
		const other = [{ path: 'chat.jsonl', text: '{"role":"user","content":"hi"}\n' }];
		expect(() => convertClaudeCodeSession(other)).toThrowError(/No Claude Code session found/);
		expect(() => convertClaudeCodeSession([])).toThrowError(/No Claude Code session found/);
		const agentOnly = [{ path: `agent-${AGENT_FILE_ID}.jsonl`, text: AGENT_LINES.join('\n') }];
		expect(() => convertClaudeCodeSession(agentOnly)).toThrowError(/No Claude Code session found/);
	});
});

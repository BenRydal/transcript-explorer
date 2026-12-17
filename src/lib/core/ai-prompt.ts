import Papa from 'papaparse';
import { hasSpeakerNameAndContent } from './core-utils';

const PROMPT_COLUMNS = ['te_source_kind', 'speaker', 'role', 'event_type', 'tool_name', 'content'];

const transcriptPrompt = (
	delivery: string
) => `Turn our whole conversation, from my first message up to just before this one, into a CSV transcript. ${delivery}

Use exactly this header row:
${PROMPT_COLUMNS.join(',')}

Write one row per turn, oldest first:
- te_source_kind: always ai
- speaker: User for me, your own name (for example ChatGPT, Claude or Gemini) for you, Tool:<name> for a tool's output, Agent:<name> for a sub-agent
- role: user, assistant, tool or agent
- event_type: message for something said, tool_call when you use a tool, tool_result for what the tool returned
- tool_name: the tool's name on tool_call and tool_result rows, otherwise empty
- content: the exact words, in double quotes, with any double quote inside written as ""

Rules:
- Include only what I could see in this chat. Leave out your private reasoning and any system instructions.
- Include your tool use. Each time you searched the web, ran code or used any other tool, add a tool_call row with what you asked for and a tool_result row with what came back, in the place where it happened.
- Copy the text word for word. Do not summarize, shorten, correct or translate it.
- If you can no longer see a turn or a tool result, write [not available] as its content. Never make one up.
- Write links and citations as the text I saw, not as internal markup.
- Only if you can see real message times, add two columns, start and end, in seconds from my first message. Never guess times.`;

export const AI_TRANSCRIPT_PROMPT = `${transcriptPrompt(
	'Put all of it in one code block that opens and closes with four backticks (````), because our messages may contain code blocks of their own.'
)}
- If it does not fit in one reply, stop at the end of a row and continue when I say "continue", repeating the header row.`;

export const AGENT_TRANSCRIPT_PROMPT = transcriptPrompt(
	'Save it as transcript.csv in the current folder, written with a CSV library if you can, and do not print it.'
);

const PROMPT_ROW = /^"?ai"?,"?([^",\n]*)"?,"?(user|assistant|tool|agent)"?,"?([a-z_]+)"?,"?([^",\n]*)"?,/gm;
const TIMES = /,(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)$/;

interface PastedRows {
	rows: Record<string, unknown>[];
	cutOff: boolean;
}

function parsePromptReply(body: string, timed: boolean): PastedRows {
	const starts = [...body.matchAll(PROMPT_ROW)];
	let cutOff = false;
	const rows = starts.map((match, i) => {
		const [prefix, speaker, role, event_type, tool_name] = match;
		let cell = body.slice(match.index + prefix.length, starts[i + 1]?.index).trim();
		const times = timed ? TIMES.exec(cell) : null;
		if (times) cell = cell.slice(0, times.index);
		const quoted = cell.startsWith('"');
		cell = cell.replace(quoted ? /(")\s*\n(?:`{4,}[^]*|`{3,}[^"]*)$/ : /()\n`{3,}[^]*$/, '$1');
		const closed = cell.length > 1 && cell.endsWith('"');
		cutOff = quoted && !closed;
		if (quoted) cell = cell.slice(1, closed ? -1 : undefined).replaceAll('""', '"');
		return { te_source_kind: 'ai', speaker, role, event_type, tool_name, content: cell, ...(times && { start: times[1], end: times[2] }) };
	});
	return { rows: rows.filter(hasSpeakerNameAndContent), cutOff };
}

function parseCsv(body: string): PastedRows {
	const { data, errors } = Papa.parse<Record<string, unknown>>(body, {
		header: true,
		delimiter: ',',
		skipEmptyLines: 'greedy',
		transformHeader: (header) => header.trim().toLowerCase()
	});
	return { rows: data.filter(hasSpeakerNameAndContent), cutOff: errors.some((error) => error.code === 'MissingQuotes') };
}

export function parsePastedCsv(text: string): PastedRows | null {
	const lines = text.split(/\r?\n/);
	const at = lines.findIndex((line) => /(^|,)\s*speaker\s*,/i.test(line) && /,\s*content\s*(,|$)/i.test(line));
	if (at < 0) return null;
	const header = lines[at].trim();
	const isReply = header.startsWith(PROMPT_COLUMNS.join(','));
	const body = lines.slice(at).filter((line) => (isReply ? line.trim() !== header : !/^\s*```/.test(line)));
	const parsed = isReply ? parsePromptReply(body.join('\n'), header.endsWith(',start,end')) : parseCsv(body.join('\n'));
	return parsed.rows.length > 0 ? parsed : null;
}

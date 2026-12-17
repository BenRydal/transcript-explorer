import Papa from 'papaparse';
import { hasSpeakerNameAndContent } from './core-utils';

const PROMPT_COLUMNS = ['te_source_kind', 'speaker', 'role', 'event_type', 'tool_name', 'content'];

export const AI_TRANSCRIPT_PROMPT = `Turn our whole conversation, from my first message up to just before this one, into a CSV transcript. Put it in one code block, or a downloadable .csv file if you can make one.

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
- Copy the text word for word. Do not summarize, shorten, correct or translate it.
- If you can no longer see a turn, write [not available] as its content. Never make one up.
- Only if you can see real message times, add two columns, start and end, in seconds from my first message. Never guess times.
- If it does not fit in one reply, stop at the end of a row and continue when I say "continue", repeating the header row.`;

export function parsePastedCsv(text: string): Record<string, unknown>[] | null {
	const lines = text.split(/\r?\n/).filter((line) => !/^\s*```/.test(line));
	const header = lines.findIndex((line) => /(^|,)\s*speaker\s*,/i.test(line) && /,\s*content\s*(,|$)/i.test(line));
	if (header < 0) return null;
	const body = lines.slice(header).join('\n');
	const { data, meta } = Papa.parse<Record<string, unknown>>(body, {
		header: true,
		delimiter: ',',
		skipEmptyLines: 'greedy',
		transformHeader: (header) => header.trim().toLowerCase()
	});
	if (!meta.fields?.includes('speaker') || !meta.fields.includes('content')) return null;
	const rows = data.filter((row) => hasSpeakerNameAndContent(row) && !(row.speaker === 'speaker' && row.content === 'content'));
	return rows.length > 0 ? rows : null;
}

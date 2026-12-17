import { countWords } from './text';
import { round3 } from './time';
import type { AiTranscriptRow, ConversationEvent } from './types';

const TYPED_WORDS_PER_SECOND = 2;
const SPOKEN_WORDS_PER_SECOND = 3;
const MIN_TYPING_WINDOW_S = 0.5;
const MIN_AGENT_SPAN_S = 1;
const MIN_REPLY_S = 2;
const MIN_ROW_S = 0.1;
const PASTED_MESSAGE_S = 1;
const DEFAULT_EVENT_S = 2;
const BACKGROUND_LAUNCH = 'Async agent launched';
const EVENT_SECONDS: Record<string, number> = { tool_call: 0.5, tool_result: 0.5, agent_spawn: 1 };

interface Timing {
	start: number;
	end: number;
	provenance: 'measured' | 'estimated' | 'marker';
}

function isTypedByPerson(event: ConversationEvent): boolean {
	return event.eventType === 'message' && event.role === 'user' && !event.speaker.startsWith('Agent:');
}

function endingAt(end: number, seconds: number, earliest: number): Pick<Timing, 'start' | 'end'> {
	const start = Math.max(end - seconds, earliest);
	if (start < end) return { start, end };
	return end > MIN_ROW_S ? { start: end - MIN_ROW_S, end } : { start: 0, end: Math.max(end, PASTED_MESSAGE_S) };
}

function timeMessage(event: ConversationEvent, coveredUntil: number): Timing {
	const words = countWords(event.content);
	if (event.role === 'assistant') {
		return { ...endingAt(event.elapsed, Math.max(words / SPOKEN_WORDS_PER_SECOND, MIN_REPLY_S), coveredUntil), provenance: 'estimated' };
	}
	if (!isTypedByPerson(event)) return { start: event.elapsed, end: event.elapsed + DEFAULT_EVENT_S, provenance: 'estimated' };
	const typingSeconds = words / TYPED_WORDS_PER_SECOND;
	const available = event.elapsed - coveredUntil;
	const typed = available > MIN_TYPING_WINDOW_S && typingSeconds <= available;
	return { ...endingAt(event.elapsed, typed ? typingSeconds : PASTED_MESSAGE_S, coveredUntil), provenance: typed ? 'estimated' : 'marker' };
}

export function eventsToRows(events: ConversationEvent[]): AiTranscriptRow[] {
	const turnSeconds = new Map<string, number>();
	const agentFinishedAt = new Map<string, number>();
	for (const event of events) {
		if (event.eventType === 'turn_duration' && event.durationMs) turnSeconds.set(event.parentEventId, event.durationMs / 1000);
		const finished = event.eventType === 'agent_result' && !event.content.startsWith(BACKGROUND_LAUNCH);
		if (finished && !agentFinishedAt.has(event.toolUseId)) agentFinishedAt.set(event.toolUseId, event.elapsed);
	}

	const rows: AiTranscriptRow[] = [];
	const laneBusyUntil = new Map<string, number>();
	let coveredUntil = 0;
	let lastTypedEnd = 0;

	for (const event of events) {
		if (event.eventType === 'turn_duration') continue;
		const at = event.elapsed;
		const busyUntil = laneBusyUntil.get(event.lane) ?? 0;
		laneBusyUntil.set(event.lane, Math.max(busyUntil, at));
		if (!event.content) continue;
		const agentEnd = event.eventType === 'agent_spawn' ? agentFinishedAt.get(event.toolUseId) : undefined;
		const turn = turnSeconds.get(event.eventId);

		let timing: Timing;
		let floorLimit: number | undefined;
		if (agentEnd !== undefined && agentEnd - at >= MIN_AGENT_SPAN_S) {
			timing = { start: at, end: agentEnd, provenance: 'measured' };
		} else if (turn !== undefined) {
			const began = Math.max(at - turn, 0);
			timing = { start: lastTypedEnd < at ? Math.max(began, lastTypedEnd) : began, end: at, provenance: 'measured' };
			floorLimit = Math.max(at - MIN_ROW_S, 0);
		} else if (event.eventType === 'message') {
			timing = timeMessage(event, busyUntil);
		} else {
			timing = { start: at, end: at + (EVENT_SECONDS[event.eventType] ?? DEFAULT_EVENT_S), provenance: 'marker' };
		}

		const { start, end, provenance } = timing;
		rows.push({
			te_source_kind: 'ai',
			speaker: event.speaker,
			content: event.content,
			start: round3(start),
			end: round3(end),
			event_type: event.eventType,
			role: event.role,
			tool_name: event.toolName,
			tool_use_id: event.toolUseId,
			start_record: round3(Math.max(end - MIN_ROW_S, 0)),
			start_floor: round3(coveredUntil ? Math.min(coveredUntil, floorLimit ?? start) : start),
			provenance
		});
		coveredUntil = Math.max(coveredUntil, end);
		if (event.eventType !== 'agent_spawn') laneBusyUntil.set(event.lane, Math.max(busyUntil, end));
		if (isTypedByPerson(event)) lastTypedEnd = Math.max(lastTypedEnd, end);
	}
	return rows;
}

import type { JsonObject } from './json';

export interface SessionFile {
	path: string;
	text: string;
}

export type AiTranscriptRow = {
	te_source_kind: 'ai';
	speaker: string;
	content: string;
	start: number;
	end: number;
	event_type: string;
	role: string;
	tool_name: string;
	tool_use_id: string;
	start_record: number;
	start_floor: number;
	provenance: string;
};

export interface LogEntry {
	raw: JsonObject;
	agentLabel: string;
}

export interface SessionLog {
	name: string;
	entries: LogEntry[];
	subagentFileCount: number;
	agentTypes: Map<string, string>;
}

export interface ConversationEvent {
	eventId: string;
	parentEventId: string;
	lane: string;
	elapsed: number;
	durationMs: number;
	speaker: string;
	role: string;
	eventType: string;
	content: string;
	toolName: string;
	toolUseId: string;
	agentId: string;
}

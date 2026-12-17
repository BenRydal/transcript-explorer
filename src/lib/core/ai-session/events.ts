import { asObject, asString, asText, isObject, spacedJson, type JsonObject, type JsonValue } from './json';
import { parseTaskNotification, sanitizeContent } from './text';
import { isoToMs, secondsSince } from './time';
import type { ConversationEvent, LogEntry, SessionLog } from './types';

const DELEGATION_TOOL_SPEAKER = 'Tool:CreateAgent';
const USER_NAME = 'User';
const INTERRUPTION = '[Request interrupted by user';

interface AgentSpawn {
	agentType: string;
	agentId: string;
}

function toolCallText(toolName: string, input: JsonObject): string {
	if (toolName === 'Bash') {
		const content = `$ ${asText(input.command)}`;
		return input.description ? `[${asText(input.description)}]\n${content}` : content;
	}
	if (toolName === 'Read') return `[Read file: ${asText(input.file_path)}]`;
	if (toolName === 'Write') return `[Write file: ${asText(input.file_path)}]\n${asText(input.content)}`;
	if (toolName === 'Edit') {
		return `[Edit file: ${asText(input.file_path)}]\n- ${asText(input.old_string).slice(0, 200)}\n+ ${asText(input.new_string).slice(0, 200)}`;
	}
	if (toolName === 'Grep') return `[Grep: ${asText(input.pattern)}]`;
	if (toolName === 'Glob') return `[Glob: ${asText(input.pattern)}]`;
	return `[${toolName}] ${spacedJson(input).slice(0, 500)}`;
}

function toolResultText(content: JsonValue | undefined): string {
	if (Array.isArray(content)) {
		return content
			.filter((part) => isObject(part) && part.type === 'text')
			.map((part) => asString(asObject(part).text))
			.join('\n');
	}
	return asText(content);
}

export function buildEvents(log: SessionLog): ConversationEvent[] {
	const events: ConversationEvent[] = [];
	const activeAgents = new Map<string, AgentSpawn>();
	const pendingTools = new Map<string, string>();

	const first = log.entries.find((entry) => entry.raw.timestamp && (entry.raw.type === 'user' || entry.raw.type === 'assistant'));
	const startMs = first ? isoToMs(asString(first.raw.timestamp)) : 0;

	function emit(entry: LogEntry, fields: Partial<ConversationEvent> & Pick<ConversationEvent, 'speaker' | 'role' | 'eventType' | 'content'>): void {
		const timestampMs = isoToMs(asString(entry.raw.timestamp));
		events.push({
			eventId: asString(entry.raw.uuid),
			parentEventId: asString(entry.raw.parentUuid),
			elapsed: timestampMs ? secondsSince(timestampMs, startMs) : 0,
			durationMs: 0,
			toolName: '',
			toolUseId: '',
			agentId: '',
			...fields
		});
	}

	function alreadyRecorded(speaker: string, content: string): boolean {
		if (!content) return false;
		const needle = content.trim();
		return events.some((event) => event.speaker === speaker && event.content.trim() === needle);
	}

	function resolveNotifiedAgent(taskId: string, toolUseId: string): { agentType: string; agentId: string } {
		const shortId = taskId.slice(0, 8);
		const known = shortId ? log.agentTypes.get(shortId) : undefined;
		if (known !== undefined) return { agentType: known, agentId: shortId };
		const spawn = activeAgents.get(toolUseId);
		if (spawn) return spawn;
		return { agentType: 'unknown', agentId: shortId || 'unknown' };
	}

	function speakerFor(entry: LogEntry, fallback: string): string {
		return entry.agentLabel || fallback;
	}

	function userEntry(entry: LogEntry): void {
		const message = asObject(entry.raw.message);
		const content = message.content === undefined ? '' : message.content;
		const hasToolResult = Array.isArray(content) && content.some((block) => isObject(block) && block.type === 'tool_result');
		if (entry.raw.isMeta && !entry.raw.isSidechain && !hasToolResult) return;

		if (typeof content === 'string') {
			const cleaned = sanitizeContent(content);
			const notification = parseTaskNotification(cleaned);
			if (notification) {
				const { agentType, agentId } = resolveNotifiedAgent(notification.taskId, notification.toolUseId);
				const speaker = `Agent:${agentType}:${agentId}`;
				if (alreadyRecorded(speaker, notification.body)) return;
				emit(entry, {
					speaker,
					role: 'agent',
					eventType: 'agent_result',
					content: notification.body,
					toolName: 'Agent',
					toolUseId: notification.toolUseId,
					agentId
				});
			} else if (cleaned) {
				emit(entry, { speaker: speakerFor(entry, USER_NAME), role: 'user', eventType: 'message', content: cleaned });
			}
			return;
		}
		if (!Array.isArray(content)) return;

		for (const block of content) {
			if (!isObject(block)) continue;
			if (block.type === 'text') {
				const typed = sanitizeContent(asString(block.text));
				if (typed && !hasToolResult && !typed.startsWith(INTERRUPTION)) {
					emit(entry, { speaker: speakerFor(entry, USER_NAME), role: 'user', eventType: 'message', content: typed });
				}
			}
			if (block.type !== 'tool_result') continue;
			const toolUseId = asString(block.tool_use_id);
			const resultText = toolResultText(block.content);
			const toolName = pendingTools.get(toolUseId) ?? 'Unknown';
			pendingTools.delete(toolUseId);
			const spawn = activeAgents.get(toolUseId);
			if (spawn) {
				emit(entry, {
					speaker: log.subagentFileCount ? DELEGATION_TOOL_SPEAKER : `Agent:${spawn.agentType}:${spawn.agentId}`,
					role: 'agent',
					eventType: 'agent_result',
					content: sanitizeContent(resultText),
					toolName: 'Agent',
					toolUseId,
					agentId: spawn.agentId
				});
				activeAgents.delete(toolUseId);
			} else {
				emit(entry, {
					speaker: `Tool:${toolName}`,
					role: 'tool',
					eventType: 'tool_result',
					content: sanitizeContent(resultText),
					toolName,
					toolUseId
				});
			}
		}
	}

	function assistantEntry(entry: LogEntry): void {
		const message = asObject(entry.raw.message);
		if (!Array.isArray(message.content)) return;

		for (const block of message.content) {
			if (!isObject(block)) continue;
			if (block.type === 'text') {
				emit(entry, {
					speaker: speakerFor(entry, 'Claude'),
					role: 'assistant',
					eventType: 'message',
					content: sanitizeContent(asString(block.text))
				});
			} else if (block.type === 'tool_use') {
				const toolName = asText(block.name);
				const toolId = asString(block.id);
				const input = asObject(block.input);
				pendingTools.set(toolId, toolName);
				if (toolName === 'Agent') {
					const agentType = asText(input.subagent_type) || 'general-purpose';
					const agentId = toolId.slice(0, 12);
					activeAgents.set(toolId, { agentType, agentId });
					emit(entry, {
						speaker: log.subagentFileCount ? DELEGATION_TOOL_SPEAKER : `Agent:${agentType}:${agentId}`,
						role: 'agent',
						eventType: 'agent_spawn',
						content: sanitizeContent(`[Agent spawned: ${agentType}] ${asText(input.description)}\n\nPrompt: ${asText(input.prompt)}`),
						toolName: 'Agent',
						toolUseId: toolId,
						agentId
					});
				} else {
					emit(entry, {
						speaker: speakerFor(entry, `Tool:${toolName}`),
						role: 'tool',
						eventType: 'tool_call',
						content: sanitizeContent(toolCallText(toolName, input)),
						toolName,
						toolUseId: toolId
					});
				}
			}
		}
	}

	for (const entry of log.entries) {
		if (entry.raw.type === 'user') userEntry(entry);
		else if (entry.raw.type === 'assistant') assistantEntry(entry);
		else if (entry.raw.type === 'system' && entry.raw.subtype === 'turn_duration') {
			const duration = entry.raw.durationMs;
			emit(entry, {
				speaker: 'System',
				role: 'system',
				eventType: 'turn_duration',
				content: '',
				durationMs: typeof duration === 'number' ? duration : 0
			});
		}
	}
	return events;
}

import { asObject, asString, asText, isObject, spacedJson, type JsonObject, type JsonValue } from './json';
import { parseTaskNotification, readTyped, sanitizeContent, TASK_NOTIFICATION_OPEN } from './text';
import { isoToMs, secondsSince } from './time';
import type { ConversationEvent, LogEntry, SessionLog } from './types';

const DELEGATION_TOOL_SPEAKER = 'Tool:CreateAgent';
const USER_NAME = 'User';
const HARNESS_NOTICE = '[SYSTEM NOTIFICATION';
const REPORT_FOOTER = / ?agentId: [^ ]+ .*$/;
const MIN_REPEAT_CHARS = 80;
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
		return `[Edit file: ${asText(input.file_path)}]\n- ${asText(input.old_string)}\n+ ${asText(input.new_string)}`;
	}
	if (toolName === 'Grep') return `[Grep: ${asText(input.pattern)}]`;
	if (toolName === 'Glob') return `[Glob: ${asText(input.pattern)}]`;
	return `[${toolName}] ${spacedJson(input)}`;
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

function queuedMessage(raw: JsonObject): string {
	const attachment = asObject(raw.attachment);
	if (raw.type !== 'attachment' || attachment.type !== 'queued_command' || attachment.isMeta) return '';
	const text = toolResultText(attachment.prompt);
	const notification = text.indexOf(TASK_NOTIFICATION_OPEN);
	return notification < 0 ? text : text.slice(notification);
}

const comparable = (text: string) => sanitizeContent(text).replace(/\s+/g, ' ');

function collectDelegation(entries: LogEntry[]): { instructions: string[]; spoken: string[] } {
	const instructions: string[] = [];
	const spoken = new Set<string>();
	for (const { raw, agentLabel } of entries) {
		const { content } = asObject(raw.message);
		if (raw.type !== 'assistant' || !Array.isArray(content)) continue;
		for (const block of content) {
			if (!isObject(block)) continue;
			const input = asObject(block.input);
			if (block.type === 'tool_use' && block.name === 'Agent') instructions.push(comparable(asText(input.prompt)));
			if (block.type === 'tool_use' && block.name === 'SendMessage') instructions.push(comparable(asText(input.message)));
			if (block.type === 'text' && agentLabel) spoken.add(comparable(asString(block.text)));
		}
	}
	return { instructions: instructions.filter(Boolean), spoken: [...spoken].filter(Boolean).sort((a, b) => b.length - a.length) };
}

export function buildEvents(log: SessionLog): ConversationEvent[] {
	const events: ConversationEvent[] = [];
	const activeAgents = new Map<string, AgentSpawn>();
	const toolNames = new Map<string, string>();
	const { instructions, spoken } = collectDelegation(log.entries);

	const first = log.entries.find((entry) => entry.raw.timestamp && (entry.raw.type === 'user' || entry.raw.type === 'assistant'));
	const startMs = first ? isoToMs(asString(first.raw.timestamp)) : 0;

	function emit(entry: LogEntry, fields: Partial<ConversationEvent> & Pick<ConversationEvent, 'speaker' | 'role' | 'eventType' | 'content'>): void {
		const timestampMs = isoToMs(asString(entry.raw.timestamp));
		events.push({
			eventId: asString(entry.raw.uuid),
			parentEventId: asString(entry.raw.parentUuid),
			lane: entry.agentLabel,
			elapsed: timestampMs ? secondsSince(timestampMs, startMs) : 0,
			durationMs: 0,
			toolName: '',
			toolUseId: '',
			agentId: '',
			...fields
		});
	}

	function unlessRepeated(report: string): string {
		const text = comparable(report).replace(REPORT_FOOTER, '');
		const repeated = spoken.find((said) => text === said || (said.length >= MIN_REPEAT_CHARS && text.includes(said)));
		return repeated ? text.replace(repeated, () => '').trim() : sanitizeContent(report);
	}

	function emitTyped(entry: LogEntry, content: string): void {
		const received = comparable(content);
		if (entry.agentLabel && (received.startsWith(HARNESS_NOTICE) || instructions.some((sent) => received.includes(sent)))) return;
		emit(entry, {
			speaker: entry.agentLabel ? 'Claude' : USER_NAME,
			role: entry.agentLabel ? 'assistant' : 'user',
			eventType: 'message',
			content
		});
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
			const cleaned = sanitizeContent(readTyped(content));
			const notification = parseTaskNotification(cleaned);
			const commandName = notification && toolNames.get(notification.toolUseId);
			if (notification && commandName && commandName !== 'Agent') {
				emit(entry, {
					speaker: `Tool:${commandName}`,
					role: 'tool',
					eventType: 'tool_result',
					content: notification.body,
					toolName: commandName,
					toolUseId: notification.toolUseId
				});
			} else if (notification) {
				const { agentType, agentId } = resolveNotifiedAgent(notification.taskId, notification.toolUseId);
				const speaker = `Agent:${agentType}:${agentId}`;
				emit(entry, {
					speaker,
					role: 'agent',
					eventType: 'agent_result',
					content: unlessRepeated(notification.body),
					toolName: 'Agent',
					toolUseId: notification.toolUseId,
					agentId
				});
			} else if (cleaned) {
				emitTyped(entry, cleaned);
			}
			return;
		}
		if (!Array.isArray(content)) return;

		for (const block of content) {
			if (!isObject(block)) continue;
			if (block.type === 'text') {
				const typed = sanitizeContent(readTyped(asString(block.text)));
				if (typed && !hasToolResult && !typed.startsWith(INTERRUPTION)) {
					emitTyped(entry, typed);
				}
			}
			if (block.type !== 'tool_result') continue;
			const toolUseId = asString(block.tool_use_id);
			const resultText = toolResultText(block.content);
			const toolName = toolNames.get(toolUseId) ?? 'Unknown';
			const spawn = activeAgents.get(toolUseId);
			if (spawn) {
				emit(entry, {
					speaker: log.subagentFileCount ? DELEGATION_TOOL_SPEAKER : `Agent:${spawn.agentType}:${spawn.agentId}`,
					role: 'agent',
					eventType: 'agent_result',
					content: unlessRepeated(resultText),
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
		const fromApp = entry.raw.isApiErrorMessage || message.model === '<synthetic>';

		for (const block of message.content) {
			if (!isObject(block)) continue;
			if (block.type === 'text') {
				emit(entry, {
					speaker: fromApp ? 'System' : speakerFor(entry, 'Claude'),
					role: fromApp ? 'system' : 'assistant',
					eventType: 'message',
					content: sanitizeContent(asString(block.text))
				});
			} else if (block.type === 'tool_use') {
				const toolName = asText(block.name);
				const toolId = asString(block.id);
				const input = asObject(block.input);
				toolNames.set(toolId, toolName);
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
		const queued = queuedMessage(entry.raw);
		if (queued) userEntry({ ...entry, raw: { ...entry.raw, message: { content: queued } } });
		else if (entry.raw.type === 'user') userEntry(entry);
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

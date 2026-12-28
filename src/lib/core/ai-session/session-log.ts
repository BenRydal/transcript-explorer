import { asString, isObject, parseJsonLines, type JsonObject } from './json';
import type { LogEntry, SessionFile, SessionLog } from './types';

interface ParsedFile {
	segments: string[];
	name: string;
	stem: string;
	records: JsonObject[];
	conversational: JsonObject[];
	sessionId: string;
}

const SUBAGENT_NAME = /^agent-.*\.jsonl$/;

function parseFile(file: SessionFile): ParsedFile {
	const segments = file.path.replace(/\\/g, '/').split('/').filter(Boolean);
	const name = segments[segments.length - 1] ?? '';
	const records = parseJsonLines(file.text).filter(isObject);
	const conversational = records.filter((record) => record.type === 'user' || record.type === 'assistant');
	const sessionId = asString(records.find((record) => asString(record.sessionId))?.sessionId);
	return { segments, name, stem: name.replace(/\.[^.]*$/, ''), records, conversational, sessionId };
}

function isSubagent(file: ParsedFile): boolean {
	if (SUBAGENT_NAME.test(file.name)) return true;
	return file.conversational.length > 0 && file.conversational.every((record) => record.isSidechain === true && asString(record.agentId) !== '');
}

function subagentId(file: ParsedFile): string {
	if (SUBAGENT_NAME.test(file.name)) return file.stem.slice('agent-'.length);
	return asString(file.records.find((record) => asString(record.agentId))?.agentId);
}

function belongsTo(agent: ParsedFile, main: ParsedFile): boolean {
	const parent = agent.segments[agent.segments.length - 3];
	if (agent.segments[agent.segments.length - 2] === 'subagents' && parent !== undefined) return parent === main.stem;
	return !agent.sessionId || !main.sessionId || agent.sessionId === main.sessionId;
}

function timestampKey(entry: LogEntry): string {
	return asString(entry.raw.timestamp);
}

export function loadSessionLog(files: SessionFile[]): SessionLog {
	const parsed = files
		.filter((file) => !file.path.endsWith('.meta.json'))
		.map(parseFile)
		.filter((file) => SUBAGENT_NAME.test(file.name) || file.conversational.length > 0);
	const mains = parsed.filter((file) => !isSubagent(file) && file.conversational.length > 0);
	if (mains.length === 0) {
		throw new Error('No Claude Code session found in the selected files. Choose the session .jsonl file, plus its subagent files if it has any.');
	}
	if (mains.length > 1) throw new Error(`${mains.length} sessions were selected. Load one session at a time.`);
	const [main] = mains;

	const entries: LogEntry[] = main.records.map((raw) => ({ raw, agentLabel: '' }));
	const agentTypes = new Map<string, string>();
	const agents = parsed
		.filter((file) => file !== main && isSubagent(file) && belongsTo(file, main))
		.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
	for (const agent of agents) {
		const agentId = subagentId(agent);
		let agentType = 'general-purpose';
		for (const record of agent.records) {
			agentType = asString(record.attributionAgent) || agentType;
		}
		const shortId = agentId.slice(0, 8);
		agentTypes.set(shortId, agentType);
		const agentLabel = `Agent:${agentType}:${shortId}`;
		for (const raw of agent.records) entries.push({ raw, agentLabel });
	}

	const keyed = entries.map((entry) => ({ entry, key: timestampKey(entry) }));
	keyed.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
	return { name: main.name, entries: keyed.map(({ entry }) => entry), subagentFileCount: agents.length, agentTypes };
}

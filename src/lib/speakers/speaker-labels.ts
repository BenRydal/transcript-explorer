import type { User } from '../../models/user';

const KINDS: Partial<Record<NonNullable<User['role']>, string>> = { tool: 'Tool', agent: 'Agent' };
const TOOL_PREFIX = /^tool:/i;
const TOOL_SERVER = /^mcp__.+?__(?=.)/i;
const AGENT_NAME = /^agent:(.+?)(?::([^:]+))?$/i;

interface SpeakerLabel {
	text: string;
	kind: string;
	id: string;
}

const cache = new WeakMap<readonly User[], Map<string, SpeakerLabel>>();

function shorten({ name, role }: User): SpeakerLabel {
	const kind = (role && KINDS[role]) ?? '';
	const agent = role === 'agent' && AGENT_NAME.exec(name);
	if (agent) return { text: agent[1], kind, id: agent[2] ?? '' };
	return { text: role === 'tool' ? name.replace(TOOL_PREFIX, '').replace(TOOL_SERVER, '') : name, kind, id: '' };
}

function countBy(labels: Iterable<SpeakerLabel>): Map<string, number> {
	const counts = new Map<string, number>();
	for (const { text } of labels) counts.set(text, (counts.get(text) ?? 0) + 1);
	return counts;
}

function buildLabels(users: readonly User[]): Map<string, SpeakerLabel> {
	const labels = new Map(users.map((user) => [user.name, shorten(user)]));
	const shared = countBy(labels.values());
	const numbered = new Map<string, number>();
	for (const label of labels.values()) {
		if (label.kind !== 'Agent' || shared.get(label.text) === 1) continue;
		const number = (numbered.get(label.text) ?? 0) + 1;
		numbered.set(label.text, number);
		label.text = `${label.text} ${number}`;
	}
	const repeated = countBy(labels.values());
	for (const [name, label] of labels) if (repeated.get(label.text) !== 1) label.text = name;
	return labels;
}

export function speakerLabel(users: readonly User[], speaker: string): SpeakerLabel {
	let labels = cache.get(users);
	if (!labels) cache.set(users, (labels = buildLabels(users)));
	return labels.get(speaker) ?? { text: speaker, kind: '', id: '' };
}

export function speakerLabels(users: readonly User[], speakers: readonly string[]): string[] {
	return speakers.map((speaker) => speakerLabel(users, speaker).text);
}

export function speakerHeading(users: readonly User[], speaker: string): string {
	const { text, kind, id } = speakerLabel(users, speaker);
	const tag = [kind, id].filter(Boolean).join(' ');
	return tag ? `<b>${text}</b> <span style="font-size: 0.75em; opacity: 0.7">${tag}</span>` : `<b>${text}</b>`;
}

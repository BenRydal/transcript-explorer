import type { SourceKind } from '../../models/transcript';
import type { SpeakerRole } from '../../models/user';
import { normalizeSpeakerName } from './string-utils';

const ROLE_PRECEDENCE: SpeakerRole[] = ['agent', 'assistant', 'tool', 'system', 'user'];

const lowered = (value: unknown) =>
	String(value ?? '')
		.trim()
		.toLowerCase();

export function detectSourceKind(rows: Record<string, unknown>[]): SourceKind {
	return lowered(rows[0]?.['te_source_kind']) === 'ai' ? 'ai' : 'human';
}

function roleFromName(speaker: string): SpeakerRole | undefined {
	if (speaker.startsWith('TOOL:')) return 'tool';
	return speaker.startsWith('AGENT:') ? 'agent' : undefined;
}

export function collectSpeakerRoles(rows: Record<string, unknown>[]): Map<string, SpeakerRole> {
	const roles = new Map<string, SpeakerRole>();
	for (const row of rows) {
		const speaker = normalizeSpeakerName(String(row['speaker'] ?? ''));
		const role = roleFromName(speaker) ?? ROLE_PRECEDENCE.find((known) => known === lowered(row['role']));
		if (!speaker || !role) continue;
		const current = roles.get(speaker);
		if (!current || ROLE_PRECEDENCE.indexOf(role) < ROLE_PRECEDENCE.indexOf(current)) roles.set(speaker, role);
	}
	return roles;
}

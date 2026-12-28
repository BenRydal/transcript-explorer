import type { SpeakerRole } from '../../models/user';

export type QuestionKind = 'conversational' | 'elicitation' | 'inter-agent';

export function classifyQuestion(role: SpeakerRole | undefined): QuestionKind {
	if (role === 'agent') return 'inter-agent';
	return role === 'tool' ? 'elicitation' : 'conversational';
}

export function kindsPresent(kinds: readonly QuestionKind[]): QuestionKind[] {
	const order: QuestionKind[] = ['conversational', 'elicitation', 'inter-agent'];
	const seen = new Set(kinds);
	return order.filter((k) => seen.has(k));
}

export const KIND_LABELS: Record<QuestionKind, string> = {
	conversational: 'Conversational',
	elicitation: 'Structured elicitation',
	'inter-agent': 'Inter-agent'
};

import type { SpeakerRole, User } from '../../models/user';

export type ActorGroup = 'person' | 'primary' | 'agents' | 'tools';

export const ACTOR_GROUPS: Record<ActorGroup, { label: string; color: string }> = {
	person: { label: 'Person', color: '#E69F00' },
	primary: { label: 'Primary AI', color: '#0072B2' },
	agents: { label: 'Agents', color: '#009E73' },
	tools: { label: 'Tools', color: '#CC79A7' }
};

const GROUP_OF_ROLE: Partial<Record<SpeakerRole, ActorGroup>> = { assistant: 'primary', agent: 'agents', tool: 'tools' };

export function actorGroupOf(role: SpeakerRole | undefined): ActorGroup {
	return (role && GROUP_OF_ROLE[role]) ?? 'person';
}

export function groupSizes(users: readonly User[]): [ActorGroup, number][] {
	return (Object.keys(ACTOR_GROUPS) as ActorGroup[])
		.map((group): [ActorGroup, number] => [group, users.filter((user) => actorGroupOf(user.role) === group).length])
		.filter(([, size]) => size > 0);
}

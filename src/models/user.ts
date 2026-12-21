export type SpeakerRole = 'user' | 'assistant' | 'tool' | 'agent' | 'system';

export interface User {
	name: string;
	color: string;
	enabled: boolean;
	role?: SpeakerRole;
}

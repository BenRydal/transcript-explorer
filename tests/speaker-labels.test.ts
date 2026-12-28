import { describe, expect, it } from 'vitest';
import { speakerHeading, speakerLabel } from '../src/lib/speakers/speaker-labels';
import type { SpeakerRole } from '../src/models/user';

const people = (...speakers: [string, SpeakerRole?][]) => speakers.map(([name, role]) => ({ name, role, enabled: true, color: '#000000' }));
const labels = (...speakers: [string, SpeakerRole?][]) => {
	const users = people(...speakers);
	return users.map((user) => speakerLabel(users, user.name).text);
};

describe('speaker labels', () => {
	it('drops the type from a tool or agent, and numbers agents of the same type', () => {
		expect(
			labels(
				['CLAUDE', 'assistant'],
				['TOOL:READ', 'tool'],
				['AGENT:EXPLORE:A1', 'agent'],
				['AGENT:PLAN:B2', 'agent'],
				['AGENT:EXPLORE:C3', 'agent'],
				['AGENT:HELPER', 'agent']
			)
		).toEqual(['CLAUDE', 'READ', 'EXPLORE 1', 'PLAN', 'EXPLORE 2', 'HELPER']);
	});

	it('keeps the full name when two speakers would look the same', () => {
		expect(labels(['TOOL:MCP__MAIL__SEARCH', 'tool'], ['TOOL:MCP__DRIVE__SEARCH', 'tool'], ['TOOL:MCP__MAIL__SEND', 'tool'])).toEqual([
			'TOOL:MCP__MAIL__SEARCH',
			'TOOL:MCP__DRIVE__SEARCH',
			'SEND'
		]);
		expect(labels(['READ', 'user'], ['TOOL:READ', 'tool'])).toEqual(['READ', 'TOOL:READ']);
	});

	it('leaves classroom and renamed speakers alone', () => {
		expect(labels(['TOOL: GROUP A'], ['Reader', 'tool'])).toEqual(['TOOL: GROUP A', 'Reader']);
	});

	it('tags the type in a tooltip heading, with the id that tells agents apart', () => {
		const users = people(['AGENT:EXPLORE:A1', 'agent'], ['ADA', 'user']);
		expect(speakerHeading(users, 'AGENT:EXPLORE:A1')).toContain('>Agent A1<');
		expect(speakerHeading(users, 'ADA')).toBe('<b>ADA</b>');
	});
});

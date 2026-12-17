import { Bot, MessageCircle, MessageSquare, Sparkles, SquareTerminal } from '@lucide/svelte';
import type { Component } from 'svelte';
import { AGENT_TRANSCRIPT_PROMPT, AI_TRANSCRIPT_PROMPT } from '../core/ai-prompt';

export interface GuideStep {
	title: string;
	clicks?: string[];
	note?: string;
	copy?: { label: string; text: string };
	link?: { label: string; href: string };
	showCopyIcon?: boolean;
}

export interface GuideMethod {
	id: string;
	label: string;
	summary: string;
	steps: GuideStep[];
	help?: string;
}

export interface GuideApp {
	id: string;
	name: string;
	icon: Component;
	methods: GuideMethod[];
}

const openExplorer = { label: 'Open Transcript Explorer', href: '/' };

function oneChat(name: string, site: string): GuideMethod {
	return {
		id: 'one',
		label: 'One conversation',
		summary: 'Opens in Transcript Explorer.',
		steps: [
			{ title: 'Copy the prompt', copy: { label: 'Copy prompt', text: AI_TRANSCRIPT_PROMPT } },
			{ title: 'Open your conversation', link: { label: `Open ${name}`, href: site } },
			{ title: 'Paste the prompt and send it', note: 'If it stops early, send “continue”.' },
			{ title: 'Copy the whole reply', showCopyIcon: true },
			{ title: 'Paste it into Transcript Explorer', clicks: ['Data', 'Paste text', 'Import'], link: openExplorer }
		]
	};
}

export const GUIDE_APPS: GuideApp[] = [
	{
		id: 'chatgpt',
		name: 'ChatGPT',
		icon: MessageCircle,
		methods: [
			oneChat('ChatGPT', 'https://chatgpt.com'),
			{
				id: 'all',
				label: 'Full history',
				summary: 'An exact record of every chat. Transcript Explorer cannot open it yet.',
				help: 'https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data',
				steps: [
					{ title: 'Open ChatGPT and sign in', link: { label: 'Open ChatGPT', href: 'https://chatgpt.com' } },
					{ title: 'Ask for your data', clicks: ['Your name', 'Settings', 'Data controls', 'Export'] },
					{ title: 'Wait for the email or text', note: 'It can take up to 7 days.' },
					{ title: 'Click Download data export', note: 'The link works for 24 hours.' },
					{ title: 'Unzip it and open index.html' }
				]
			}
		]
	},
	{
		id: 'claude',
		name: 'Claude',
		icon: MessageSquare,
		methods: [
			oneChat('Claude', 'https://claude.ai'),
			{
				id: 'all',
				label: 'Full history',
				summary: 'An exact record of every chat. Transcript Explorer cannot open it yet.',
				help: 'https://support.claude.com/en/articles/9450526-export-your-claude-data',
				steps: [
					{ title: 'Open Claude on a computer', note: 'The phone app cannot do this.', link: { label: 'Open Claude', href: 'https://claude.ai' } },
					{ title: 'Ask for your data', clicks: ['Settings', 'Privacy', 'Export data'] },
					{ title: 'Download it from the email', note: 'The link works for 24 hours.' }
				]
			}
		]
	},
	{
		id: 'gemini',
		name: 'Gemini',
		icon: Sparkles,
		methods: [
			oneChat('Gemini', 'https://gemini.google.com'),
			{
				id: 'all',
				label: 'Full history',
				summary: 'An exact record of every chat. Transcript Explorer cannot open it yet.',
				help: 'https://support.google.com/gemini/answer/16920332',
				steps: [
					{ title: 'Open Google Takeout', link: { label: 'Open Takeout', href: 'https://takeout.google.com' } },
					{ title: 'Clear the list, then tick My Activity', clicks: ['Deselect all', 'My Activity'] },
					{ title: 'Keep only Gemini', clicks: ['All activity data included', 'Deselect all', 'Gemini Apps', 'OK'] },
					{ title: 'Ask for your data', clicks: ['Next step', 'Create export'] },
					{ title: 'Download it from the email' }
				]
			}
		]
	},
	{
		id: 'claude-code',
		name: 'Claude Code',
		icon: SquareTerminal,
		methods: [
			{
				id: 'file',
				label: 'Session file',
				summary: 'Opens in Transcript Explorer, with real times.',
				help: 'https://code.claude.com/docs/en/sessions',
				steps: [
					{
						title: 'Open the folder ~/.claude/projects',
						copy: { label: 'Copy folder path', text: '~/.claude/projects' },
						clicks: ['Finder', 'Go', 'Go to Folder'],
						note: 'On a Mac, click these, then paste the path.'
					},
					{ title: 'Find the newest .jsonl file', note: 'It is inside your project’s folder. Files are deleted after 30 days.' },
					{
						title: 'Drop it into Transcript Explorer',
						clicks: ['Data', 'Upload file'],
						note: 'If a folder has the same name, drop that in too.',
						link: openExplorer
					}
				]
			}
		]
	},
	{
		id: 'agents',
		name: 'Other agents',
		icon: Bot,
		methods: [
			{
				id: 'file',
				label: 'Codex, Cursor, Copilot and others',
				summary: 'Opens in Transcript Explorer.',
				steps: [
					{ title: 'Copy the prompt', copy: { label: 'Copy prompt', text: AGENT_TRANSCRIPT_PROMPT } },
					{ title: 'Send it as your last message', note: 'The agent saves a file called transcript.csv.' },
					{ title: 'Upload that file', clicks: ['Data', 'Upload file'], link: openExplorer }
				]
			}
		]
	}
];

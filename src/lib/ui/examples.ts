import { GraduationCap, Landmark, Mic, Bot, MessageSquare, Wrench, Network } from '@lucide/svelte';
import type { Component } from 'svelte';

/**
 * Built-in example transcripts.
 *
 * Shared between DataPanel (onboarding / load flow) and AppNavbar
 * (quick-access dropdown) so both discovery paths render the same
 * catalog and keep the active-selection indicator in sync.
 *
 * The actual load pipeline (fetch → parse → hydrate stores) lives in
 * `handleLoadExample` on `+page.svelte`; this module only owns the
 * static menu data so the two UI sites don't drift out of step.
 */
export interface ExampleOption {
	value: string;
	label: string;
	icon: Component;
	kind: 'talk' | 'ai';
}

export const EXAMPLES: readonly ExampleOption[] = [
	{ value: 'example-1', label: 'Kindergarten Activity', icon: GraduationCap, kind: 'talk' },
	{ value: 'example-3', label: '3rd Grade Classroom Discussion', icon: GraduationCap, kind: 'talk' },
	{ value: 'example-4', label: '8th Grade Science Lesson', icon: GraduationCap, kind: 'talk' },
	{ value: 'example-2', label: 'Museum Gallery Visit', icon: Landmark, kind: 'talk' },
	{ value: 'example-5', label: '2020 Presidential Debate', icon: Mic, kind: 'talk' },
	{ value: 'example-6', label: 'LaMDA Interview', icon: MessageSquare, kind: 'ai' },
	{ value: 'example-7', label: 'Bing Chat Conversation', icon: MessageSquare, kind: 'ai' },
	{ value: 'web-design-chat', label: 'Website Design: Chat Only', icon: MessageSquare, kind: 'ai' },
	{ value: 'web-design-tools', label: 'Website Design: With Tools', icon: Wrench, kind: 'ai' },
	{ value: 'web-design-single-agent', label: 'Website Design: Single Agent', icon: Bot, kind: 'ai' },
	{ value: 'web-design-multi-agent', label: 'Website Design: Multiple Agents', icon: Network, kind: 'ai' }
] as const;

/**
 * Reverse-lookup from stable example id → display label. Used to
 * surface which example (if any) is currently active in chrome that
 * only has the id in hand.
 */
export const EXAMPLE_LABELS: Readonly<Record<string, string>> = Object.fromEntries(EXAMPLES.map((e) => [e.value, e.label]));

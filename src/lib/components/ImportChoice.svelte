<script lang="ts">
	import { Bot, Users, Paperclip, ChevronRight } from '@lucide/svelte';
	import type { ImportKind } from '$lib/ui/import-kind';

	let { onchoose, compact = false }: { onchoose: (kind: ImportKind) => void; compact?: boolean } = $props();

	const CHOICES = [
		{ kind: 'ai', icon: Bot, title: 'An AI conversation', detail: 'ChatGPT, Claude, Gemini, or a coding agent such as Claude Code' },
		{ kind: 'talk', icon: Users, title: 'People talking', detail: 'A classroom, interview or meeting, with or without video' },
		{ kind: 'attach', icon: Paperclip, title: 'Add to a transcript', detail: 'Video to play in sync, or qualitative codes' }
	] as const;
</script>

<div class="import-choice" class:is-compact={compact}>
	{#each CHOICES as { kind, icon: Icon, title, detail } (kind)}
		<button type="button" class="import-choice__card" onclick={() => onchoose(kind)}>
			<Icon size={20} aria-hidden="true" />
			<span class="import-choice__text">
				<span class="import-choice__title">{title}</span>
				{#if !compact}<span class="import-choice__detail">{detail}</span>{/if}
			</span>
			<ChevronRight size={16} aria-hidden="true" />
		</button>
	{/each}
</div>

<style>
	.import-choice {
		display: grid;
		gap: var(--te-sp-2);
	}

	.import-choice__card {
		display: flex;
		align-items: center;
		gap: var(--te-sp-3);
		padding: var(--te-sp-3) var(--te-sp-4);
		border: 1px solid var(--te-border);
		border-radius: var(--te-radius-lg);
		background: var(--te-bg);
		color: var(--te-fg);
		text-align: left;
		cursor: pointer;
	}

	.is-compact .import-choice__card {
		padding: var(--te-sp-2) var(--te-sp-3);
		font-size: var(--te-font-body);
	}

	.import-choice__card:hover {
		border-color: var(--te-accent);
		background: var(--te-accent-tint);
	}

	.import-choice__card:focus-visible {
		outline: 2px solid var(--te-focus-ring);
		outline-offset: 2px;
	}

	.import-choice__text {
		display: grid;
		flex: 1;
		gap: 2px;
	}

	.import-choice__title {
		font-weight: 600;
	}

	.import-choice__detail {
		font-size: var(--te-font-body);
		color: var(--te-fg-muted);
	}
</style>

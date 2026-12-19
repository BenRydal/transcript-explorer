<script lang="ts">
	import { Bot, Users, Paperclip, ChevronRight } from '@lucide/svelte';
	import type { ImportKind } from '$lib/ui/import-kind';

	let { onchoose, compact = false }: { onchoose: (kind: ImportKind) => void; compact?: boolean } = $props();

	const CHOICES = [
		{ kind: 'talk', icon: Users, title: 'Human conversation', detail: 'A transcript of people talking' },
		{ kind: 'ai', icon: Bot, title: 'AI conversation', detail: 'ChatGPT, Claude, Gemini or coding agents like Claude Code' },
		{ kind: 'attach', icon: Paperclip, title: 'Video or codes', detail: 'Sync or auto-transcribe a video, or add qualitative codes' }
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

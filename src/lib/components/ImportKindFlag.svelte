<script lang="ts">
	import { detectSourceKind } from '$lib/core/source-kind';
	import type { ImportKind } from '$lib/ui/import-kind';

	let { rows, chosen }: { rows: Record<string, unknown>[]; chosen: ImportKind | null } = $props();
	const isAi = $derived(detectSourceKind(rows) === 'ai');
</script>

<p class="text-sm my-3">Opens as <strong>{isAi ? 'an AI conversation' : 'a human conversation'}</strong>.</p>
{#if chosen === 'ai' && !isAi}
	<div class="alert alert-warning mb-3 py-2 text-sm" role="alert">
		Tools and agents are not marked in this text, so they will look like ordinary speakers. Use the prompt to get a version that marks them.
	</div>
{/if}

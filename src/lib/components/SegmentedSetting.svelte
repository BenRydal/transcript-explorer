<script lang="ts">
	import AppSettingsStore from '../../stores/appSettingsStore';

	interface Props {
		label: string;
		setting: 'timingLens' | 'aiTurnGrouping';
		options: { value: string; label: string; hint: string }[];
		disabled: boolean;
	}

	let { label, setting, options, disabled }: Props = $props();
	const value = $derived($AppSettingsStore[setting]);

	function choose(next: string) {
		AppSettingsStore.update((settings) => ({ ...settings, [setting]: next }));
	}
</script>

<div>
	<div class="seg-label">{label}</div>
	<div class="seg-group" role="radiogroup" aria-label={label}>
		{#each options as option (option.value)}
			<button
				class="seg-opt"
				class:is-on={value === option.value}
				role="radio"
				aria-checked={value === option.value}
				title={option.hint}
				{disabled}
				onclick={() => choose(option.value)}
			>
				{option.label}
			</button>
		{/each}
	</div>
	<div class="seg-hint">{options.find((option) => option.value === value)?.hint}</div>
</div>

<style>
	.seg-label {
		font-size: var(--te-font-label);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--te-fg-muted);
		margin-bottom: 6px;
	}

	.seg-group {
		display: flex;
		border: 1px solid var(--te-border);
		border-radius: var(--te-radius);
		overflow: hidden;
	}

	.seg-opt {
		flex: 1;
		font-size: var(--te-font-small);
		font-family: inherit;
		padding: 5px 0;
		background: transparent;
		color: var(--te-fg-muted);
		border: none;
		cursor: pointer;
	}

	.seg-opt:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	.seg-opt + .seg-opt {
		border-left: 1px solid var(--te-border);
	}

	.seg-opt:hover {
		background: var(--te-bg-muted);
		color: var(--te-fg);
	}

	.seg-opt:focus-visible {
		outline: 2px solid var(--te-focus-ring);
		outline-offset: -2px;
	}

	.seg-opt.is-on {
		background: var(--te-accent);
		color: var(--te-accent-fg);
		font-weight: 600;
	}

	.seg-hint {
		font-size: var(--te-font-label);
		line-height: 1.45;
		color: var(--te-fg-subtle);
		margin-top: 6px;
	}
</style>

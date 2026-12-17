<script lang="ts">
	interface Props {
		text: string;
		label: string;
		class?: string;
	}

	let { text, label, class: className = 'btn btn-sm btn-primary' }: Props = $props();
	let copied = $state(false);

	async function copy() {
		await navigator.clipboard.writeText(text);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

<button type="button" class={className} onclick={copy}>{copied ? 'Copied' : label}</button>

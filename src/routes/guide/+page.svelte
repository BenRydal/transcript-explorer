<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { Check, Copy, SquareTerminal } from '@lucide/svelte';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';
	import { GUIDE_APPS } from '$lib/ui/export-guide';
	import { initThemeSystem } from '$lib/ui/theme';

	let appId = $state(GUIDE_APPS[0].id);
	let methodId = $state('one');
	let copied = $state(false);

	const app = $derived(GUIDE_APPS.find((candidate) => candidate.id === appId) ?? GUIDE_APPS[0]);
	const method = $derived(app.methods.find((candidate) => candidate.id === methodId) ?? app.methods[0]);

	function readHash() {
		const [nextApp, nextMethod] = location.hash.slice(1).split('/');
		if (!GUIDE_APPS.some((candidate) => candidate.id === nextApp)) return;
		appId = nextApp;
		methodId = nextMethod ?? 'one';
		copied = false;
	}

	async function copyText(text: string) {
		await navigator.clipboard.writeText(text);
		copied = true;
	}

	onMount(() => {
		readHash();
		return initThemeSystem();
	});
</script>

<svelte:window onhashchange={readHash} />

<svelte:head>
	<title>Export an AI conversation | Transcript Explorer</title>
	<meta name="description" content="How to get a ChatGPT, Claude, Gemini or coding agent conversation into Transcript Explorer." />
</svelte:head>

<header>
	<a class="te-wordmark" href="/">Transcript Explorer</a>
	<ThemeToggle variant="compact" />
</header>

<div class="layout">
	<nav aria-label="Export from">
		<p>Export from</p>
		{#each GUIDE_APPS as option (option.id)}
			<a href="#{option.id}" aria-current={option.id === app.id ? 'page' : undefined}>
				{#if option.logo}
					<svg viewBox="0 0 24 24" width="18" height="18" fill={option.logo.color} aria-hidden="true"><path d={option.logo.path} /></svg>
				{:else}
					<SquareTerminal size={18} aria-hidden="true" />
				{/if}
				{option.name}
			</a>
		{/each}
	</nav>

	<main>
		{#key `${app.id}/${method.id}`}
			<article in:fade={{ duration: 160 }}>
				<h1>{app.name}</h1>

				{#if app.methods.length > 1}
					<div class="methods">
						{#each app.methods as option (option.id)}
							<a href="#{app.id}/{option.id}" aria-current={option.id === method.id ? 'true' : undefined}>{option.label}</a>
						{/each}
					</div>
				{/if}
				{#if method.summary}<p class="summary">{method.summary}</p>{/if}

				<ol>
					{#each method.steps as step}
						<li>
							<h2>{step.title}</h2>
							{#if step.clicks}<p class="clicks">{step.clicks.join(' › ')}</p>{/if}
							{#if step.note}<p>{step.note}</p>{/if}
							{#if step.copy}
								{@const { label, text } = step.copy}
								<button type="button" onclick={() => copyText(text)}>
									{#if copied}<Check size={16} aria-hidden="true" /> Copied{:else}<Copy size={16} aria-hidden="true" /> {label}{/if}
								</button>
							{/if}
							{#if step.link}
								<p>
									<a href={step.link.href} target={step.link.href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer"
										>{step.link.label}</a
									>
								</p>
							{/if}
							{#if step.image}
								{@const { src, alt, width, height, ring } = step.image}
								<div class="shot">
									<div class="frame" class:is-wide={width > height * 2} style:max-width="{width / 2}px">
										<img {src} {alt} {width} {height} /><span
											class="spot"
											style:left="{ring[0]}%"
											style:top="{ring[1]}%"
											style:width="{ring[2]}%"
											style:height="{ring[3]}%"
										></span>
									</div>
								</div>
							{/if}
						</li>
					{/each}
				</ol>

				<footer>
					<h2>Good to know</h2>
					{#if method.id !== 'all'}
						{#each app.tips as tip}<p>{tip}</p>{/each}
						{#if app.id !== 'claude-code'}
							<p>The AI retypes the chat, so compare it with the original before you use it in research.</p>
						{/if}
					{:else}
						<p>Work and school accounts may not allow this.</p>
					{/if}
					<p>Transcripts stay in your browser. Take out names before you share one.</p>
					{#if method.help}<p><a href={method.help} target="_blank" rel="noopener noreferrer">Official {app.name} instructions</a></p>{/if}
				</footer>
			</article>
		{/key}
	</main>
</div>

<style>
	header,
	.layout {
		max-width: 960px;
		margin: 0 auto;
		padding-inline: var(--te-sp-5);
		font-family: var(--te-font-stack);
		color: var(--te-fg);
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-block: var(--te-sp-4);
		border-bottom: 1px solid var(--te-border-muted);
	}

	header a {
		font-family: 'Space Grotesk', var(--te-font-stack);
		font-weight: 700;
		font-size: 18px;
		color: inherit;
	}

	.layout {
		display: grid;
		grid-template-columns: 200px minmax(0, 1fr);
		gap: 64px;
		padding-block: 40px 96px;
		font-size: 16px;
		line-height: 1.55;
	}

	nav {
		position: sticky;
		top: 40px;
		align-self: start;
	}

	nav p {
		margin-bottom: var(--te-sp-2);
		font-size: 13px;
		color: var(--te-fg-muted);
	}

	nav a {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: var(--te-sp-2) 0;
		font-size: 15px;
		color: var(--te-fg-muted);
		white-space: nowrap;
	}

	nav a:hover,
	nav a[aria-current] {
		color: var(--te-fg);
	}

	nav a[aria-current] {
		font-weight: 600;
	}

	h1 {
		font-family: 'Plus Jakarta Sans', var(--te-font-stack);
		font-size: 36px;
		font-weight: 700;
		line-height: 1.15;
		letter-spacing: -0.02em;
	}

	h2 {
		font-size: 18px;
		font-weight: 600;
		line-height: 1.4;
	}

	.methods {
		display: flex;
		gap: var(--te-sp-5);
		margin-top: var(--te-sp-4);
		border-bottom: 1px solid var(--te-border-muted);
	}

	.methods a {
		margin-bottom: -1px;
		padding-block: var(--te-sp-2);
		font-size: 15px;
		color: var(--te-fg-muted);
		border-bottom: 2px solid transparent;
	}

	.methods a:hover,
	.methods a[aria-current] {
		color: var(--te-fg);
	}

	.methods a[aria-current] {
		border-color: var(--te-fg);
	}

	.summary {
		margin-top: var(--te-sp-4);
	}

	ol {
		margin-top: 32px;
		counter-reset: step;
	}

	li {
		position: relative;
		padding: 0 0 40px 40px;
		counter-increment: step;
	}

	li::before {
		position: absolute;
		top: 0;
		left: 0;
		font-size: 18px;
		font-weight: 600;
		line-height: 1.4;
		color: var(--te-fg-muted);
		content: counter(step);
	}

	li p {
		margin-top: 4px;
		color: var(--te-fg-muted);
	}

	li .clicks {
		font-weight: 500;
		color: var(--te-fg);
	}

	li a,
	footer a {
		color: var(--te-fg);
		text-decoration: underline;
		text-decoration-color: var(--te-border);
		text-underline-offset: 4px;
	}

	li a:hover,
	footer a:hover {
		text-decoration-color: currentColor;
	}

	button {
		display: inline-flex;
		align-items: center;
		gap: var(--te-sp-2);
		margin-top: var(--te-sp-3);
		padding: 10px var(--te-sp-4);
		font-size: 15px;
		font-weight: 500;
		color: var(--te-bg);
		background: var(--te-fg);
		border-radius: var(--te-radius);
		cursor: pointer;
	}

	button:hover {
		opacity: 0.85;
	}

	.shot {
		margin-top: var(--te-sp-4);
		overflow: hidden;
		border-radius: var(--te-radius);
	}

	.frame {
		position: relative;
	}

	.frame img {
		display: block;
		width: 100%;
		height: auto;
		border: 1px solid var(--te-border-muted);
		border-radius: var(--te-radius);
	}

	.spot {
		position: absolute;
		border: 3px solid #f5b301;
		border-radius: 8px;
	}

	footer {
		display: grid;
		gap: var(--te-sp-2);
		padding-top: var(--te-sp-5);
		font-size: 15px;
		color: var(--te-fg-muted);
		border-top: 1px solid var(--te-border-muted);
	}

	footer h2 {
		font-size: 15px;
		color: var(--te-fg);
	}

	a:focus-visible,
	button:focus-visible {
		outline: 2px solid var(--te-focus-ring);
		outline-offset: 3px;
		border-radius: 2px;
	}

	@media (max-width: 720px) {
		.layout {
			display: block;
			padding-block: var(--te-sp-4) 64px;
		}

		nav {
			position: static;
			display: flex;
			gap: var(--te-sp-5);
			margin: 0 calc(-1 * var(--te-sp-5)) 32px;
			padding-inline: var(--te-sp-5);
			overflow-x: auto;
		}

		nav p {
			display: none;
		}

		li {
			padding-left: 28px;
		}

		.frame.is-wide {
			width: 620px;
		}
	}
</style>

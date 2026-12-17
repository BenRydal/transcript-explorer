<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import { ArrowLeft, ArrowUpRight, Check, ChevronDown, ChevronRight, Copy } from '@lucide/svelte';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';
	import { GUIDE_APPS } from '$lib/ui/export-guide';
	import { initThemeSystem } from '$lib/ui/theme';

	let appId = $state(GUIDE_APPS[0].id);
	let methodId = $state(GUIDE_APPS[0].methods[0].id);
	let done = $state<number[]>([]);
	let copied = $state(false);

	const app = $derived(GUIDE_APPS.find((candidate) => candidate.id === appId) ?? GUIDE_APPS[0]);
	const method = $derived(app.methods.find((candidate) => candidate.id === methodId) ?? app.methods[0]);
	const current = $derived(method.steps.findIndex((_, i) => !done.includes(i)));

	function readHash() {
		const [app, method] = location.hash.slice(1).split('/');
		const match = GUIDE_APPS.find((candidate) => candidate.id === app);
		if (match) show(match.id, method ?? match.methods[0].id);
	}

	function show(nextApp: string, nextMethod: string) {
		appId = nextApp;
		methodId = nextMethod;
		done = [];
		copied = false;
	}

	function choose(nextApp: string, nextMethod: string) {
		show(nextApp, nextMethod);
		history.replaceState(history.state, '', `#${nextApp}/${nextMethod}`);
	}

	function toggle(step: number) {
		done = done.includes(step) ? done.filter((i) => i !== step) : [...done, step];
	}

	async function copyText(text: string, step: number) {
		await navigator.clipboard.writeText(text);
		copied = true;
		if (!done.includes(step)) toggle(step);
	}

	onMount(() => {
		readHash();
		return initThemeSystem();
	});
</script>

<svelte:window onhashchange={readHash} />

<svelte:head>
	<title>Export an AI conversation | Transcript Explorer</title>
	<meta name="description" content="Short steps for getting a ChatGPT, Claude, Gemini or coding agent conversation into Transcript Explorer." />
</svelte:head>

<header>
	<a class="te-btn te-btn--ghost" href="/"><ArrowLeft size={16} aria-hidden="true" /> Transcript Explorer</a>
	<ThemeToggle variant="compact" />
</header>

<main>
	<h1>Where is your conversation?</h1>

	<nav class="apps" aria-label="Choose an app">
		{#each GUIDE_APPS as option (option.id)}
			<button type="button" class="app" aria-pressed={option.id === app.id} onclick={() => choose(option.id, option.methods[0].id)}>
				<option.icon size={22} strokeWidth={1.75} aria-hidden="true" />
				{option.name}
			</button>
		{/each}
	</nav>

	{#key `${app.id}/${method.id}`}
		<section in:fly={{ y: 12, duration: 220 }} aria-label="{app.name}: {method.label}">
			{#if app.methods.length > 1}
				<div class="methods" role="group" aria-label="What to export">
					{#each app.methods as option (option.id)}
						<button type="button" class="method" aria-pressed={option.id === method.id} onclick={() => choose(app.id, option.id)}>
							{option.label}
						</button>
					{/each}
				</div>
			{:else}
				<h2>{method.label}</h2>
			{/if}
			<p class="summary">{method.summary}</p>

			<div class="counter">
				<div
					class="track"
					role="progressbar"
					aria-label="Steps done"
					aria-valuemin={0}
					aria-valuemax={method.steps.length}
					aria-valuenow={done.length}
				>
					<div class="fill" style:transform="scaleX({done.length / method.steps.length})"></div>
				</div>
				<span aria-live="polite">{done.length === method.steps.length ? 'All done' : `${done.length} of ${method.steps.length}`}</span>
			</div>

			<ol>
				{#each method.steps as step, i}
					{@const isDone = done.includes(i)}
					<li class:is-done={isDone} class:is-current={i === current}>
						<button type="button" class="marker" aria-pressed={isDone} aria-label="Step {i + 1} done: {step.title}" onclick={() => toggle(i)}>
							{#if isDone}<Check size={16} strokeWidth={3} aria-hidden="true" />{:else}{i + 1}{/if}
						</button>
						<div class="body">
							<h3>{step.title}</h3>
							{#if step.showCopyIcon}
								<p>Click <span class="chip"><Copy size={14} aria-label="the copy icon" /></span> under the reply, not inside the box.</p>
							{/if}
							{#if step.clicks}
								<p class="clicks">
									{#each step.clicks as click, n}
										{#if n > 0}<ChevronRight size={14} aria-label="then" />{/if}
										<span class="chip">{click}</span>
									{/each}
								</p>
							{/if}
							{#if step.note}<p>{step.note}</p>{/if}
							{#if step.copy}
								{@const { label, text } = step.copy}
								<button type="button" class="te-btn te-btn--primary" onclick={() => copyText(text, i)}>
									{#if copied}<Check size={16} aria-hidden="true" /> Copied{:else}<Copy size={16} aria-hidden="true" /> {label}{/if}
								</button>
							{/if}
							{#if step.link}
								<a class="open" href={step.link.href} target={step.link.href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer">
									{step.link.label}
									<ArrowUpRight size={14} aria-hidden="true" />
								</a>
							{/if}
						</div>
					</li>
				{/each}
			</ol>

			{#if method.help}
				<p class="help">Buttons look different? <a href={method.help} target="_blank" rel="noopener noreferrer">See the official steps</a></p>
			{/if}
		</section>
	{/key}

	<div class="more">
		<details>
			<summary>Check your transcript <ChevronDown size={16} aria-hidden="true" /></summary>
			<ul>
				<li>The AI rewrites the chat, so compare it with the original.</li>
				<li>Are the first and last messages there? Are long answers complete?</li>
				<li><code>[not available]</code> means the AI could no longer see that part.</li>
			</ul>
		</details>
		<details>
			<summary>Something went wrong <ChevronDown size={16} aria-hidden="true" /></summary>
			<ul>
				<li><strong>Web searches are missing:</strong> send “Add the tool_call and tool_result rows you left out, and send the whole CSV again.”</li>
				<li><strong>The AI says no:</strong> use Full history, or the session file for Claude Code.</li>
				<li><strong>No export button:</strong> a work or school account may have it turned off.</li>
			</ul>
		</details>
		<details>
			<summary>Privacy <ChevronDown size={16} aria-hidden="true" /></summary>
			<ul>
				<li>Transcripts stay in your browser. Nothing is uploaded.</li>
				<li>Remove names before you share one. AI replies can mention where you are.</li>
			</ul>
		</details>
	</div>
</main>

<style>
	header,
	main {
		max-width: 680px;
		margin: 0 auto;
		padding-inline: var(--te-sp-4);
		font-family: var(--te-font-stack);
		color: var(--te-fg);
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-block: var(--te-sp-3);
	}

	header .te-btn--ghost {
		margin-left: calc(-1 * var(--te-sp-3));
	}

	main {
		padding-block: var(--te-sp-5) 96px;
		font-size: 15px;
		line-height: 1.5;
	}

	h1 {
		margin-bottom: var(--te-sp-5);
		font-size: 28px;
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: -0.01em;
	}

	h2 {
		font-size: 18px;
		font-weight: 600;
	}

	h3 {
		font-size: 15px;
		font-weight: 600;
		line-height: 28px;
	}

	.apps {
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		gap: var(--te-sp-2);
		margin-bottom: 40px;
	}

	.app {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--te-sp-2);
		padding: var(--te-sp-4) var(--te-sp-2);
		font-size: 13px;
		font-weight: 500;
		color: var(--te-fg-muted);
		background: var(--te-bg);
		border: 1px solid var(--te-border-muted);
		border-radius: 12px;
		cursor: pointer;
		transition:
			transform 160ms ease,
			color 160ms ease,
			background-color 160ms ease,
			border-color 160ms ease;
	}

	.app:hover {
		color: var(--te-fg);
		border-color: var(--te-border);
		transform: translateY(-2px);
	}

	.app[aria-pressed='true'] {
		color: var(--te-accent);
		background: var(--te-accent-tint);
		border-color: var(--te-accent);
	}

	.methods {
		display: inline-flex;
		gap: 4px;
		padding: 4px;
		background: var(--te-bg-muted);
		border-radius: 10px;
	}

	.method {
		padding: 6px var(--te-sp-3);
		font-size: 13px;
		font-weight: 500;
		color: var(--te-fg-muted);
		border-radius: 7px;
		cursor: pointer;
		transition: color 160ms ease;
	}

	.method:hover {
		color: var(--te-fg);
	}

	.method[aria-pressed='true'] {
		color: var(--te-fg);
		background: var(--te-bg);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.14);
	}

	.summary,
	.body p,
	.help {
		color: var(--te-fg-muted);
	}

	.summary {
		margin-top: var(--te-sp-3);
	}

	.counter {
		display: flex;
		align-items: center;
		gap: var(--te-sp-3);
		margin: var(--te-sp-4) 0 var(--te-sp-5);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
		color: var(--te-fg-muted);
	}

	.track {
		flex: 1;
		height: 6px;
		overflow: hidden;
		background: var(--te-border-muted);
		border-radius: var(--te-radius-pill);
	}

	.fill {
		height: 100%;
		background: var(--te-accent);
		border-radius: inherit;
		transform-origin: left;
		transition: transform 320ms cubic-bezier(0.2, 0.8, 0.2, 1);
	}

	ol > li {
		position: relative;
		display: flex;
		gap: var(--te-sp-4);
		padding-bottom: var(--te-sp-5);
	}

	ol > li:not(:last-child)::before {
		content: '';
		position: absolute;
		top: 32px;
		bottom: 4px;
		left: 13px;
		width: 2px;
		background: var(--te-border-muted);
		transition: background-color 240ms ease;
	}

	ol > li.is-done:not(:last-child)::before {
		background: var(--te-accent);
	}

	.marker {
		display: grid;
		flex: none;
		width: 28px;
		height: 28px;
		font-size: 13px;
		font-weight: 600;
		color: var(--te-fg-muted);
		background: var(--te-bg);
		border: 2px solid var(--te-border);
		border-radius: 50%;
		cursor: pointer;
		place-items: center;
		transition:
			color 160ms ease,
			background-color 160ms ease,
			border-color 160ms ease;
	}

	.marker:hover,
	.is-current .marker {
		color: var(--te-accent);
		border-color: var(--te-accent);
	}

	.is-done .marker {
		color: var(--te-accent-fg);
		background: var(--te-accent);
		border-color: var(--te-accent);
	}

	.body {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--te-sp-2);
		min-width: 0;
		transition: opacity 240ms ease;
	}

	.is-done .body {
		opacity: 0.6;
	}

	.clicks {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		min-height: 24px;
		padding: 2px var(--te-sp-2);
		font-size: 13px;
		font-weight: 500;
		vertical-align: middle;
		color: var(--te-fg);
		background: var(--te-bg-muted);
		border: 1px solid var(--te-border-muted);
		border-radius: var(--te-radius);
	}

	.open,
	.help a {
		color: var(--te-accent);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.open {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.help {
		font-size: 13px;
	}

	.more {
		margin-top: 40px;
		border-top: 1px solid var(--te-border-muted);
	}

	details {
		border-bottom: 1px solid var(--te-border-muted);
	}

	summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-block: var(--te-sp-4);
		font-weight: 600;
		list-style: none;
		cursor: pointer;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary :global(svg) {
		color: var(--te-fg-muted);
		transition: transform 200ms ease;
	}

	details[open] summary :global(svg) {
		transform: rotate(180deg);
	}

	details ul {
		display: grid;
		gap: var(--te-sp-2);
		padding: 0 0 var(--te-sp-4) var(--te-sp-4);
		color: var(--te-fg-muted);
		list-style: disc;
	}

	.app:focus-visible,
	.method:focus-visible,
	.marker:focus-visible,
	summary:focus-visible,
	main a:focus-visible {
		outline: 2px solid var(--te-focus-ring);
		outline-offset: 2px;
	}

	@media (max-width: 560px) {
		.apps {
			grid-template-columns: repeat(6, 1fr);
		}

		.app {
			grid-column: span 2;
		}

		.app:nth-child(n + 4) {
			grid-column: span 3;
		}
	}
</style>

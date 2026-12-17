<script lang="ts">
	import { onMount } from 'svelte';
	import { Copy } from '@lucide/svelte';
	import CopyButton from '$lib/components/CopyButton.svelte';
	import { AGENT_TRANSCRIPT_PROMPT, AI_TRANSCRIPT_PROMPT } from '$lib/core/ai-prompt';
	import { initThemeSystem } from '$lib/ui/theme';

	onMount(initThemeSystem);

	const downloads = [
		{
			name: 'ChatGPT',
			site: 'https://chatgpt.com',
			steps: [
				'Click your name or picture, then Settings.',
				'Click Data controls.',
				'Next to Export data, click Export, then confirm.',
				'Open the email or text from ChatGPT and click Download data export. It can take up to 7 days to arrive, and the link works for 24 hours.',
				'Unzip the file and open index.html to read your chats.'
			],
			help: 'https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data'
		},
		{
			name: 'Claude',
			site: 'https://claude.ai',
			steps: [
				'Open Settings. Use a computer, because the phone app cannot do this.',
				'Click Privacy, then Export data.',
				'Open the email from Claude and download the file. The link works for 24 hours.'
			],
			help: 'https://support.claude.com/en/articles/9450526-export-your-claude-data'
		},
		{
			name: 'Gemini',
			site: 'https://takeout.google.com',
			steps: [
				'Click Deselect all.',
				'Scroll down and tick My Activity.',
				'Click All activity data included, then Deselect all. Tick only Gemini Apps and click OK.',
				'Click Next step, then Create export.',
				'Open the email from Google and download the file.'
			],
			help: 'https://support.google.com/gemini/answer/16920332'
		}
	];
</script>

<svelte:head>
	<title>Export an AI conversation | Transcript Explorer</title>
	<meta
		name="description"
		content="How to turn a ChatGPT, Claude, Gemini or coding agent conversation into a transcript you can open in Transcript Explorer."
	/>
</svelte:head>

<main class="guide">
	<a href="/">← Back to Transcript Explorer</a>

	<h1>Export an AI conversation</h1>

	<nav aria-label="On this page">
		<a href="#one">One conversation</a>
		<a href="#all">Full history</a>
		<a href="#claude-code">Claude Code</a>
		<a href="#agents">Other coding agents</a>
		<a href="#check">Check it</a>
		<a href="#privacy">Privacy</a>
	</nav>

	<section id="one">
		<h2>One conversation</h2>
		<p>For ChatGPT, Claude, Gemini and other chat apps.</p>
		<ol>
			<li>
				<CopyButton text={AI_TRANSCRIPT_PROMPT} label="Copy prompt" />
				<details>
					<summary>Read the prompt</summary>
					<pre>{AI_TRANSCRIPT_PROMPT}</pre>
				</details>
			</li>
			<li>Open the conversation you want in your chat app.</li>
			<li>Paste the prompt as your next message and send it.</li>
			<li>
				When the AI finishes, click the copy icon <Copy size={16} class="guide__icon" aria-hidden="true" /> <strong>under the reply</strong>, not the
				one inside the box.
			</li>
			<li>In <a href="/">Transcript Explorer</a>, click Data, then Paste text. Paste and click Import.</li>
		</ol>
		<p>If the AI stops early, send “continue”, then paste that reply below the first one.</p>
	</section>

	<section id="all">
		<h2>Your full history</h2>
		<p>This downloads every chat in your account. Use it as an exact record. Transcript Explorer cannot open these files yet.</p>
		{#each downloads as { name, site, steps, help }}
			<h3>{name}</h3>
			<ol>
				<li>Go to <a href={site} target="_blank" rel="noopener noreferrer">{site.replace('https://', '')}</a> and sign in.</li>
				{#each steps as step}
					<li>{step}</li>
				{/each}
			</ol>
			<p><a href={help} target="_blank" rel="noopener noreferrer">{name} help page</a></p>
		{/each}
		<p>Using a work or school account? Your organization may have turned this off.</p>
	</section>

	<section id="claude-code">
		<h2>Claude Code</h2>
		<p>Claude Code saves every session on your computer. Transcript Explorer opens those files directly, with real times.</p>
		<ol>
			<li>
				Open the folder <code>~/.claude/projects</code>. On a Mac, open Finder, click Go, then Go to Folder, and paste that path.
			</li>
			<li>Open your project’s folder and find the newest file ending in <code>.jsonl</code>.</li>
			<li>In Transcript Explorer, click Data, then Upload file, and drop it in. If a folder has the same name, drop that in too.</li>
		</ol>
		<p>
			Files are deleted after 30 days unless you change that setting.
			<a href="https://code.claude.com/docs/en/sessions" target="_blank" rel="noopener noreferrer">Claude Code help page</a>
		</p>
	</section>

	<section id="agents">
		<h2>Codex, Cursor, Copilot and other coding agents</h2>
		<ol>
			<li><CopyButton text={AGENT_TRANSCRIPT_PROMPT} label="Copy prompt for coding agents" /></li>
			<li>Send it as your last message. The agent saves a file called <code>transcript.csv</code>.</li>
			<li>In Transcript Explorer, click Data, then Upload file, and choose that file.</li>
		</ol>
	</section>

	<section id="check">
		<h2>Check it before you use it</h2>
		<p>The AI rewrites the conversation, so it can miss things. Compare it with the original.</p>
		<ul>
			<li>Is every message there? Check the first and last.</li>
			<li>Are long answers complete?</li>
			<li>
				Are web searches and other tools listed? If not, send: “Add the tool_call and tool_result rows you left out, and send the whole CSV again.”
			</li>
			<li><code>[not available]</code> means the AI could no longer see that part.</li>
		</ul>
		<p>If the AI says no, use your full history, or the saved file for Claude Code.</p>
	</section>

	<section id="privacy">
		<h2>Privacy</h2>
		<ul>
			<li>Transcripts stay in your browser. Transcript Explorer does not upload them.</li>
			<li>Remove names and personal details before you share one. AI replies can mention where you are.</li>
		</ul>
	</section>
</main>

<style>
	.guide {
		max-width: 68ch;
		margin: 0 auto;
		padding: 48px 24px 96px;
		font-family: var(--te-font-stack);
		font-size: 16px;
		line-height: 1.6;
		color: var(--te-fg);
	}

	h1 {
		margin: 24px 0 12px;
		font-size: 28px;
		font-weight: 700;
		line-height: 1.2;
	}

	h2 {
		margin: 48px 0 12px;
		font-size: 21px;
		font-weight: 700;
		line-height: 1.3;
	}

	h3 {
		margin: 24px 0 12px;
		font-size: 16px;
		font-weight: 700;
	}

	p {
		margin: 12px 0;
	}

	ol,
	ul {
		margin: 12px 0;
		padding-left: 24px;
		list-style: disc;
	}

	ol {
		list-style: decimal;
	}

	li {
		margin: 12px 0;
		padding-left: 4px;
	}

	a {
		color: var(--te-accent);
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	a:focus-visible,
	summary:focus-visible {
		outline: 2px solid var(--te-focus-ring);
		outline-offset: 2px;
	}

	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 24px;
		margin: 24px 0;
		padding: 12px 0;
		border-block: 1px solid var(--te-border-muted);
	}

	section {
		scroll-margin-top: 24px;
	}

	code {
		padding: 2px 4px;
		font-size: 0.9em;
		background: var(--te-bg-muted);
		border-radius: var(--te-radius-sm);
	}

	details {
		margin-top: 12px;
	}

	summary {
		cursor: pointer;
		color: var(--te-fg-muted);
	}

	pre {
		max-height: 320px;
		margin: 12px 0;
		padding: 12px;
		overflow-y: auto;
		font-size: 12px;
		white-space: pre-wrap;
		background: var(--te-bg-muted);
		border-radius: var(--te-radius);
	}

	.guide :global(.guide__icon) {
		display: inline;
		vertical-align: -2px;
	}
</style>

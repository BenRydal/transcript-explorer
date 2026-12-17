<script lang="ts">
	import { onMount } from 'svelte';
	import CopyButton from '$lib/components/CopyButton.svelte';
	import { AGENT_TRANSCRIPT_PROMPT, AI_TRANSCRIPT_PROMPT } from '$lib/core/ai-prompt';
	import { initThemeSystem } from '$lib/ui/theme';

	onMount(initThemeSystem);

	const archives = [
		{
			name: 'ChatGPT',
			steps: 'Settings → Data controls → Export data. A download link arrives by email or text, which can take up to 7 days.',
			href: 'https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data'
		},
		{
			name: 'Claude',
			steps: 'Settings → Privacy → Export data, on the web or desktop app. A download link arrives by email.',
			href: 'https://support.claude.com/en/articles/9450526-export-your-claude-data'
		},
		{
			name: 'Gemini',
			steps: 'Google Takeout → Deselect all → My Activity → All activity data included → Gemini Apps.',
			href: 'https://support.google.com/gemini/answer/16920332'
		}
	];

	const agents = [
		{
			name: 'VS Code with Copilot',
			steps: 'Run “Chat: Export Chat…” from the Command Palette to save the session as JSON.',
			href: 'https://code.visualstudio.com/docs/agents/run/sessions/session-history'
		},
		{
			name: 'Gemini CLI',
			steps: 'Type /chat share chat.md to save the conversation as Markdown, or chat.json for JSON.',
			href: 'https://geminicli.com/docs/reference/commands'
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

{#snippet links(items: { name: string; steps: string; href: string }[])}
	<ul>
		{#each items as item}
			<li>
				<strong>{item.name}:</strong>
				{item.steps}
				<a href={item.href} target="_blank" rel="noopener noreferrer">Official steps</a>
			</li>
		{/each}
	</ul>
{/snippet}

<main class="guide">
	<a class="guide__back" href="/">← Back to Transcript Explorer</a>

	<h1>Export an AI conversation</h1>
	<p>Ask the AI to write out its own conversation, then load the result. The same prompt is meant for any chat app or coding agent.</p>

	<nav aria-label="On this page">
		<a href="#chat">Chat apps</a>
		<a href="#claude-code">Claude Code</a>
		<a href="#agents">Other coding agents</a>
		<a href="#check">Check the transcript</a>
		<a href="#privacy">Privacy</a>
	</nav>

	<section id="chat">
		<h2>ChatGPT, Claude, Gemini and other chat apps</h2>
		<ol>
			<li>
				Copy this prompt.
				<div class="guide__copy">
					<CopyButton text={AI_TRANSCRIPT_PROMPT} label="Copy prompt" />
				</div>
				<details>
					<summary>Read the prompt</summary>
					<pre>{AI_TRANSCRIPT_PROMPT}</pre>
				</details>
			</li>
			<li>Paste it as the last message in the conversation you want, and send it.</li>
			<li>If the AI stops partway, send the word “continue” until it finishes.</li>
			<li>
				Copy the <strong>whole reply</strong> with the copy button under it. The button on the code block can miss the end when the conversation contains
				code.
			</li>
			<li>
				In <a href="/">Transcript Explorer</a>, choose Data → Paste text, paste the reply and import it. Paste a continued reply right after the first
				one.
			</li>
		</ol>
	</section>

	<section id="claude-code">
		<h2>Claude Code</h2>
		<p>Claude Code keeps a log of every session, and Transcript Explorer reads it directly. This is the most exact option and includes real times.</p>
		<ol>
			<li>
				Open <code>~/.claude/projects</code>. On a Mac, choose Go → Go to Folder in Finder and paste that path. Each project has its own folder.
			</li>
			<li>Find the session’s <code>.jsonl</code> file. Sorting by date puts the latest first.</li>
			<li>
				In Transcript Explorer, choose Data → Upload file and drop the file in. If there is a folder with the same name beside it, drop that in too.
				It holds the work of any sub-agents.
			</li>
		</ol>
		<p>
			Claude Code deletes logs after 30 days unless you change the setting.
			<a href="https://code.claude.com/docs/en/sessions" target="_blank" rel="noopener noreferrer">How Claude Code stores sessions</a>
		</p>
	</section>

	<section id="agents">
		<h2>Codex, Cursor, Copilot, Gemini CLI and other coding agents</h2>
		<ol>
			<li>
				Copy this version of the prompt. It asks the agent to save a file.
				<div class="guide__copy">
					<CopyButton text={AGENT_TRANSCRIPT_PROMPT} label="Copy prompt for coding agents" />
				</div>
			</li>
			<li>Send it at the end of the session.</li>
			<li>In Transcript Explorer, choose Data → Upload file and pick the <code>transcript.csv</code> it saved.</li>
		</ol>
	</section>

	<section id="check">
		<h2>Check the transcript before you use it</h2>
		<p>
			The AI is rewriting the conversation, not exporting a saved record, so compare the result with the original conversation. For research, do this
			every time.
		</p>
		<ul>
			<li>Count the turns, and read the first and last one.</li>
			<li>
				Look for <code>[not available]</code>. The AI writes this when it can no longer see something, often the results of a web search.
			</li>
			<li>
				Check for web searches and other tool use. Some apps leave it out. Ask for it: “Add the tool_call and tool_result rows you left out, and send
				the whole CSV again.”
			</li>
			<li>If the AI declines, use its official export below as your record. For Claude Code, use the session log instead.</li>
			<li>Watch for shortened answers in long conversations. If you find one, ask the AI to redo that turn word for word.</li>
			<li>Chat apps rarely give the AI message times, so most of these transcripts are placed by word count instead of time.</li>
		</ul>

		<h3>Official exports</h3>
		<p>
			These give you an exact record to check against. Transcript Explorer cannot open them yet, and the chat app exports cover your whole account,
			not one conversation.
		</p>
		{@render links([...archives, ...agents])}
	</section>

	<section id="privacy">
		<h2>Privacy</h2>
		<ul>
			<li>Transcript Explorer works in your browser. The transcripts you load are not uploaded.</li>
			<li>The prompt runs in your AI provider’s app, under the same terms as the rest of that conversation.</li>
			<li>Remove names and other identifying details before you share a transcript. AI replies can include your approximate location.</li>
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

	.guide__copy {
		margin: 12px 0;
	}
</style>

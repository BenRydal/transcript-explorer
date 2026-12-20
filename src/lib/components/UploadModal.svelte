<script lang="ts">
	import {
		CloudUpload,
		ClipboardPaste,
		ArrowLeft,
		X,
		Check,
		CircleAlert,
		FileText,
		BookOpen,
		ExternalLink,
		ChevronRight,
		Tags,
		Paperclip,
		Video,
		Mic
	} from '@lucide/svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { extractYouTubeVideoId } from '$lib/core/url-utils';
	import { isRequired, allRequiredMapped, type ColumnMatch } from '$lib/core/column-mapper';
	import type { CSVPreview, CodePreview } from '../../models/csv-preview';
	import type { TimingMode } from '../../models/transcript';
	import { trapFocus } from '$lib/a11y/focus-trap';
	import ImportChoice from './ImportChoice.svelte';
	import ImportKindFlag from './ImportKindFlag.svelte';
	import type { ImportKind } from '$lib/ui/import-kind';
	import { AI_TRANSCRIPT_PROMPT } from '$lib/core/ai-prompt';
	import { TALK_FILE_FORMATS, TIMING_LABELS, CODE_FILE_FORMATS } from '$lib/ui/import-formats';
	import TranscriptStore from '../../stores/transcriptStore';

	interface Props {
		isOpen?: boolean;
		kind?: ImportKind | null;
		isDraggingOver?: boolean;
		pendingVideoFile?: File | null;
		uploadedFiles?: Array<{ name: string; type: string; status: string; error?: string }>;
		csvPreview?: CSVPreview | null;
		codePreview?: CodePreview | null;
		ondrop?: (e: DragEvent) => void;
		ondragover?: (e: DragEvent) => void;
		ondragleave?: () => void;
		onopenFileDialog?: () => void;
		onopenPasteModal?: () => void;
		onyoutubeUrl?: (videoId: string) => void;
		onstartTranscription?: () => void;
		onclearFiles?: () => void;
		onconfirmImport?: () => void;
		oncancelPreview?: () => void;
		oncolumnMappingChange?: (expected: string, csvColumn: string | null) => void;
		onconfirmCodeImport?: () => void;
		oncancelCodePreview?: () => void;
	}

	let {
		isOpen = $bindable(false),
		kind = $bindable(null),
		isDraggingOver = false,
		pendingVideoFile = null,
		uploadedFiles = [],
		csvPreview = null,
		codePreview = null,
		ondrop,
		ondragover,
		ondragleave,
		onopenFileDialog,
		onopenPasteModal,
		onyoutubeUrl,
		onstartTranscription,
		onclearFiles,
		onconfirmImport,
		oncancelPreview,
		oncolumnMappingChange,
		onconfirmCodeImport,
		oncancelCodePreview
	}: Props = $props();

	function getEffectiveMatch(match: ColumnMatch): string | null {
		if (!csvPreview) return match.matched;
		const override = csvPreview.columnOverrides[match.expected];
		return override !== undefined ? override : match.matched;
	}

	function canImport(): boolean {
		if (!csvPreview) return false;
		return allRequiredMapped(csvPreview.columnMatches, csvPreview.columnOverrides);
	}

	let promptCopied = $state(false);
	// Inline "Where to find it", "Show prompt" and "Show example" links that open text below them.
	let claudeCodeHelpOpen = $state(false);
	let promptOpen = $state(false);
	// Transcript formats whose example is shown, by label.
	const openSamples = new SvelteSet<string>();

	const MODAL_TITLES: Record<ImportKind, string> = {
		ai: 'Import an AI conversation',
		talk: 'Import a transcript',
		attach: 'Add video or codes'
	};

	// Codes are applied to the loaded transcript, so the codes section asks for one first.
	let hasTranscript = $derived($TranscriptStore.wordArray.length > 0);

	async function copyPrompt() {
		await navigator.clipboard.writeText(AI_TRANSCRIPT_PROMPT);
		promptCopied = true;
		setTimeout(() => (promptCopied = false), 2000);
	}

	let youtubeUrl = $state('');
	let youtubeError = $state('');

	const timingModeLabels: Record<TimingMode, string> = {
		untimed: 'Untimed',
		startOnly: 'Start times only',
		startEnd: 'Start & end times'
	};

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			if (csvPreview) {
				oncancelPreview?.();
			} else if (codePreview) {
				oncancelCodePreview?.();
			} else {
				isOpen = false;
			}
		}
	}

	function handleDropzoneKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter') onopenFileDialog?.();
	}

	function handleYouTubeSubmit() {
		const videoId = extractYouTubeVideoId(youtubeUrl);
		if (videoId) {
			onyoutubeUrl?.(videoId);
			youtubeUrl = '';
			isOpen = false;
		} else {
			youtubeError = 'Invalid YouTube URL';
		}
	}

	function formatCellValue(value: unknown): string {
		if (value == null || value === '') return '\u2014';
		return String(value);
	}

	let dialogEl: HTMLDivElement | null = $state(null);

	$effect(() => {
		if (!isOpen || !dialogEl) return;
		return trapFocus(dialogEl);
	});
</script>

{#snippet dropzone(title: string, hint: string, compact = false)}
	<div
		class="border-2 border-dashed rounded-lg {compact
			? 'p-3 flex flex-col justify-center'
			: 'p-6'} text-center cursor-pointer transition-colors {isDraggingOver
			? 'border-primary bg-primary/10'
			: 'border-gray-300 hover:border-gray-400'}"
		ondrop={(e) => {
			e.preventDefault();
			ondrop?.(e);
		}}
		ondragover={(e) => {
			e.preventDefault();
			ondragover?.(e);
		}}
		ondragleave={() => ondragleave?.()}
		onclick={() => onopenFileDialog?.()}
		onkeydown={handleDropzoneKeydown}
		role="button"
		tabindex="0"
	>
		<div class="flex flex-col items-center gap-2">
			<CloudUpload size={compact ? 22 : 32} class="text-gray-400" />
			<p class="font-medium">{title}</p>
			<p class="text-sm text-gray-500">{hint}</p>
		</div>
	</div>
{/snippet}

<!-- Link from the transcript and AI screens to "Add video or codes". -->
{#snippet attachLink()}
	<button type="button" class="attach-link mt-4" onclick={() => (kind = 'attach')}>
		<Paperclip size={14} aria-hidden="true" />
		<span>Add a video or qualitative codes</span>
		<ChevronRight size={14} aria-hidden="true" />
	</button>
{/snippet}

{#if isOpen}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="modal modal-open"
		onclick={(e) => {
			if (e.target === e.currentTarget) {
				if (csvPreview) oncancelPreview?.();
				else if (codePreview) oncancelCodePreview?.();
				else isOpen = false;
			}
		}}
		onkeydown={handleKeydown}
	>
		<div
			bind:this={dialogEl}
			class="modal-box upload-modal w-11/12 max-w-lg"
			role="dialog"
			aria-modal="true"
			aria-labelledby="upload-modal-title"
			tabindex="-1"
		>
			{#if csvPreview}
				<!-- CSV Preview -->
				<div class="flex justify-between items-center mb-4">
					<div class="flex items-center gap-2">
						<button class="btn btn-ghost btn-sm btn-square" onclick={() => oncancelPreview?.()} aria-label="Back">
							<ArrowLeft size={18} />
						</button>
						<h3 id="upload-modal-title" class="font-bold text-lg truncate max-w-[300px]" title={csvPreview.fileName}>
							Preview: {csvPreview.fileName}
						</h3>
					</div>
					<button
						class="btn btn-circle btn-sm"
						onclick={() => {
							oncancelPreview?.();
							isOpen = false;
						}}
						aria-label="Close"
					>
						<X size={20} aria-hidden="true" />
					</button>
				</div>

				<ImportKindFlag rows={csvPreview.rawData} chosen={kind} />

				<!-- Error banner (non-column errors only) -->
				{#if csvPreview.error}
					<div class="alert alert-error mb-3 py-2">
						<CircleAlert size={16} />
						<span class="text-sm">{csvPreview.error}</span>
					</div>
				{/if}

				<!-- Summary -->
				{#if csvPreview.speakerCount > 0}
					<div class="text-sm text-gray-600 mb-3">
						{csvPreview.speakerCount} speaker{csvPreview.speakerCount !== 1 ? 's' : ''},
						{csvPreview.turnCount} turn{csvPreview.turnCount !== 1 ? 's' : ''},
						{csvPreview.wordCount} word{csvPreview.wordCount !== 1 ? 's' : ''}
						{#if csvPreview.timingMode}
							&middot; Timing: {timingModeLabels[csvPreview.timingMode]}
						{/if}
					</div>
				{:else if !canImport()}
					<div class="text-sm text-gray-500 mb-3">Map the "speaker" and "content" columns to preview and import data.</div>
				{/if}

				<!-- Column mapping -->
				{@const expectedLabels: Record<string, string> = { speaker: 'Speaker', content: 'Content', start: 'Start Time', end: 'End Time' }}
				<div class="flex flex-col gap-2 mb-4">
					{#each csvPreview.columnMatches as match}
						{@const effective = getEffectiveMatch(match)}
						{@const required = isRequired(match.expected)}
						<div class="flex items-center gap-2">
							<span class="text-sm font-medium w-20">{expectedLabels[match.expected] ?? match.expected}</span>
							<select
								class="select select-bordered select-xs flex-1 max-w-48"
								value={effective ?? ''}
								aria-label="Map CSV column to {expectedLabels[match.expected] ?? match.expected}"
								onchange={(e) => {
									const val = (e.target as HTMLSelectElement).value;
									oncolumnMappingChange?.(match.expected, val || null);
								}}
							>
								<option value="">{required ? 'Select column…' : 'Skip'}</option>
								{#each csvPreview.allColumns as col}
									<option value={col}>{col}</option>
								{/each}
							</select>
							{#if !effective && required}
								<span class="text-xs text-error">required</span>
							{/if}
						</div>
					{/each}
				</div>

				<!-- Preview table -->
				{@const mappedCsvCols = new Set(csvPreview.columnMatches.map((m) => getEffectiveMatch(m)).filter(Boolean))}
				<div class="overflow-x-auto border rounded-lg max-h-56">
					<table class="table table-xs table-pin-rows">
						<thead>
							<tr>
								{#each csvPreview.allColumns as col}
									<th class={mappedCsvCols.has(col) ? 'font-bold border-b-2 border-primary' : 'text-gray-400'}>{col}</th>
								{/each}
							</tr>
						</thead>
						<tbody>
							{#each csvPreview.rawRows as row}
								<tr>
									{#each csvPreview.allColumns as col}
										<td class={!mappedCsvCols.has(col) ? 'text-gray-400' : ''}>
											<span class="max-w-[200px] truncate block" title={formatCellValue(row[col])}>
												{formatCellValue(row[col])}
											</span>
										</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				{#if csvPreview.turnCount > csvPreview.rawRows.length}
					<p class="text-xs text-gray-400 mt-1">Showing first {csvPreview.rawRows.length} of {csvPreview.turnCount} rows</p>
				{/if}

				<!-- Actions -->
				<div class="modal-action">
					<button class="btn" onclick={() => oncancelPreview?.()}>Back</button>
					<button class="btn btn-primary" onclick={() => onconfirmImport?.()} disabled={!canImport()}>Import</button>
				</div>
			{:else if codePreview}
				<!-- Code Preview -->
				<div class="flex justify-between items-center mb-4">
					<div class="flex items-center gap-2">
						<button class="btn btn-ghost btn-sm btn-square" onclick={() => oncancelCodePreview?.()} aria-label="Back">
							<ArrowLeft size={18} />
						</button>
						<h3 id="upload-modal-title" class="font-bold text-lg truncate max-w-[300px]" title={codePreview.fileName}>
							Preview: {codePreview.fileName}
						</h3>
					</div>
					<button
						class="btn btn-circle btn-sm"
						onclick={() => {
							oncancelCodePreview?.();
							isOpen = false;
						}}
						aria-label="Close"
					>
						<X size={20} />
					</button>
				</div>

				<!-- Error banner -->
				{#if codePreview.error}
					<div class="alert alert-error mb-3 py-2">
						<CircleAlert size={16} />
						<span class="text-sm">{codePreview.error}</span>
					</div>
				{/if}

				<!-- Summary -->
				<div class="text-sm text-gray-600 mb-3">
					{codePreview.formatLabel} codes:
					{codePreview.codeNames.length} code{codePreview.codeNames.length !== 1 ? 's' : ''} found,
					{codePreview.rowCount} row{codePreview.rowCount !== 1 ? 's' : ''}
				</div>

				<!-- Code names -->
				{#if codePreview.codeNames.length > 0}
					<div class="flex flex-wrap gap-1.5 mb-3">
						{#each codePreview.codeNames as name}
							<span class="badge badge-sm badge-outline">{name}</span>
						{/each}
					</div>
				{/if}

				<!-- Preview table -->
				<div class="overflow-x-auto border rounded-lg max-h-56">
					<table class="table table-xs table-pin-rows">
						<thead>
							<tr>
								{#each codePreview.allColumns as col}
									<th>{col}</th>
								{/each}
							</tr>
						</thead>
						<tbody>
							{#each codePreview.rawRows as row}
								<tr>
									{#each codePreview.allColumns as col}
										<td>
											<span class="max-w-[200px] truncate block" title={formatCellValue(row[col])}>
												{formatCellValue(row[col])}
											</span>
										</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				{#if codePreview.rowCount > codePreview.rawRows.length}
					<p class="text-xs text-gray-400 mt-1">Showing first {codePreview.rawRows.length} of {codePreview.rowCount} rows</p>
				{/if}

				<!-- Actions -->
				<div class="modal-action">
					<button class="btn" onclick={() => oncancelCodePreview?.()}>Back</button>
					<button class="btn btn-primary" onclick={() => onconfirmCodeImport?.()} disabled={!!codePreview.error}>Import</button>
				</div>
			{:else}
				<div class="flex justify-between items-center mb-4">
					<div class="flex items-center gap-2">
						{#if kind}
							<button class="btn btn-ghost btn-sm btn-square" onclick={() => (kind = null)} aria-label="Back">
								<ArrowLeft size={18} aria-hidden="true" />
							</button>
						{/if}
						<h3 id="upload-modal-title" class="font-bold text-lg">
							{kind ? MODAL_TITLES[kind] : 'What are you importing?'}
						</h3>
					</div>
					<button class="btn btn-circle btn-sm" onclick={() => (isOpen = false)} aria-label="Close">
						<X size={20} aria-hidden="true" />
					</button>
				</div>

				{#if kind === null}
					<ImportChoice onchoose={(chosen) => (kind = chosen)} />
					<div class="mt-4">{@render dropzone('Already have a file? Drop it here', 'or click to browse. The type is detected for you.')}</div>
				{:else if kind === 'ai'}
					<!-- The prompt works in chat apps and coding agents alike; the reply comes back as text or a file. -->
					<ol class="ai-steps">
						<li>
							<span class="ai-steps__title">End any AI chat or coding session with this prompt</span>
							<div class="ai-steps__actions">
								<button class="btn btn-sm btn-primary" onclick={copyPrompt}>{promptCopied ? 'Copied' : 'Copy prompt'}</button>
								<button
									type="button"
									class="inline-toggle"
									aria-expanded={promptOpen}
									aria-controls="ai-prompt-text"
									onclick={() => (promptOpen = !promptOpen)}>{promptOpen ? 'Hide prompt' : 'Show prompt'}</button
								>
							</div>
							{#if promptOpen}
								<div id="ai-prompt-text" class="import-code import-code--scroll">{AI_TRANSCRIPT_PROMPT}</div>
							{/if}
						</li>
						<li>
							<span class="ai-steps__title">Paste its reply or drop the file it created</span>
							<p class="import-note">
								For long chats, some apps send the transcript in parts. Send <strong>continue</strong> to get each next part, then paste them all together.
							</p>
							<!-- Side by side: the AI hands back either text to paste or a file to drop. -->
							<div class="ai-results">
								<button type="button" class="ai-results__paste" onclick={() => onopenPasteModal?.()}>
									<ClipboardPaste size={22} class="text-gray-400" aria-hidden="true" />
									<span class="font-medium">Paste reply</span>
									<span class="text-sm text-gray-500">Text copied from a chat</span>
								</button>
								<span class="ai-results__or" aria-hidden="true">or</span>
								{@render dropzone('Drop a file', '.csv or Claude Code .jsonl. Or click to browse.', true)}
							</div>
						</li>
					</ol>

					<!-- Claude Code keeps an exact log, so its users skip the prompt. -->
					<div class="claude-code-callout mt-4">
						<p class="claude-code-callout__text">
							<strong>Using Claude Code?</strong> Skip the prompt and drop its session log in step 2.
							<button
								type="button"
								class="inline-toggle"
								aria-expanded={claudeCodeHelpOpen}
								aria-controls="claude-code-help"
								onclick={() => (claudeCodeHelpOpen = !claudeCodeHelpOpen)}>Where to find it</button
							>
						</p>
						{#if claudeCodeHelpOpen}
							<p id="claude-code-help" class="import-note">
								The session's <code>.jsonl</code> in <code>~/.claude/projects</code>, in your project's folder. If it used agents, drag in the folder
								of the same name too.
							</p>
						{/if}
					</div>

					<a class="guide-link mt-4" href="/guide" target="_blank" rel="noopener">
						<BookOpen size={14} aria-hidden="true" />
						<span>Step-by-step guide for each app</span>
						<ExternalLink size={12} aria-hidden="true" />
						<span class="sr-only">(opens in a new tab)</span>
					</a>
					{@render attachLink()}
				{:else if kind === 'talk'}
					{@render dropzone('Drag & drop a transcript or video', 'CSV, TXT, SRT or VTT, plus an optional MP4 video. Or click to browse.')}
					<button class="btn btn-outline btn-block mt-3" onclick={() => onopenPasteModal?.()}>Paste text instead</button>

					<section class="import-section mt-5" aria-labelledby="upload-formats-heading">
						<h4 id="upload-formats-heading" class="import-section__title">
							<FileText size={16} aria-hidden="true" /> Transcript formats
						</h4>
						<ul class="file-formats">
							{#each TALK_FILE_FORMATS as format, i (format.label)}
								<li class="file-format">
									<div class="file-format__row">
										<span class="file-format__label">{format.label}</span>
										<span class="file-format__detail"
											>{format.detail}
											{#if format.sample}
												{@const open = openSamples.has(format.label)}
												<button
													type="button"
													class="inline-toggle"
													aria-expanded={open}
													aria-controls="format-sample-{i}"
													onclick={() => (open ? openSamples.delete(format.label) : openSamples.add(format.label))}
													>{open ? 'Hide example' : 'Show example'}</button
												>
											{/if}</span
										>
										<span class="import-tag" class:import-tag--accent={format.timing === 'timed'}>{TIMING_LABELS[format.timing]}</span>
									</div>
									{#if format.sample && openSamples.has(format.label)}
										<div id="format-sample-{i}" class="file-format__sample">
											<div class="import-code">
												{#each format.sample as line}
													<div class:file-format__muted={line.muted}>{line.text}</div>
												{/each}
											</div>
											{#if format.note}<p class="import-note">{format.note}</p>{/if}
										</div>
									{/if}
								</li>
							{/each}
						</ul>
					</section>

					{@render attachLink()}
				{:else}
					{@render dropzone('Drag & drop a video or code file', 'An MP4 video, or a CSV of qualitative codes. Or click to browse.')}
					<div class="flex gap-2 mt-3">
						<input
							type="text"
							class="input input-bordered input-sm flex-1"
							placeholder="Or paste a YouTube URL"
							aria-label="YouTube URL"
							bind:value={youtubeUrl}
							oninput={() => (youtubeError = '')}
							onkeydown={(e) => e.key === 'Enter' && handleYouTubeSubmit()}
						/>
						<button class="btn btn-sm btn-primary" onclick={handleYouTubeSubmit} disabled={!youtubeUrl.trim()}>Load</button>
					</div>
					{#if youtubeError}
						<p class="text-error text-xs mt-1">{youtubeError}</p>
					{/if}

					<ul class="video-tips">
						<li>
							<Video size={15} aria-hidden="true" />
							<span><strong>Link a video.</strong> Add an MP4 or a YouTube link to play it in sync with a timed transcript.</span>
						</li>
						<li>
							<Mic size={15} aria-hidden="true" />
							<span
								><strong>Auto-transcribe.</strong> Drop an MP4 and click <em>Start Auto-Transcription</em>. It runs in your browser, in English, and
								puts all speech under one speaker for you to split in the editor.</span
							>
						</li>
					</ul>

					<div class="mt-5 flex flex-col gap-2">
						{#if !hasTranscript}
							<p class="codes-needs-transcript">Before adding qualitative codes, load a transcript.</p>
						{/if}
						<details class="import-section import-collapsible">
							<summary>
								<span class="import-section__title">
									<Tags size={16} aria-hidden="true" /> Qualitative code formats
									<ChevronRight size={14} aria-hidden="true" class="import-collapsible__arrow" />
								</span>
							</summary>
							<ul class="file-formats">
								{#each CODE_FILE_FORMATS as format (format.label)}
									<li class="file-format">
										<span class="file-format__label">{format.label}</span>
										<div class="file-format__sample">
											<div class="import-code">{format.sample.join('\n')}</div>
											{#if format.note}<p class="import-note">{format.note}</p>{/if}
										</div>
									</li>
								{/each}
							</ul>
							<p class="import-note">After loading, use the Filters panel to toggle codes, switch to code-based coloring, and hide uncoded data.</p>
						</details>
					</div>
				{/if}

				<!-- Auto-transcribe option -->
				{#if pendingVideoFile}
					<div class="auto-transcribe mt-4">
						<p class="auto-transcribe__title">Auto-transcribe this video</p>
						<p class="auto-transcribe__text">Generate a transcript automatically using AI. Runs entirely in your browser. No data is uploaded.</p>
						<button
							class="btn btn-sm btn-primary"
							onclick={() => {
								isOpen = false;
								onstartTranscription?.();
							}}
						>
							Start Auto-Transcription
						</button>
					</div>
				{/if}

				<!-- Uploaded files list -->
				{#if uploadedFiles.length > 0}
					<div class="mt-4">
						<div class="flex justify-between items-center mb-2">
							<p class="text-sm font-medium">Uploaded files:</p>
							<button class="btn btn-xs btn-ghost" onclick={() => onclearFiles?.()}>Clear</button>
						</div>
						<div class="space-y-2 max-h-40 overflow-y-auto">
							{#each uploadedFiles as file}
								<div class="flex items-center justify-between p-2 bg-base-200 rounded">
									<div class="flex items-center gap-2">
										<span class="text-sm font-medium truncate max-w-[200px]">{file.name}</span>
										<span class="badge badge-sm">{file.type}</span>
									</div>
									<div>
										{#if file.status === 'pending'}
											<span class="text-gray-400">Pending</span>
										{:else if file.status === 'processing'}
											<span class="loading loading-spinner loading-sm"></span>
										{:else if file.status === 'done'}
											<Check size={20} class="text-success" />
										{:else if file.status === 'error'}
											<span class="text-error text-sm" title={file.error}>Error</span>
										{/if}
									</div>
								</div>
							{/each}
						</div>
					</div>
				{/if}

				<div class="modal-action">
					<button class="btn" onclick={() => (isOpen = false)}>Close</button>
				</div>
			{/if}
		</div>
	</div>
{/if}

<style>
	/* The app's text sizes are tuned for the dense sidebar. The modal is read
	   step by step, so it uses larger ones; child components pick these up too. */
	.upload-modal {
		--te-font-label: 12px;
		--te-font-small: 14px;
		--te-font-body: 15px;
	}

	/* Boxed sections on both import screens. */
	.import-section {
		padding: var(--te-sp-3);
		border: 1px solid var(--te-border-muted);
		border-radius: var(--te-radius);
	}

	.import-section__title {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 0;
		font-weight: 600;
	}

	/* Sections that open and close: "Qualitative code formats". */
	.import-collapsible summary {
		display: flex;
		flex-direction: column;
		gap: 2px;
		cursor: pointer;
		list-style: none;
	}

	.import-collapsible summary::-webkit-details-marker {
		display: none;
	}

	.import-collapsible summary:focus-visible {
		outline: 2px solid var(--te-focus-ring);
		outline-offset: 2px;
	}

	.import-collapsible :global(.import-collapsible__arrow) {
		margin-left: auto;
		color: var(--te-fg-muted);
		transition: transform 0.15s ease;
	}

	.import-collapsible[open] :global(.import-collapsible__arrow) {
		transform: rotate(90deg);
	}

	/* "Add video or codes" link at the bottom of the transcript and AI screens. */
	.attach-link {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 0;
		border: none;
		background: none;
		font-size: var(--te-font-small);
		color: var(--te-accent);
		cursor: pointer;
	}

	.attach-link:hover span {
		text-decoration: underline;
	}

	.attach-link:focus-visible {
		outline: 2px solid var(--te-focus-ring);
		outline-offset: 2px;
	}

	/* What you can do with a video, under the drop zone on the "Add video or codes" screen. */
	.video-tips {
		margin: var(--te-sp-3) 0 0 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: var(--te-sp-2);
		font-size: var(--te-font-small);
		color: var(--te-fg-muted);
	}

	.video-tips li {
		display: flex;
		align-items: flex-start;
		gap: 8px;
	}

	.video-tips :global(svg) {
		flex: 0 0 auto;
		margin-top: 2px;
	}

	.video-tips strong {
		color: var(--te-fg);
	}

	/* Shown above the codes box on the "Add video or codes" screen when nothing is loaded. */
	.codes-needs-transcript {
		padding: var(--te-sp-2) var(--te-sp-3);
		border-radius: var(--te-radius);
		background: var(--te-bg-muted);
		font-size: var(--te-font-small);
	}

	/* Shared pieces used inside the sections. */
	.import-note {
		margin: 4px 0 0 0;
		font-size: var(--te-font-label);
		color: var(--te-fg-muted);
	}

	.import-tag {
		padding: 1px 8px;
		border-radius: 999px;
		font-size: var(--te-font-label);
		white-space: nowrap;
		background: var(--te-bg-muted);
		color: var(--te-fg-muted);
	}

	.import-tag--accent {
		background: var(--te-accent-tint);
		color: var(--te-accent);
	}

	.import-code {
		margin-top: 4px;
		padding: var(--te-sp-2) 8px;
		border: 1px solid var(--te-border-muted);
		border-radius: var(--te-radius-sm);
		background: var(--te-bg-muted);
		font-family: ui-monospace, Menlo, monospace;
		font-size: 12px;
		line-height: 1.5;
		white-space: pre-wrap;
		color: var(--te-fg);
	}

	.import-code--scroll {
		max-height: 12rem;
		overflow-y: auto;
	}

	/* Label / detail / tag rows. A subgrid sizes the label column to the
	   longest label in each list, and examples line up under the details. */
	.file-formats {
		display: grid;
		grid-template-columns: max-content 1fr auto;
		column-gap: var(--te-sp-3);
		margin: var(--te-sp-2) 0 0 0;
		padding: 0;
		list-style: none;
		font-size: var(--te-font-small);
	}

	.file-format {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: baseline;
		padding: var(--te-sp-2) 0;
	}

	.file-format + .file-format {
		border-top: 1px solid var(--te-border-muted);
	}

	.file-format__row {
		display: contents;
	}

	.file-format__label {
		font-weight: 600;
		color: var(--te-fg);
	}

	.file-format__detail {
		color: var(--te-fg-muted);
	}

	.file-format__sample {
		grid-column: 2 / -1;
		margin-top: 4px;
	}

	.file-format__muted {
		color: var(--te-fg-muted);
	}

	/* "Using Claude Code?" box near the bottom of the AI import screen. */
	.claude-code-callout {
		padding: var(--te-sp-2) var(--te-sp-3);
		border: 1px solid var(--te-border-muted);
		border-radius: var(--te-radius);
		background: var(--te-bg-muted);
		font-size: var(--te-font-small);
	}

	.claude-code-callout__text {
		margin: 0;
	}

	/* Text-style links that open and close a block below them. */
	.inline-toggle {
		padding: 0;
		border: none;
		background: none;
		color: var(--te-accent);
		font: inherit;
		cursor: pointer;
	}

	.inline-toggle:hover {
		text-decoration: underline;
	}

	.inline-toggle:focus-visible {
		outline: 2px solid var(--te-focus-ring);
		outline-offset: 2px;
	}

	/* Numbered steps on the AI import screen: send the prompt, bring back the reply. */
	.ai-steps {
		margin: 0;
		padding-left: 1.25rem;
		list-style: decimal;
		display: flex;
		flex-direction: column;
		gap: var(--te-sp-3);
		font-size: var(--te-font-small);
	}

	.ai-steps__title {
		display: block;
		font-weight: 600;
	}

	.ai-steps__actions {
		display: flex;
		align-items: center;
		gap: var(--te-sp-3);
		margin: var(--te-sp-2) 0;
	}

	/* Step 2's two outcomes: a paste tile and a drop zone of the same size. */
	.ai-results {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: stretch;
		gap: var(--te-sp-2);
		margin: var(--te-sp-2) 0;
	}

	.ai-results__paste {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--te-sp-2);
		padding: var(--te-sp-3);
		border: 2px solid var(--te-border);
		border-radius: 0.5rem;
		background: var(--te-bg);
		color: var(--te-fg);
		text-align: center;
		cursor: pointer;
		transition:
			border-color 0.15s ease,
			background 0.15s ease;
	}

	.ai-results__paste:hover {
		border-color: var(--te-accent);
		background: var(--te-accent-tint);
	}

	.ai-results__paste:focus-visible {
		outline: 2px solid var(--te-focus-ring);
		outline-offset: 2px;
	}

	.ai-results__or {
		align-self: center;
		font-size: var(--te-font-body);
		font-weight: 600;
		color: var(--te-fg);
	}

	/* Link to the per-app guide at the bottom of the AI import screen. */
	.guide-link {
		display: flex;
		align-items: center;
		gap: 6px;
		width: fit-content;
		font-size: var(--te-font-small);
		color: var(--te-accent);
		text-decoration: none;
	}

	.guide-link:hover span {
		text-decoration: underline;
	}

	.guide-link:focus-visible {
		outline: 2px solid var(--te-focus-ring);
		outline-offset: 2px;
	}

	.auto-transcribe {
		padding: var(--te-sp-3);
		border: 1px solid var(--te-accent);
		border-radius: var(--te-radius);
		background: var(--te-accent-tint);
	}

	.auto-transcribe__title {
		margin: 0 0 4px 0;
		font-weight: 600;
		color: var(--te-accent);
	}

	.auto-transcribe__text {
		margin: 0 0 var(--te-sp-3) 0;
		font-size: var(--te-font-small);
		color: var(--te-fg);
	}
</style>

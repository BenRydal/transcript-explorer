<script lang="ts">
	import {
		CloudUpload,
		ArrowLeft,
		X,
		Check,
		CircleAlert,
		FileText,
		MessageSquare,
		BookOpen,
		ExternalLink,
		ChevronRight,
		Tags,
		Paperclip,
		Video,
		Mic
	} from '@lucide/svelte';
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
	import { GUIDE_APPS } from '$lib/ui/export-guide';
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
	const guideAppNames = GUIDE_APPS.map((app) => app.name).join(' · ');

	// "From a file" on the AI screen starts collapsed, since most people paste
	// from a chat app. It opens when a file is dragged over the modal, so the
	// drop zone inside it is there to drop on.
	let aiFileOpen = $state(false);

	const MODAL_TITLES: Record<ImportKind, string> = {
		ai: 'Import an AI conversation',
		talk: 'Import a transcript',
		attach: 'Add video or codes'
	};

	// Codes are applied to the loaded transcript, so the codes section asks for one first.
	let hasTranscript = $derived($TranscriptStore.wordArray.length > 0);

	function handleModalDragEnter(e: DragEvent) {
		if (kind === 'ai' && e.dataTransfer?.types.includes('Files')) aiFileOpen = true;
	}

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

{#snippet dropzone(title: string, hint: string)}
	<div
		class="border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors {isDraggingOver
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
			<CloudUpload size={32} class="text-gray-400" />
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
			class="modal-box w-11/12 max-w-lg"
			role="dialog"
			aria-modal="true"
			aria-labelledby="upload-modal-title"
			tabindex="-1"
			ondragenter={handleModalDragEnter}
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
					<section class="import-section" aria-labelledby="upload-ai-chat-heading">
						<h4 id="upload-ai-chat-heading" class="import-section__title">
							<MessageSquare size={16} aria-hidden="true" /> From a chat app
							<span class="import-aside">ChatGPT, Claude, Gemini</span>
						</h4>
						<ol class="ai-steps">
							<li>
								<span>Send this prompt at the end of your conversation.</span>
								<button class="btn btn-sm btn-primary ai-steps__action" onclick={copyPrompt}>{promptCopied ? 'Copied' : 'Copy prompt'}</button>
								<details class="import-disclosure">
									<summary>Show prompt</summary>
									<div class="import-code import-code--scroll">{AI_TRANSCRIPT_PROMPT}</div>
								</details>
							</li>
							<li>
								<span>Copy its whole reply with the copy button under it, then paste it here.</span>
								<button class="btn btn-sm btn-outline ai-steps__action" onclick={() => onopenPasteModal?.()}>Paste reply</button>
								<p class="import-note">Long chat stopped partway? Send <strong>continue</strong> and paste each part.</p>
							</li>
						</ol>
					</section>

					<details class="import-section import-collapsible mt-5" bind:open={aiFileOpen}>
						<summary>
							<span class="import-section__title">
								<FileText size={16} aria-hidden="true" /> From a file
								<ChevronRight size={14} aria-hidden="true" class="import-collapsible__arrow" />
							</span>
							<span class="import-aside">A Claude Code log (.jsonl) or a coding agent's transcript.csv</span>
						</summary>
						<div class="mt-2">{@render dropzone('Drag & drop a file here', '.jsonl or .csv. Or click to browse.')}</div>
						<ul class="file-formats">
							<li class="file-format">
								<div class="file-format__row">
									<span class="file-format__label">Claude Code log</span>
									<span class="file-format__detail"
										>The session's <code>.jsonl</code> from <code>~/.claude/projects</code>. If it used agents, drag in the folder of the same name
										too. No prompt needed.</span
									>
									<span class="import-tag import-tag--accent">Exact, timed</span>
								</div>
							</li>
							<li class="file-format">
								<div class="file-format__row">
									<span class="file-format__label">Coding agent CSV</span>
									<span class="file-format__detail">Send the prompt above to a coding agent. It saves <code>transcript.csv</code> in its folder.</span
									>
								</div>
							</li>
						</ul>
					</details>

					<a class="guide-link mt-4" href="/guide" target="_blank" rel="noopener">
						<BookOpen size={18} aria-hidden="true" class="guide-link__icon" />
						<span class="guide-link__text">
							<span class="guide-link__title">Step-by-step guide for each app</span>
							<span class="guide-link__sub">{guideAppNames}</span>
						</span>
						<ExternalLink size={14} aria-hidden="true" class="guide-link__arrow" />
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
							{#each TALK_FILE_FORMATS as format (format.label)}
								<li class="file-format">
									<div class="file-format__row">
										<span class="file-format__label">{format.label}</span>
										<span class="file-format__detail">{format.detail}</span>
										<span class="import-tag" class:import-tag--accent={format.timing === 'timed'}>{TIMING_LABELS[format.timing]}</span>
									</div>
									{#if format.sample}
										<details class="import-disclosure file-format__sample">
											<summary>Show example</summary>
											<div class="import-code">
												{#each format.sample as line}
													<div class:file-format__muted={line.muted}>{line.text}</div>
												{/each}
											</div>
											{#if format.note}<p class="import-note">{format.note}</p>{/if}
										</details>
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

	/* Sections that open and close: "From a file" and "Qualitative code formats". */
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
	.import-aside {
		font-size: var(--te-font-label);
		font-weight: 400;
		color: var(--te-fg-muted);
	}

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

	.import-disclosure summary {
		cursor: pointer;
		width: fit-content;
		color: var(--te-accent);
		font-size: var(--te-font-label);
	}

	.import-code {
		margin-top: 4px;
		padding: var(--te-sp-2) 8px;
		border: 1px solid var(--te-border-muted);
		border-radius: var(--te-radius-sm);
		background: var(--te-bg-muted);
		font-family: ui-monospace, Menlo, monospace;
		font-size: 11px;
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

	/* Numbered steps in the "From a chat app" box. */
	.ai-steps {
		margin: var(--te-sp-2) 0 0 0;
		padding-left: 1.25rem;
		list-style: decimal;
		display: flex;
		flex-direction: column;
		gap: var(--te-sp-3);
		font-size: var(--te-font-small);
	}

	.ai-steps__action {
		display: block;
		margin: var(--te-sp-2) 0;
	}

	/* Link to the per-app guide at the bottom of the AI import screen. */
	.guide-link {
		display: flex;
		align-items: center;
		gap: var(--te-sp-3);
		padding: var(--te-sp-2) var(--te-sp-3);
		border-radius: var(--te-radius);
		background: var(--te-bg-muted);
		color: var(--te-fg);
		text-decoration: none;
		transition: background 0.15s ease;
	}

	.guide-link:hover {
		background: var(--te-accent-tint);
	}

	.guide-link:focus-visible {
		outline: 2px solid var(--te-focus-ring);
		outline-offset: 2px;
	}

	.guide-link :global(.guide-link__icon) {
		flex-shrink: 0;
		color: var(--te-accent);
	}

	.guide-link__text {
		flex: 1;
		display: flex;
		flex-direction: column;
	}

	.guide-link__title {
		font-size: var(--te-font-small);
		font-weight: 600;
	}

	.guide-link__sub {
		font-size: var(--te-font-label);
		color: var(--te-fg-muted);
	}

	.guide-link :global(.guide-link__arrow) {
		flex-shrink: 0;
		color: var(--te-fg-muted);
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

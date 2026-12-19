<script lang="ts">
	import { CloudUpload, ArrowLeft, X, Check, CircleAlert } from '@lucide/svelte';
	import { extractYouTubeVideoId } from '$lib/core/url-utils';
	import { isRequired, allRequiredMapped, type ColumnMatch } from '$lib/core/column-mapper';
	import type { CSVPreview, CodePreview } from '../../models/csv-preview';
	import type { TimingMode } from '../../models/transcript';
	import { trapFocus } from '$lib/a11y/focus-trap';
	import ImportChoice from './ImportChoice.svelte';
	import ImportKindFlag from './ImportKindFlag.svelte';
	import type { ImportKind } from '$lib/ui/import-kind';
	import { AI_TRANSCRIPT_PROMPT } from '$lib/core/ai-prompt';
	import { TALK_FILE_FORMATS } from '$lib/ui/import-formats';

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
		<div bind:this={dialogEl} class="modal-box w-11/12 max-w-lg" role="dialog" aria-modal="true" aria-labelledby="upload-modal-title" tabindex="-1">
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
							{kind === 'ai' ? 'Import an AI conversation' : kind === 'talk' ? 'Import a transcript' : 'What are you importing?'}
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
					<ol class="list-decimal pl-5 space-y-3 text-sm">
						<li>
							Copy this prompt and send it at the end of your conversation. It is the same for ChatGPT, Claude, Gemini and coding agents.
							<button class="btn btn-sm btn-primary mt-2 block" onclick={copyPrompt}>{promptCopied ? 'Copied' : 'Copy prompt'}</button>
						</li>
						<li>
							<strong>In a chat app,</strong> it replies with text. Copy the whole reply with the copy button under it, then paste it here. If a long
							chat stops partway, send <strong>continue</strong> and paste each part.
							<button class="btn btn-sm btn-outline mt-2 block" onclick={() => onopenPasteModal?.()}>Paste reply</button>
						</li>
						<li><strong>A coding agent</strong> saves <code>transcript.csv</code> in its folder. Drop that file below.</li>
					</ol>
					<p class="text-sm mt-3"><a class="link" href="/guide" target="_blank" rel="noopener">See these steps for your app</a></p>

					<div class="mt-4 mb-2 rounded-lg border p-3 text-sm">
						<strong>Using Claude Code?</strong> Skip the prompt and drop the session's <code>.jsonl</code> log instead, plus the folder of the same
						name if it used agents. It is exact and has real times. Logs are in <code>~/.claude/projects</code>.
					</div>
					{@render dropzone('Drag & drop a file here', 'or click to browse')}
				{:else}
					{@render dropzone('Drag & drop a transcript or video', 'or click to browse')}
					<button class="btn btn-outline btn-block mt-3" onclick={() => onopenPasteModal?.()}>Paste text instead</button>

					<h4 class="font-semibold mt-5">Add a video from YouTube</h4>
					<div class="flex gap-2 mt-2">
						<input
							type="text"
							class="input input-bordered input-sm flex-1"
							placeholder="Paste YouTube URL"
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

					<h4 class="font-semibold mt-5">Accepted transcript file formats</h4>
					<ul class="file-formats">
						{#each TALK_FILE_FORMATS as format (format.label)}
							<li class="file-format">
								<div class="file-format__row">
									<span class="file-format__label">{format.label}</span>
									<span class="file-format__detail">{format.detail}</span>
								</div>
								{#if format.sample}
									<details class="file-format__sample">
										<summary>Show example</summary>
										<div class="file-format__code">
											{#each format.sample as line}
												<div class:file-format__muted={line.muted}>{line.text}</div>
											{/each}
										</div>
										{#if format.note}<p class="file-format__note">{format.note}</p>{/if}
									</details>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}

				<!-- Auto-transcribe option -->
				{#if pendingVideoFile}
					<div class="mt-4 bg-purple-50 border border-purple-200 rounded-lg p-4">
						<p class="font-medium text-purple-800 mb-2">Auto-Transcribe Video</p>
						<p class="text-sm text-purple-700 mb-3">
							Generate a transcript automatically using AI. Runs entirely in your browser - no data is uploaded.
						</p>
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
	/* "Accepted transcript file formats" list on the transcript import screen. */
	.file-formats {
		margin: var(--te-sp-2) 0 0 0;
		padding: 0;
		list-style: none;
		border: 1px solid var(--te-border-muted);
		border-radius: var(--te-radius);
	}

	.file-format {
		padding: var(--te-sp-2) var(--te-sp-3);
		font-size: var(--te-font-small);
	}

	.file-format + .file-format {
		border-top: 1px solid var(--te-border-muted);
	}

	.file-format__row {
		display: flex;
		align-items: baseline;
		gap: var(--te-sp-3);
	}

	.file-format__label {
		flex: 0 0 4.5rem;
		font-weight: 600;
		color: var(--te-fg);
	}

	.file-format__detail {
		color: var(--te-fg-muted);
	}

	.file-format__sample {
		margin: 4px 0 0 calc(4.5rem + var(--te-sp-3));
	}

	.file-format__sample summary {
		cursor: pointer;
		width: fit-content;
		color: var(--te-accent);
		font-size: var(--te-font-label);
	}

	.file-format__code {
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

	.file-format__muted {
		color: var(--te-fg-muted);
	}

	.file-format__note {
		margin: 4px 0 0 0;
		font-size: var(--te-font-label);
		color: var(--te-fg-muted);
	}
</style>

<script lang="ts">
	import { get } from 'svelte/store';
	import VizStore from '../../stores/vizStore';
	import AppSettingsStore, { type AppSettingsStoreType } from '../../stores/appSettingsStore';
	import TimelineStore from '../../stores/timelineStore';
	import TranscriptStore from '../../stores/transcriptStore';
	import { applyTimingModeToWordArray, updateTimelineFromData } from '$lib/core/timing-utils';
	import { toSeconds, formatTimeAuto } from '$lib/core/time-utils';
	import P5Store from '../../stores/p5Store';
	import ScaleLockStore from '../../stores/scaleLockStore';
	import { lockScales, scaleModeOf, setScaleMode, type ScaleMode } from '$lib/core/scale-lock';
	import { themeChoice, selectTheme, type ThemeChoice } from '$lib/ui/theme';
	import { SPEAKER_PALETTES, type SpeakerPaletteChoice } from '$lib/ui/palette';
	import { speakerPalette, selectSpeakerPalette } from '$lib/ui/speaker-palette';

	const SPEAKER_PALETTE_ENTRIES = Object.entries(SPEAKER_PALETTES) as [SpeakerPaletteChoice, (typeof SPEAKER_PALETTES)[SpeakerPaletteChoice]][];

	const scaleMode = $derived(scaleModeOf($VizStore.scaleToVisibleData, $ScaleLockStore));
	const canLock = $derived($TranscriptStore.wordArray.length > 0);
	const SCALE_MODES: { value: ScaleMode; label: string; hint: string }[] = [
		{ value: 'visible', label: 'Visible selection', hint: 'Scale to the current time range and speakers.' },
		{ value: 'full', label: 'Full transcript', hint: 'Scale to the whole loaded transcript.' },
		{
			value: 'locked',
			label: 'Locked',
			hint: 'Freeze the current scales, time axis and bin counts so other datasets you load are drawn on the same axes.'
		}
	];

	function setAppSettingsField<K extends keyof AppSettingsStoreType>(key: K, value: AppSettingsStoreType[K]) {
		AppSettingsStore.update((store) => ({ ...store, [key]: value }));
	}

	function recalculateStartOnlyEndTimes() {
		if ($TranscriptStore.timingMode !== 'startOnly' || $TranscriptStore.wordArray.length === 0) return;
		TranscriptStore.update((transcript) => ({
			...transcript,
			wordArray: applyTimingModeToWordArray(transcript.wordArray, 'startOnly')
		}));
		updateTimelineFromData(get(TranscriptStore).wordArray, false);
		const p5Instance = get(P5Store);
		p5Instance?.fillAllData?.();
	}

	function setTimelineDuration(value: number) {
		TimelineStore.update((timeline) => {
			timeline.currTime = 0;
			timeline.startTime = 0;
			timeline.endTime = value;
			timeline.leftMarker = 0;
			timeline.rightMarker = value;
			return timeline;
		});
	}
</script>

<div class="settings-panel">
	<!-- General group  -  app-wide settings, not tied to a specific transcript. -->
	<div class="settings-panel__group">
		<div class="settings-panel__group-header">
			<p class="settings-panel__group-title">General</p>
		</div>

		<!-- Appearance -->
		<section class="settings-panel__section">
			<p class="settings-panel__section-label">Appearance</p>
			<select
				class="settings-panel__input"
				aria-label="Theme"
				value={$themeChoice}
				onchange={(e) => selectTheme(e.currentTarget.value as ThemeChoice)}
			>
				<option value="light">Light</option>
				<option value="dark">Dark</option>
				<option value="system">System</option>
			</select>
			<p class="settings-panel__hint">System follows your OS preference; Light and Dark persist across reloads.</p>

			<p class="settings-panel__sub-label">Speaker colors</p>
			<select
				class="settings-panel__input"
				aria-label="Speaker color palette"
				value={$speakerPalette}
				onchange={(e) => selectSpeakerPalette(e.currentTarget.value as SpeakerPaletteChoice)}
			>
				{#each SPEAKER_PALETTE_ENTRIES as [key, palette] (key)}
					<option value={key}>{palette.label}</option>
				{/each}
			</select>
			<div class="settings-panel__swatch-preview" aria-hidden="true">
				{#each SPEAKER_PALETTES[$speakerPalette].colors as color (color)}
					<span class="settings-panel__preview-swatch" style:background={color}></span>
				{/each}
			</div>
			<p class="settings-panel__hint">Sets default colors for new speakers and re-colors existing ones.</p>
		</section>

		<!-- Display & playback  -  merged: viz scaling + video snippet preview. -->
		<section class="settings-panel__section">
			<p class="settings-panel__section-label">Display &amp; playback</p>
			<p class="settings-panel__sub-label" id="scale-mode-label">Scale visualizations to</p>
			<div class="settings-panel__radio-group" role="radiogroup" aria-labelledby="scale-mode-label">
				{#each SCALE_MODES as mode (mode.value)}
					<label class="settings-panel__radio-row" title={mode.hint}>
						<input
							type="radio"
							name="scaleMode"
							checked={scaleMode === mode.value}
							disabled={mode.value === 'locked' && !canLock && scaleMode !== 'locked'}
							onchange={() => setScaleMode(mode.value)}
						/>
						<span>
							{#if mode.value === 'locked' && $ScaleLockStore}
								Locked to <strong>{$ScaleLockStore.label}</strong>
							{:else}
								{mode.label}
							{/if}
						</span>
					</label>
				{/each}
			</div>
			<p class="settings-panel__hint">{SCALE_MODES.find((mode) => mode.value === scaleMode)?.hint}</p>
			{#if $ScaleLockStore && $ScaleLockStore.transcript.wordArray !== $TranscriptStore.wordArray && canLock}
				<button type="button" class="te-btn te-btn--sm settings-panel__relock" onclick={lockScales}>Lock to this transcript instead</button>
			{/if}

			<label class="settings-panel__slider-label">
				<span>Turn preview: {$AppSettingsStore.snippetDurationSeconds}s</span>
				<p class="settings-panel__hint">When clicking a speaker in the distribution diagram, plays this duration from each turn.</p>
				<input
					type="range"
					min="1"
					max="5"
					step="1"
					value={$AppSettingsStore.snippetDurationSeconds}
					class="settings-panel__slider"
					oninput={(e) => setAppSettingsField('snippetDurationSeconds', parseInt((e.target as HTMLInputElement).value))}
				/>
			</label>
		</section>
	</div>

	<!-- Transcript group  -  scoped to the loaded transcript; resets per file. -->
	<div class="settings-panel__group">
		<div class="settings-panel__group-header">
			<p class="settings-panel__group-title">Transcript</p>
			<p class="settings-panel__hint">These apply to the currently loaded transcript.</p>
		</div>

		<!-- Timeline Duration -->
		<section class="settings-panel__section">
			<p class="settings-panel__section-label">
				{$TranscriptStore.timingMode === 'untimed' ? 'Total Words' : 'Timeline Duration'}
			</p>
			{#if $ScaleLockStore}
				<p class="settings-panel__hint">Set by the scale lock. Switch scaling to another option to change it.</p>
			{/if}
			{#if $TranscriptStore.timingMode === 'untimed'}
				<p class="settings-panel__hint">Total word count for the timeline range</p>
				<input
					type="text"
					class="settings-panel__input"
					value={Math.round($TimelineStore.endTime)}
					disabled={!!$ScaleLockStore}
					placeholder="e.g. 500"
					onchange={(e) => {
						const input = e.target as HTMLInputElement;
						const val = parseInt(input.value);
						if (!isNaN(val) && val > 0) setTimelineDuration(val);
						input.value = String(Math.round($TimelineStore.endTime));
					}}
				/>
			{:else}
				<p class="settings-panel__hint">Enter as seconds, MM:SS, or HH:MM:SS</p>
				<input
					type="text"
					class="settings-panel__input"
					value={formatTimeAuto($TimelineStore.endTime)}
					disabled={!!$ScaleLockStore}
					placeholder="e.g. 90, 1:30, or 0:01:30"
					onchange={(e) => {
						const input = e.target as HTMLInputElement;
						const seconds = toSeconds(input.value);
						if (seconds !== null && seconds > 0) setTimelineDuration(seconds);
						input.value = formatTimeAuto($TimelineStore.endTime);
					}}
				/>
			{/if}
		</section>

		<!-- Start-Only Mode Settings -->
		{#if $TranscriptStore.timingMode === 'startOnly'}
			<section class="settings-panel__section">
				<p class="settings-panel__section-label">Turn End Time Calculation</p>
				<p class="settings-panel__hint">For transcripts with only start times</p>
				<label class="settings-panel__radio-row">
					<input
						type="radio"
						name="endTimeCalculation"
						checked={!$AppSettingsStore.preserveGapsBetweenTurns}
						onchange={() => {
							setAppSettingsField('preserveGapsBetweenTurns', false);
							recalculateStartOnlyEndTimes();
						}}
					/>
					<span>Fill to next turn <span class="settings-panel__sub">(no gaps)</span></span>
				</label>
				<label class="settings-panel__radio-row">
					<input
						type="radio"
						name="endTimeCalculation"
						checked={$AppSettingsStore.preserveGapsBetweenTurns}
						onchange={() => {
							setAppSettingsField('preserveGapsBetweenTurns', true);
							recalculateStartOnlyEndTimes();
						}}
					/>
					<span>Estimate from speech rate <span class="settings-panel__sub">(preserves silence)</span></span>
				</label>
				<label class="settings-panel__slider-label">
					<span>Speech rate: {$AppSettingsStore.speechRateWordsPerSecond} words/sec</span>
					<input
						type="range"
						min="1"
						max="6"
						step="0.5"
						value={$AppSettingsStore.speechRateWordsPerSecond}
						class="settings-panel__slider"
						oninput={(e) => {
							setAppSettingsField('speechRateWordsPerSecond', parseFloat((e.target as HTMLInputElement).value));
							recalculateStartOnlyEndTimes();
						}}
					/>
				</label>
			</section>
		{/if}
	</div>
</div>

<style>
	.settings-panel {
		display: flex;
		flex-direction: column;
		padding: var(--te-sp-3);
		gap: 18px;
		font: var(--te-font-body) / var(--te-leading) var(--te-font-stack);
		color: var(--te-fg);
	}

	/* Two scope groups: General (app-wide) and Transcript (per-file). The
	   second group is set off by a divider rule so the scope shift reads. */
	.settings-panel__group {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.settings-panel__group + .settings-panel__group {
		border-top: 1px solid var(--te-border);
		padding-top: 18px;
	}

	.settings-panel__group-header {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.settings-panel__group-title {
		margin: 0;
		font-size: var(--te-font-body);
		font-weight: 600;
		color: var(--te-fg);
	}

	.settings-panel__section {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.settings-panel__section-label {
		font-size: var(--te-font-label);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		font-weight: 600;
		color: var(--te-fg-muted);
		margin: 0;
	}

	.settings-panel__hint {
		margin: 0;
		font-size: var(--te-font-small);
		color: var(--te-fg-muted);
	}

	.settings-panel__sub {
		color: var(--te-fg-muted);
		font-size: var(--te-font-small);
	}

	.settings-panel__sub-label {
		margin: 4px 0 0;
		font-size: var(--te-font-small);
		font-weight: 600;
		color: var(--te-fg);
	}

	.settings-panel__swatch-preview {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		width: 100%;
		margin-top: 2px;
	}

	.settings-panel__preview-swatch {
		width: 16px;
		height: 16px;
		border-radius: var(--te-radius);
		border: 1px solid var(--te-border);
	}

	.settings-panel__input {
		width: 100%;
		padding: 6px 10px;
		border: 1px solid var(--te-border);
		border-radius: var(--te-radius);
		background: var(--te-bg);
		font: inherit;
		color: var(--te-fg);
	}

	.settings-panel__input:focus-visible {
		outline: 2px solid var(--te-focus-ring);
		outline-offset: 1px;
		border-color: var(--te-accent);
	}

	.settings-panel__relock {
		align-self: flex-start;
	}

	/* Stacks the scale-mode radios like the section's other radio rows. */
	.settings-panel__radio-group {
		display: flex;
		flex-direction: column;
	}

	.settings-panel__radio-row {
		display: inline-flex;
		align-items: center;
		gap: var(--te-sp-2);
		cursor: pointer;
		padding: 3px 2px;
	}

	.settings-panel__radio-row input {
		width: 15px;
		height: 15px;
		cursor: pointer;
	}

	.settings-panel__slider-label {
		display: flex;
		flex-direction: column;
		gap: var(--te-sp-1);
		padding: 3px 0;
	}

	.settings-panel__slider {
		width: 100%;
	}
</style>

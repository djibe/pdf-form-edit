<script lang="ts">
	import { CREATABLE_TYPES, FIELD_TYPE_LABELS, type FieldType } from '#lib/pdf/types';
	import type { Editor } from '#lib/model/editor.svelte';

	let {
		editor,
		zoom,
		tool,
		busy,
		fileName,
		onzoom,
		onfit,
		onpick,
		onsave,
		ontool
	}: {
		editor: Editor;
		zoom: number;
		tool: FieldType | null;
		busy: boolean;
		fileName: string;
		onzoom: (zoom: number) => void;
		onfit: () => void;
		onpick: () => void;
		onsave: () => void;
		ontool: (type: FieldType | null) => void;
	} = $props();

	let menuOpen = $state(false);

	const zoomPercent = $derived(`${Math.round(zoom * 100)}%`);
</script>

<header class="toolbar">
	<div class="brand">
		<span class="brand-mark">PDF</span>
		<span class="brand-name">Form Editor</span>
	</div>

	<div class="group">
		<button class="btn" onclick={onpick} disabled={busy}>Open</button>
		<button class="btn primary" onclick={onsave} disabled={busy || editor.fieldCount === 0}>
			{busy ? 'Working…' : 'Export PDF'}
		</button>
	</div>

	<div class="divider"></div>

	<div class="group">
		<button
			class="btn icon"
			title="Undo (Ctrl+Z)"
			aria-label="Undo"
			onclick={() => editor.undo()}
			disabled={!editor.canUndo}
		>
			↶
		</button>
		<button
			class="btn icon"
			title="Redo (Ctrl+Shift+Z)"
			aria-label="Redo"
			onclick={() => editor.redo()}
			disabled={!editor.canRedo}
		>
			↷
		</button>
	</div>

	<div class="divider"></div>

	<div class="group zoom-group">
		<button
			class="btn icon"
			title="Zoom out"
			aria-label="Zoom out"
			onclick={() => onzoom(Math.max(0.25, Math.round((zoom - 0.1) * 100) / 100))}
			disabled={zoom <= 0.25}
		>
			−
		</button>
		<button class="btn zoom-value" title="Fit to width" onclick={onfit}>{zoomPercent}</button>
		<button
			class="btn icon"
			title="Zoom in"
			aria-label="Zoom in"
			onclick={() => onzoom(Math.min(4, Math.round((zoom + 0.1) * 100) / 100))}
			disabled={zoom >= 4}
		>
			+
		</button>
	</div>

	<div class="divider"></div>

	<div class="group">
		<details class="menu" bind:open={menuOpen}>
			<summary class="btn" class:active={Boolean(tool)}>+ Add field</summary>
			<div class="menu-items">
				{#each CREATABLE_TYPES as type (type)}
					<button
						class="menu-item"
						onclick={() => {
							ontool(type);
							menuOpen = false;
						}}
					>
						<span class="type-glyph" data-type={type}></span>
						{FIELD_TYPE_LABELS[type]}
					</button>
				{/each}
			</div>
		</details>
	</div>

	<div class="spacer"></div>

	<div class="doc-meta">
		<span class="doc-name" title={fileName}>{fileName || 'No document'}</span>
		<span class="doc-count">{editor.fieldCount} field{editor.fieldCount === 1 ? '' : 's'}</span>
	</div>
</header>

{#if tool}
	<div class="tool-hint">
		Click and drag on a page to place a <strong>{FIELD_TYPE_LABELS[tool].toLowerCase()}</strong>.
		Press <kbd>Esc</kbd> to cancel.
		<button class="link" onclick={() => ontool(null)}>Cancel</button>
	</div>
{/if}

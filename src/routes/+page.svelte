<script lang="ts">
	import { tick } from 'svelte';
	import Toolbar from '#lib/components/Toolbar.svelte';
	import Dropzone from '#lib/components/Dropzone.svelte';
	import PageView from '#lib/components/PageView.svelte';
	import Inspector from '#lib/components/Inspector.svelte';
	import { Editor } from '#lib/model/editor.svelte';
	import { destroyPdf, loadPdf, type LoadedPdf } from '#lib/pdf/document';
	import type { FieldType, Rect } from '#lib/pdf/types';

	type Message = { kind: 'info' | 'warn' | 'error'; text: string };

	const editor = new Editor();

	let pdf = $state<LoadedPdf | null>(null);
	let originalBytes = $state<Uint8Array | null>(null);
	let fileName = $state('');
	let zoom = $state(1);
	let fitMode = $state(true);
	let tool = $state<FieldType | null>(null);
	let busy = $state(false);
	let message = $state<Message | null>(null);
	let dragging = $state(false);
	let pagesEl = $state<HTMLDivElement>();
	let fileInput = $state<HTMLInputElement>();

	function openPicker() {
		fileInput?.click();
	}

	async function onFileInput(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (file) await openFile(file);
	}

	async function openFile(file: File) {
		if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
			message = { kind: 'error', text: 'That file is not a PDF.' };
			return;
		}
		const bytes = new Uint8Array(await file.arrayBuffer());
		await openBytes(bytes, file.name);
	}

	async function openBytes(bytes: Uint8Array, name: string) {
		busy = true;
		message = null;
		tool = null;
		try {
			const { extractFields } = await import('#lib/pdf/extract');
			const loaded = await loadPdf(bytes);
			const extracted = await extractFields(bytes);

			await destroyPdf(pdf);
			pdf = loaded;
			originalBytes = bytes;
			fileName = name.replace(/\.pdf$/i, '') || 'document';
			editor.load(loaded.pages, extracted.fields);

			await tick();
			fitToWidth();

			const notices: string[] = [];
			if (extracted.encrypted) {
				notices.push(
					'This PDF is encrypted. Fields can be inspected and edited, but the export may be rejected by some viewers.'
				);
			}
			notices.push(...extracted.warnings);
			if (notices.length) message = { kind: 'warn', text: notices.join('\n') };
		} catch (error) {
			await destroyLoaded();
			pdf = null;
			originalBytes = null;
			editor.clear();
			message = { kind: 'error', text: readableError(error) };
		} finally {
			busy = false;
		}
	}

	async function destroyLoaded() {
		const current = pdf;
		pdf = null;
		if (!current) return;
		await destroyPdf(current);
	}

	async function loadSample() {
		busy = true;
		message = null;
		try {
			const response = await fetch('sample-form.pdf');
			if (!response.ok) {
				throw new Error(
					`The sample form is missing (HTTP ${response.status}). Run "npm run sample" to generate it.`
				);
			}
			await openBytes(new Uint8Array(await response.arrayBuffer()), 'sample-form.pdf');
		} catch (error) {
			message = { kind: 'error', text: readableError(error) };
		} finally {
			busy = false;
		}
	}

	function fitToWidth() {
		const page = pdf?.pages[0];
		const container = pagesEl;
		if (!page || !container) return;
		const rotated = page.rotation % 180 !== 0;
		const width = rotated ? page.box.height : page.box.width;
		const available = container.clientWidth - 64;
		if (available <= 0) return;
		zoom = clampZoom(available / width);
		fitMode = true;
	}

	function clampZoom(value: number): number {
		return Math.round(Math.min(4, Math.max(0.25, value)) * 100) / 100;
	}

	function setZoom(value: number) {
		zoom = clampZoom(value);
		fitMode = false;
	}

	function setTool(type: FieldType | null) {
		tool = type === tool ? null : type;
		if (tool) editor.select(null);
	}

	function createField(type: FieldType, pageIndex: number, rect: Rect) {
		editor.addField(type, pageIndex, rect);
		tool = null;
	}

	async function save() {
		if (!originalBytes) return;
		busy = true;
		message = null;
		try {
			const { applyModel } = await import('#lib/pdf/apply');
			const result = await applyModel(originalBytes, editor.doc);
			download(result.bytes, `${fileName || 'document'}-edited.pdf`);
			message = result.warnings.length
				? { kind: 'warn', text: `Exported with warnings:\n${result.warnings.join('\n')}` }
				: { kind: 'info', text: 'PDF exported. Your original file is untouched.' };
		} catch (error) {
			message = { kind: 'error', text: `Export failed: ${readableError(error)}` };
		} finally {
			busy = false;
		}
	}

	function download(bytes: Uint8Array, name: string) {
		const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
		const url = URL.createObjectURL(blob);
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = name;
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		setTimeout(() => URL.revokeObjectURL(url), 5000);
	}

	function readableError(error: unknown): string {
		const text = error instanceof Error ? error.message : String(error);
		if (/password|encrypted/i.test(text)) {
			return 'This PDF is password-protected. Remove the password and try again.';
		}
		if (/Invalid PDF|InvalidPDF|Unable to load/i.test(text)) {
			return 'That file is not a valid PDF.';
		}
		return text;
	}

	function hasFiles(event: DragEvent): boolean {
		return Array.from(event.dataTransfer?.types ?? []).includes('Files');
	}

	function onDragOver(event: DragEvent) {
		if (!hasFiles(event)) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
		dragging = true;
	}

	function onDragLeave(event: DragEvent) {
		if (event.relatedTarget === null) dragging = false;
	}

	function onDrop(event: DragEvent) {
		if (!hasFiles(event)) return;
		event.preventDefault();
		dragging = false;
		const file = event.dataTransfer?.files?.[0];
		if (file) void openFile(file);
	}

	function onKeyDown(event: KeyboardEvent) {
		const target = event.target as HTMLElement | null;
		const inEditor = Boolean(
			target?.closest('input, textarea, select, [contenteditable="true"]')
		);
		const mod = event.ctrlKey || event.metaKey;

		if (mod && event.key.toLowerCase() === 's') {
			event.preventDefault();
			void save();
			return;
		}
		if (inEditor) return;

		if (mod && event.key.toLowerCase() === 'z') {
			event.preventDefault();
			if (event.shiftKey) editor.redo();
			else editor.undo();
			return;
		}
		if (mod && event.key.toLowerCase() === 'y') {
			event.preventDefault();
			editor.redo();
			return;
		}
		if (event.key === 'Escape') {
			tool = null;
			editor.select(null);
			return;
		}
		if (event.key === 'Delete' || event.key === 'Backspace') {
			const selection = editor.selection;
			if (!selection) return;
			event.preventDefault();
			if (selection.widgetId) editor.removeWidget(selection.fieldId, selection.widgetId);
			else editor.removeField(selection.fieldId);
		}
	}
</script>

<svelte:window
	onkeydown={onKeyDown}
	ondragover={onDragOver}
	ondragleave={onDragLeave}
	ondrop={onDrop}
	onresize={() => fitMode && fitToWidth()}
/>

<input
	bind:this={fileInput}
	type="file"
	accept="application/pdf,.pdf"
	hidden
	onchange={onFileInput}
/>

{#if !pdf}
	<Dropzone
		{busy}
		{dragging}
		error={message?.kind === 'error' ? message.text : null}
		onpick={openPicker}
		onsample={loadSample}
	/>
{:else}
	<div class="app">
		<Toolbar
			{editor}
			{zoom}
			{tool}
			{busy}
			{fileName}
			onzoom={setZoom}
			onfit={fitToWidth}
			onpick={openPicker}
			onsave={save}
			ontool={setTool}
		/>

		<main class="workspace">
			<div class="pages" bind:this={pagesEl}>
				{#each pdf.pages as page (page.index)}
					<PageView {pdf} {page} {zoom} {editor} {tool} oncreate={createField} />
				{/each}
			</div>

			<Inspector {editor} />
		</main>
	</div>
{/if}

{#if message && pdf}
	<div
		class="toast"
		class:warn={message.kind === 'warn'}
		class:error={message.kind === 'error'}
		role="status"
	>
		<p>{message.text}</p>
		<button onclick={() => (message = null)}>Dismiss</button>
	</div>
{/if}

<script lang="ts">
	import type { PageViewport } from 'pdfjs-dist';
	import { boxToPdfRect, clampRect, cssDeltaToPdf, pdfRectToBox, type Box } from '#lib/pdf/coords';
	import type { FieldModel, WidgetModel } from '#lib/pdf/types';
	import type { Editor } from '#lib/model/editor.svelte';

	type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
	type GestureMode = 'move' | Handle;

	const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

	let {
		field,
		widget,
		viewport,
		editor
	}: {
		field: FieldModel;
		widget: WidgetModel;
		viewport: PageViewport;
		editor: Editor;
	} = $props();

	let element = $state<HTMLDivElement>();
	let preview = $state<Box | null>(null);
	let gesture: { mode: GestureMode; x: number; y: number; box: Box } | null = null;

	const base = $derived(pdfRectToBox(widget.rect, viewport));
	const shown = $derived(preview ?? base);
	const selected = $derived(
		editor.selection?.fieldId === field.id && editor.selection?.widgetId === widget.id
	);
	const minSize = $derived(Math.max(6 * viewport.scale, 4));
	const previewBorderWidth = $derived((widget.borderWidth ?? 0) * viewport.scale);
	const previewBorder = $derived(
		previewBorderWidth > 0
			? `${previewBorderWidth}px solid ${widget.borderColor ?? '#000000'}`
			: 'none'
	);
	const previewBackground = $derived(widget.backgroundColor ?? 'transparent');
	const summary = $derived.by(() => {
		if (field.type === 'text') return field.value?.trim() ? field.value : 'empty';
		if (field.type === 'checkbox') return field.checked ? 'checked' : 'unchecked';
		if (field.type === 'radio') return field.value ?? 'no selection';
		if (field.type === 'dropdown' || field.type === 'optionlist') {
			return field.selected?.length ? field.selected.join(', ') : 'no selection';
		}
		return '';
	});

	function clamp(value: number, min: number, max: number): number {
		return Math.min(Math.max(value, min), Math.max(min, max));
	}

	function onPointerDown(event: PointerEvent) {
		if (event.button !== 0) return;
		event.preventDefault();
		event.stopPropagation();

		editor.selectWidget(field.id, widget.id);
		element?.focus({ preventScroll: true });

		const handle = (event.target as HTMLElement | null)?.dataset.handle as Handle | undefined;
		gesture = { mode: handle ?? 'move', x: event.clientX, y: event.clientY, box: base };
		preview = base;
		element?.setPointerCapture(event.pointerId);
	}

	function onPointerMove(event: PointerEvent) {
		if (!gesture) return;
		const dx = event.clientX - gesture.x;
		const dy = event.clientY - gesture.y;
		preview = computeBox(gesture, dx, dy, event.shiftKey);
	}

	function onPointerUp(event: PointerEvent) {
		if (!gesture) return;
		const box = preview ?? base;
		gesture = null;
		preview = null;
		if (element?.hasPointerCapture(event.pointerId)) {
			element.releasePointerCapture(event.pointerId);
		}
		const rect = clampRect(boxToPdfRect(box, viewport), editor.pageBounds(widget.pageIndex));
		editor.moveWidget(field.id, widget.id, rect, `gesture:${widget.id}:${Date.now()}`);
	}

	function onPointerCancel(event: PointerEvent) {
		gesture = null;
		preview = null;
		if (element?.hasPointerCapture(event.pointerId)) {
			element.releasePointerCapture(event.pointerId);
		}
	}

	function computeBox(
		state: { mode: GestureMode; box: Box },
		dx: number,
		dy: number,
		lockAxis: boolean
	): Box {
		const start = state.box;
		let { left, top, width, height } = start;
		const maxWidth = viewport.width;
		const maxHeight = viewport.height;

		if (state.mode === 'move') {
			if (lockAxis) {
				if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
				else dx = 0;
			}
			left = clamp(start.left + dx, 0, maxWidth - width);
			top = clamp(start.top + dy, 0, maxHeight - height);
			return { left, top, width, height };
		}

		const right = start.left + start.width;
		const bottom = start.top + start.height;

		if (state.mode.includes('w')) {
			left = clamp(start.left + dx, 0, right - minSize);
			width = right - left;
		}
		if (state.mode.includes('e')) {
			width = clamp(start.width + dx, minSize, maxWidth - left);
		}
		if (state.mode.includes('n')) {
			top = clamp(start.top + dy, 0, bottom - minSize);
			height = bottom - top;
		}
		if (state.mode.includes('s')) {
			height = clamp(start.height + dy, minSize, maxHeight - top);
		}

		return { left, top, width, height };
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.key === 'Delete' || event.key === 'Backspace') {
			event.preventDefault();
			event.stopPropagation();
			editor.removeWidget(field.id, widget.id);
			return;
		}

		const directions: Record<string, [number, number]> = {
			ArrowLeft: [-1, 0],
			ArrowRight: [1, 0],
			ArrowUp: [0, -1],
			ArrowDown: [0, 1]
		};
		const direction = directions[event.key];
		if (!direction) return;

		event.preventDefault();
		event.stopPropagation();
		const points = event.shiftKey ? 10 : 1;
		const pixels = points * viewport.scale;
		const delta = cssDeltaToPdf(direction[0] * pixels, direction[1] * pixels, viewport);
		editor.moveWidget(
			field.id,
			widget.id,
			{
				...widget.rect,
				x: widget.rect.x + delta.dx,
				y: widget.rect.y + delta.dy
			},
			`nudge:${widget.id}:${Date.now()}`
		);
	}
</script>

<div
	bind:this={element}
	class="field-box"
	class:selected
	class:unsupported={!field.supported}
	style:left="{shown.left}px"
	style:top="{shown.top}px"
	style:width="{shown.width}px"
	style:height="{shown.height}px"
	style:z-index={selected ? 10 : 1}
	role="button"
	tabindex="0"
	aria-label="{field.name} ({field.type})"
	aria-pressed={selected}
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={onPointerCancel}
	onkeydown={onKeyDown}
>
	<div class="field-style-fill" style:background-color={previewBackground}></div>
	<div class="field-style-border" style:border={previewBorder}></div>
	<div class="field-content" style:text-align={field.alignment ?? 'left'}>
		{#if !field.originalName}
			<span class="new-field-label">{field.name}</span>
		{/if}
	</div>

	{#if selected}
		<div class="field-badge">
			<span class="badge-name">{field.name}</span>
			{#if summary}
				<span class="badge-value">{summary}</span>
			{/if}
			{#if !field.supported}<span class="badge-lock">read-only</span>{/if}
		</div>
		{#each HANDLES as handle (handle)}
			<span class="handle handle-{handle}" data-handle={handle}></span>
		{/each}
	{/if}
</div>

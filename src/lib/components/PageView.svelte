<script lang="ts">
	import type { PDFPageProxy, PageViewport, RenderTask } from 'pdfjs-dist';
	import type { LoadedPdf } from '#lib/pdf/document';
	import { startPageRender } from '#lib/pdf/document';
	import { boxToPdfRect, clampRect, type Box } from '#lib/pdf/coords';
	import { defaultSize } from '#lib/model/fields';
	import type { Editor } from '#lib/model/editor.svelte';
	import type { FieldType, PageInfo, Rect } from '#lib/pdf/types';
	import FieldBox from './FieldBox.svelte';

	let {
		pdf,
		page,
		zoom,
		editor,
		tool,
		oncreate
	}: {
		pdf: LoadedPdf;
		page: PageInfo;
		zoom: number;
		editor: Editor;
		tool: FieldType | null;
		oncreate: (type: FieldType, pageIndex: number, rect: Rect) => void;
	} = $props();

	let host = $state<HTMLDivElement>();
	let overlay = $state<HTMLDivElement>();
	let canvas = $state<HTMLCanvasElement>();
	let pageProxy = $state<PDFPageProxy | null>(null);
	let viewport = $state<PageViewport | null>(null);
	let visible = $state(false);
	let rendering = $state(true);
	let failed = $state(false);
	let drawBox = $state<Box | null>(null);

	let drawStart: { x: number; y: number } | null = null;
	let renderTask: RenderTask | null = null;
	let renderToken = 0;

	const placeholder = $derived.by(() => {
		const rotated = page.rotation % 180 !== 0;
		return {
			width: (rotated ? page.box.height : page.box.width) * zoom,
			height: (rotated ? page.box.width : page.box.height) * zoom
		};
	});

	$effect(() => {
		const source = pdf;
		const index = page.index;
		let disposed = false;
		pageProxy = null;

		source.doc
			.getPage(index + 1)
			.then((proxy) => {
				if (!disposed) pageProxy = proxy;
			})
			.catch(() => {
				if (!disposed) failed = true;
			});

		return () => {
			disposed = true;
		};
	});

	$effect(() => {
		const el = host;
		if (!el) return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					visible = true;
					observer.disconnect();
				}
			},
			{ rootMargin: '900px 0px' }
		);
		observer.observe(el);
		return () => observer.disconnect();
	});

	$effect(() => {
		const proxy = pageProxy;
		const el = canvas;
		const scale = zoom;
		if (!proxy || !el || !visible) return;

		const token = ++renderToken;
		renderTask?.cancel();
		rendering = true;
		failed = false;

		try {
			const started = startPageRender(proxy, el, scale);
			renderTask = started.task;
			viewport = started.viewport;
			started.task.promise
				.then(() => {
					if (token === renderToken) rendering = false;
				})
				.catch((error: unknown) => {
					if (token !== renderToken) return;
					rendering = false;
					if (!isCancellation(error)) failed = true;
				});
		} catch {
			rendering = false;
			failed = true;
		}

		return () => {
			renderTask?.cancel();
		};
	});

	function isCancellation(error: unknown): boolean {
		return (
			typeof error === 'object' &&
			error !== null &&
			'name' in error &&
			(error as { name?: string }).name === 'RenderingCancelledException'
		);
	}

	function localPoint(event: PointerEvent): { x: number; y: number } {
		const rect = overlay?.getBoundingClientRect();
		return {
			x: event.clientX - (rect?.left ?? 0),
			y: event.clientY - (rect?.top ?? 0)
		};
	}

	function onOverlayPointerDown(event: PointerEvent) {
		if (!tool || !viewport || !overlay) {
			editor.select(null);
			return;
		}
		if (event.button !== 0) return;
		event.preventDefault();
		const point = localPoint(event);
		drawStart = point;
		drawBox = { left: point.x, top: point.y, width: 0, height: 0 };
		overlay.setPointerCapture(event.pointerId);
	}

	function onOverlayPointerMove(event: PointerEvent) {
		if (!drawStart) return;
		const point = localPoint(event);
		drawBox = {
			left: Math.min(point.x, drawStart.x),
			top: Math.min(point.y, drawStart.y),
			width: Math.abs(point.x - drawStart.x),
			height: Math.abs(point.y - drawStart.y)
		};
	}

	function onOverlayPointerUp(event: PointerEvent) {
		const start = drawStart;
		const box = drawBox;
		const activeTool = tool;
		drawStart = null;
		drawBox = null;
		if (overlay?.hasPointerCapture(event.pointerId)) {
			overlay.releasePointerCapture(event.pointerId);
		}
		if (!start || !box || !viewport || !activeTool) return;

		const fallback = defaultSize(activeTool);
		const width = box.width < 4 ? fallback.width * viewport.scale : box.width;
		const height = box.height < 4 ? fallback.height * viewport.scale : box.height;
		const cssBox: Box = { left: box.left, top: box.top, width, height };
		const rect = clampRect(boxToPdfRect(cssBox, viewport), editor.pageBounds(page.index));
		oncreate(activeTool, page.index, rect);
	}

	function onOverlayPointerCancel(event: PointerEvent) {
		drawStart = null;
		drawBox = null;
		if (overlay?.hasPointerCapture(event.pointerId)) {
			overlay.releasePointerCapture(event.pointerId);
		}
	}
</script>

<div class="page" bind:this={host}>
	<div
		class="sheet"
		style:width="{viewport?.width ?? placeholder.width}px"
		style:height="{viewport?.height ?? placeholder.height}px"
	>
		<canvas bind:this={canvas}></canvas>

		{#if viewport}
			<div
				bind:this={overlay}
				class="overlay"
				class:drawing={Boolean(tool)}
				style:width="{viewport.width}px"
				style:height="{viewport.height}px"
				role="presentation"
				onpointerdown={onOverlayPointerDown}
				onpointermove={onOverlayPointerMove}
				onpointerup={onOverlayPointerUp}
				onpointercancel={onOverlayPointerCancel}
			>
				{#each editor.widgetsOnPage(page.index) as item (item.field.id + ':' + item.widget.id)}
					<FieldBox field={item.field} widget={item.widget} {viewport} {editor} />
				{/each}

				{#if drawBox}
					<div
						class="draw-box"
						style:left="{drawBox.left}px"
						style:top="{drawBox.top}px"
						style:width="{drawBox.width}px"
						style:height="{drawBox.height}px"
					></div>
				{/if}
			</div>
		{/if}

		{#if rendering && visible}
			<div class="page-status">Rendering…</div>
		{/if}
		{#if failed}
			<div class="page-status error">This page could not be rendered.</div>
		{/if}
	</div>
	<div class="page-label">Page {page.index + 1}</div>
</div>

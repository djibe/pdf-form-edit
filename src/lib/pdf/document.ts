import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy, PageViewport, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { normalizeRect } from './coords';
import type { PageInfo } from './types';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface LoadedPdf {
	doc: PDFDocumentProxy;
	loadingTask: pdfjs.PDFDocumentLoadingTask;
	pages: PageInfo[];
}

/**
 * Load a PDF for display. `bytes` is copied because pdf.js may transfer the
 * underlying buffer to its worker, and we still need the original for export.
 */
export async function loadPdf(bytes: Uint8Array): Promise<LoadedPdf> {
	const task = pdfjs.getDocument({
		data: bytes.slice(),
		useSystemFonts: true
	});
	const doc = await task.promise;

	const pages: PageInfo[] = [];
	for (let i = 1; i <= doc.numPages; i += 1) {
		const page = await doc.getPage(i);
		const [x1, y1, x2, y2] = page.view;
		pages.push({
			index: i - 1,
			box: normalizeRect({ x: x1, y: y1, width: x2 - x1, height: y2 - y1 }),
			rotation: ((page.rotate % 360) + 360) % 360
		});
	}

	return { doc, loadingTask: task, pages };
}

export interface PageRender {
	/** Viewport in CSS pixels: use it for all overlay coordinate conversions. */
	viewport: PageViewport;
	task: RenderTask;
}

/**
 * Start rendering a page. Callers must cancel the previous task on the same
 * canvas before starting a new one (pdf.js rejects concurrent renders).
 */
export function startPageRender(
	page: PDFPageProxy,
	canvas: HTMLCanvasElement,
	zoom: number
): PageRender {
	const dpr = Math.min(window.devicePixelRatio || 1, 2);
	const viewport = page.getViewport({ scale: zoom });
	const renderViewport = page.getViewport({ scale: zoom * dpr });

	canvas.width = Math.max(1, Math.floor(renderViewport.width));
	canvas.height = Math.max(1, Math.floor(renderViewport.height));
	canvas.style.width = `${viewport.width}px`;
	canvas.style.height = `${viewport.height}px`;

	const canvasContext = canvas.getContext('2d', { alpha: false });
	if (!canvasContext) throw new Error('Canvas 2D is not available in this browser.');

	canvasContext.save();
	canvasContext.fillStyle = '#ffffff';
	canvasContext.fillRect(0, 0, canvas.width, canvas.height);
	canvasContext.restore();

	const task = page.render({ canvas, canvasContext, viewport: renderViewport });
	return { viewport, task };
}

export async function destroyPdf(pdf: LoadedPdf | null): Promise<void> {
	if (!pdf) return;
	try {
		await pdf.loadingTask.destroy();
	} catch {
		// Already destroyed: nothing to do.
	}
}

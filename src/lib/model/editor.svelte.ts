import { clampRect } from '../pdf/coords';
import type { DocState, FieldModel, FieldType, PageInfo, Rect, WidgetStyle } from '../pdf/types';
import {
	createFieldModel,
	duplicateFieldModel,
	fieldValueSignature,
	newId,
	nextRadioOptionName,
	nextRadioWidgetRect,
	uniqueName
} from './fields';

const HISTORY_LIMIT = 60;

export interface Selection {
	fieldId: string;
	widgetId: string | null;
}

/**
 * Reactive document model. Snapshots of the whole state are cheap because the
 * model is plain data, which makes undo/redo a simple pair of stacks.
 */
export class Editor {
	doc = $state.raw<DocState>({ pages: [], fields: [] });
	selection = $state<Selection | null>(null);
	canUndo = $state(false);
	canRedo = $state(false);

	#past: DocState[] = [];
	#future: DocState[] = [];
	#lastKey = '';
	#lastAt = 0;
	/** Value each field had when the PDF was loaded, so the overlay can tell what changed. */
	#originalValues = new Map<string, string>();

	load(pages: PageInfo[], fields: FieldModel[]): void {
		this.#past = [];
		this.#future = [];
		this.#lastKey = '';
		this.selection = null;
		this.#originalValues = new Map(
			fields.map((field) => [field.id, fieldValueSignature(field)])
		);
		this.doc = { pages, fields };
		this.#syncFlags();
	}

	clear(): void {
		this.load([], []);
	}

	get selectedField(): FieldModel | null {
		if (!this.selection) return null;
		return this.doc.fields.find((field) => field.id === this.selection?.fieldId) ?? null;
	}

	get selectedWidget() {
		const field = this.selectedField;
		if (!field || !this.selection?.widgetId) return null;
		return field.widgets.find((widget) => widget.id === this.selection?.widgetId) ?? null;
	}

	get fieldCount(): number {
		return this.doc.fields.length;
	}

	pageBounds(pageIndex: number): Rect {
		const page = this.doc.pages[pageIndex];
		return page ? page.box : { x: 0, y: 0, width: 612, height: 792 };
	}

	/**
	 * True when a field's value differs from the one in the source PDF (or the
	 * field was created in the editor). The page overlay previews only those.
	 */
	valueChanged(field: FieldModel): boolean {
		return this.#originalValues.get(field.id) !== fieldValueSignature(field);
	}

	widgetsOnPage(pageIndex: number): Array<{ field: FieldModel; widget: FieldModel['widgets'][number] }> {
		const result: Array<{ field: FieldModel; widget: FieldModel['widgets'][number] }> = [];
		for (const field of this.doc.fields) {
			for (const widget of field.widgets) {
				if (widget.pageIndex === pageIndex) result.push({ field, widget });
			}
		}
		return result;
	}

	select(fieldId: string | null, widgetId: string | null = null): void {
		if (!fieldId) {
			this.selection = null;
			return;
		}
		this.selection = { fieldId, widgetId };
	}

	selectWidget(fieldId: string, widgetId: string): void {
		this.selection = { fieldId, widgetId };
	}

	addField(type: FieldType, pageIndex: number, rect: Rect): FieldModel {
		const bounds = this.pageBounds(pageIndex);
		const field = createFieldModel(
			type,
			pageIndex,
			clampRect(rect, bounds),
			this.doc.fields.map((candidate) => candidate.name)
		);
		this.#commit(
			{ ...this.doc, fields: [...this.doc.fields, field] },
			`add:${field.id}`
		);
		this.selection = { fieldId: field.id, widgetId: field.widgets[0]?.id ?? null };
		return field;
	}

	updateField(fieldId: string, patch: Partial<FieldModel>, historyKey?: string): void {
		const next: DocState = {
			...this.doc,
			fields: this.doc.fields.map((field) =>
				field.id === fieldId ? { ...field, ...patch } : field
			)
		};
		this.#commit(next, historyKey ?? `field:${fieldId}`);
	}

	/** Style edits are field-wide: the patch is written to every widget of the field. */
	updateWidgetStyle(fieldId: string, patch: WidgetStyle, historyKey?: string): void {
		const field = this.doc.fields.find((candidate) => candidate.id === fieldId);
		if (!field) return;
		this.updateField(
			fieldId,
			{ widgets: field.widgets.map((widget) => ({ ...widget, ...patch })) },
			historyKey ?? `style:${fieldId}`
		);
	}

	setName(fieldId: string, requested: string): void {
		const field = this.doc.fields.find((candidate) => candidate.id === fieldId);
		if (!field) return;
		const cleaned = requested.trim().replace(/\s+/g, '_') || 'field';
		const others = this.doc.fields
			.filter((candidate) => candidate.id !== fieldId)
			.map((candidate) => candidate.name);
		const name = uniqueName(cleaned, others);
		if (name === field.name) return;
		this.updateField(fieldId, { name }, `rename:${fieldId}`);
	}

	moveWidget(fieldId: string, widgetId: string, rect: Rect, historyKey?: string): void {
		const field = this.doc.fields.find((candidate) => candidate.id === fieldId);
		if (!field) return;
		const widget = field.widgets.find((candidate) => candidate.id === widgetId);
		if (!widget) return;

		const clamped = clampRect(rect, this.pageBounds(widget.pageIndex));
		if (
			Math.abs(clamped.x - widget.rect.x) < 0.01 &&
			Math.abs(clamped.y - widget.rect.y) < 0.01 &&
			Math.abs(clamped.width - widget.rect.width) < 0.01 &&
			Math.abs(clamped.height - widget.rect.height) < 0.01
		) {
			return;
		}

		this.#commit(
			{
				...this.doc,
				fields: this.doc.fields.map((candidate) =>
					candidate.id === fieldId
						? {
								...candidate,
								widgets: candidate.widgets.map((item) =>
									item.id === widgetId ? { ...item, rect: clamped } : item
								)
							}
						: candidate
				)
			},
			historyKey ?? `gesture:${widgetId}`
		);
	}

	removeField(fieldId: string): void {
		this.#commit(
			{ ...this.doc, fields: this.doc.fields.filter((field) => field.id !== fieldId) },
			`remove:${fieldId}`
		);
		this.#pruneSelection();
	}

	removeWidget(fieldId: string, widgetId: string): void {
		const field = this.doc.fields.find((candidate) => candidate.id === fieldId);
		if (!field) return;

		if (field.type === 'radio') {
			const widget = field.widgets.find((candidate) => candidate.id === widgetId);
			if (widget?.option) this.removeOption(fieldId, widget.option);
			return;
		}

		const widgets = field.widgets.filter((widget) => widget.id !== widgetId);
		if (widgets.length === 0) {
			this.removeField(fieldId);
			return;
		}
		this.updateField(fieldId, { widgets }, `remove-widget:${widgetId}`);
		this.#pruneSelection();
	}

	duplicateField(fieldId: string): void {
		const field = this.doc.fields.find((candidate) => candidate.id === fieldId);
		if (!field) return;
		const copy = duplicateFieldModel(
			field,
			this.doc.fields.map((candidate) => candidate.name)
		);
		this.#commit({ ...this.doc, fields: [...this.doc.fields, copy] }, `duplicate:${copy.id}`);
		this.selection = { fieldId: copy.id, widgetId: copy.widgets[0]?.id ?? null };
	}

	addOption(fieldId: string, requested: string): void {
		const field = this.doc.fields.find((candidate) => candidate.id === fieldId);
		if (!field) return;
		const option = requested.trim();
		if (!option) return;

		if (field.type === 'radio') {
			if (field.widgets.some((widget) => widget.option === option)) return;
			const rect = nextRadioWidgetRect(field);
			const pageIndex = field.widgets[field.widgets.length - 1]?.pageIndex ?? 0;
			const widgets = [
				...field.widgets,
				{ id: newId(), pageIndex, rect: clampRect(rect, this.pageBounds(pageIndex)), option }
			];
			this.updateField(
				fieldId,
				{ widgets, options: widgets.map((widget) => widget.option ?? '') },
				`option-add:${fieldId}`
			);
			return;
		}

		const options = field.options ?? [];
		if (options.includes(option)) return;
		this.updateField(fieldId, { options: [...options, option] }, `option-add:${fieldId}`);
	}

	removeOption(fieldId: string, option: string): void {
		const field = this.doc.fields.find((candidate) => candidate.id === fieldId);
		if (!field) return;

		if (field.type === 'radio') {
			if (field.widgets.length <= 1) return;
			const widgets = field.widgets.filter((widget) => widget.option !== option);
			const value = field.value === option ? undefined : field.value;
			this.updateField(
				fieldId,
				{ widgets, options: widgets.map((widget) => widget.option ?? ''), value },
				`option-remove:${fieldId}`
			);
			this.#pruneSelection();
			return;
		}

		const options = (field.options ?? []).filter((candidate) => candidate !== option);
		const selected = (field.selected ?? []).filter((candidate) => candidate !== option);
		this.updateField(fieldId, { options, selected }, `option-remove:${fieldId}`);
	}

	renameOption(fieldId: string, from: string, to: string): void {
		const field = this.doc.fields.find((candidate) => candidate.id === fieldId);
		if (!field || field.type === 'radio') return;
		const next = to.trim();
		if (!next) return;
		const options = (field.options ?? []).map((option) => (option === from ? next : option));
		const selected = (field.selected ?? []).map((option) => (option === from ? next : option));
		this.updateField(fieldId, { options, selected }, `option-rename:${fieldId}`);
	}

	suggestOptionName(fieldId: string): string {
		const field = this.doc.fields.find((candidate) => candidate.id === fieldId);
		if (!field) return 'Option 1';
		if (field.type === 'radio') return nextRadioOptionName(field);
		const options = field.options ?? [];
		let index = options.length + 1;
		while (options.includes(`Option ${index}`)) index += 1;
		return `Option ${index}`;
	}

	undo(): void {
		const previous = this.#past.pop();
		if (!previous) return;
		this.#future.push(this.doc);
		this.doc = previous;
		this.#lastKey = '';
		this.#syncFlags();
		this.#pruneSelection();
	}

	redo(): void {
		const next = this.#future.pop();
		if (!next) return;
		this.#past.push(this.doc);
		this.doc = next;
		this.#lastKey = '';
		this.#syncFlags();
		this.#pruneSelection();
	}

	#commit(next: DocState, key: string): void {
		const now = Date.now();
		const coalesce = key === this.#lastKey && now - this.#lastAt < 700;
		if (!coalesce) {
			this.#past.push(this.doc);
			if (this.#past.length > HISTORY_LIMIT) this.#past.shift();
		}
		this.#future = [];
		this.#lastKey = key;
		this.#lastAt = now;
		this.doc = next;
		this.#syncFlags();
	}

	#syncFlags(): void {
		this.canUndo = this.#past.length > 0;
		this.canRedo = this.#future.length > 0;
	}

	#pruneSelection(): void {
		if (!this.selection) return;
		const field = this.doc.fields.find((candidate) => candidate.id === this.selection?.fieldId);
		if (!field) {
			this.selection = null;
			return;
		}
		if (
			this.selection.widgetId &&
			!field.widgets.some((widget) => widget.id === this.selection?.widgetId)
		) {
			this.selection = { fieldId: field.id, widgetId: field.widgets[0]?.id ?? null };
		}
	}
}

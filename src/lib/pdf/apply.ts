import {
	PDFArray,
	PDFCheckBox,
	PDFDict,
	PDFDocument,
	PDFDropdown,
	type PDFField,
	type PDFFont,
	type PDFForm,
	type PDFPage,
	PDFHexString,
	PDFName,
	PDFOptionList,
	PDFRadioGroup,
	StandardFonts,
	PDFTextField,
	PDFWidgetAnnotation,
	TextAlignment
} from 'pdf-lib';
import type { DocState, FieldModel, Rect } from './types';
import { radioOptionFromWidget } from './radio';
import { modelWidgetStyle, readWidgetStyle, sameWidgetStyle, writeWidgetStyle } from './style';

export interface ApplyOptions {
	/**
	 * Rebuild appearance streams for fields whose value changed. When false the
	 * original streams are kept (viewers scale them to the new rectangle).
	 */
	regenerateAppearances?: boolean;
}

export interface ApplyResult {
	bytes: Uint8Array;
	warnings: string[];
}

interface BuildContext {
	doc: PDFDocument;
	form: PDFForm;
	pages: PDFPage[];
	warnings: string[];
	touched: PDFField[];
}

const ALIGNMENTS: Record<string, TextAlignment> = {
	left: TextAlignment.Left,
	center: TextAlignment.Center,
	right: TextAlignment.Right
};

export async function applyModel(
	original: Uint8Array,
	state: DocState,
	options: ApplyOptions = {}
): Promise<ApplyResult> {
	const regenerate = options.regenerateAppearances ?? true;
	try {
		return await build(original, state, regenerate);
	} catch (error) {
		if (!regenerate) throw error;
		// A value the standard font cannot encode (non-WinAnsi) aborts appearance
		// regeneration. Retry while preserving the PDF's own appearance streams.
		const fallback = await build(original, state, false);
		fallback.warnings.unshift(
			`Could not regenerate every field appearance (${
				error instanceof Error ? error.message : String(error)
			}). The original appearance streams were kept.`
		);
		return fallback;
	}
}

async function build(
	original: Uint8Array,
	state: DocState,
	regenerate: boolean
): Promise<ApplyResult> {
	const doc = await PDFDocument.load(original, {
		ignoreEncryption: true,
		updateMetadata: false
	});
	const form = doc.getForm();
	const pages = doc.getPages();
	const warnings: string[] = [];

	if (doc.isEncrypted) {
		warnings.push('The source PDF is encrypted. The exported copy may not open in every viewer.');
	}
	if (form.hasXFA()) {
		form.deleteXFA();
		warnings.push(
			'XFA form data was removed from the export so that the standard form fields could be edited.'
		);
	}

	const existing = new Map<string, PDFField>();
	for (const field of form.getFields()) {
		existing.set(field.getName(), field);
	}

	const kept = new Set(
		state.fields
			.map((field) => field.originalName)
			.filter((name): name is string => Boolean(name))
	);
	for (const [name, field] of existing) {
		if (!kept.has(name)) {
			form.removeField(field);
			existing.delete(name);
		}
	}

	const ctx: BuildContext = { doc, form, pages, warnings, touched: [] };

	for (const model of state.fields) {
		let field: PDFField | null | undefined = model.originalName
			? existing.get(model.originalName)
			: undefined;

		if (model.originalName && !field) {
			warnings.push(`Field "${model.originalName}" is no longer in the PDF and was skipped.`);
			continue;
		}

		const isNew = !field;
		if (!field) {
			field = createField(ctx, model);
			if (!field) continue;
		}

		applyProperties(field, model, warnings, { rename: !isNew });
		applyValue(field, model, warnings);
		applyGeometry(field, model, ctx);
		applyStyle(field, model);
		ctx.touched.push(field);
	}

	if (regenerate) {
		await regenerateAppearances(ctx);
	}

	// pdf-lib deletes the objects behind removed fields, which can leave dangling
	// references in /Annots and /Fields. Saving them would produce null entries
	// that some viewers refuse to parse, so sweep them out first.
	pruneDanglingReferences(doc);

	const bytes = await doc.save({
		useObjectStreams: true,
		updateFieldAppearances: false
	});

	return { bytes, warnings };
}

function createField(ctx: BuildContext, model: FieldModel): PDFField | null {
	const { form, pages, warnings } = ctx;
	const first = model.widgets[0];
	const page = pages[Math.max(0, first?.pageIndex ?? 0)];
	if (!page) {
		warnings.push(`Cannot add "${model.name}": the target page does not exist.`);
		return null;
	}

	let name = model.name;
	if (form.getFieldMaybe(name)) {
		let suffix = 2;
		while (form.getFieldMaybe(`${model.name}_${suffix}`)) suffix += 1;
		name = `${model.name}_${suffix}`;
		warnings.push(`A field named "${model.name}" already exists; the new field was named "${name}".`);
	}

	try {
		switch (model.type) {
			case 'text': {
				const field = form.createTextField(name);
				field.addToPage(page, rectOptions(first.rect));
				return field;
			}
			case 'checkbox': {
				const field = form.createCheckBox(name);
				field.addToPage(page, rectOptions(first.rect));
				return field;
			}
			case 'dropdown': {
				const field = form.createDropdown(name);
				field.addToPage(page, rectOptions(first.rect));
				return field;
			}
			case 'optionlist': {
				const field = form.createOptionList(name);
				field.addToPage(page, rectOptions(first.rect));
				return field;
			}
			case 'radio': {
				const field = form.createRadioGroup(name);
				for (const widget of model.widgets) {
					if (!widget.option) continue;
					const target = pages[widget.pageIndex] ?? page;
					field.addOptionToPage(widget.option, target, rectOptions(widget.rect));
				}
				return field;
			}
			default:
				warnings.push(`"${model.name}": ${model.type} fields cannot be created by this editor.`);
				return null;
		}
	} catch (error) {
		warnings.push(
			`Could not create "${model.name}": ${error instanceof Error ? error.message : String(error)}`
		);
		return null;
	}
}

function applyProperties(
	field: PDFField,
	model: FieldModel,
	warnings: string[],
	options: { rename: boolean }
): void {
	if (options.rename && field.getName() !== model.name) {
		if (model.name.includes('.')) {
			warnings.push(
				`"${model.name}" contains a dot, which is reserved for field hierarchies. The name was kept as "${field.getName()}".`
			);
		} else {
			field.acroField.setPartialName(model.name);
		}
	}

	if (field.isReadOnly() !== model.readOnly) {
		if (model.readOnly) field.enableReadOnly();
		else field.disableReadOnly();
	}
	if (field.isRequired() !== model.required) {
		if (model.required) field.enableRequired();
		else field.disableRequired();
	}
	if (field.isExported() !== model.exported) {
		if (model.exported) field.enableExporting();
		else field.disableExporting();
	}

	const tooltip = model.tooltip ?? '';
	const currentTooltip = readTooltip(field);
	if (currentTooltip !== tooltip) {
		if (tooltip) field.acroField.dict.set(PDFName.of('TU'), PDFHexString.fromText(tooltip));
		else field.acroField.dict.delete(PDFName.of('TU'));
	}

	if (
		model.fontSize !== undefined &&
		(model.type === 'text' || model.type === 'dropdown' || model.type === 'optionlist')
	) {
		field.acroField.setFontSize(model.fontSize);
	}
}

function applyValue(field: PDFField, model: FieldModel, warnings: string[]): void {
	if (field instanceof PDFTextField) {
		const desired = model.value ?? '';
		if ((field.getText() ?? '') !== desired) field.setText(desired);
		const alignment = ALIGNMENTS[model.alignment ?? 'left'];
		if (field.getAlignment() !== alignment) field.setAlignment(alignment);
		if (field.isMultiline() !== Boolean(model.multiline)) {
			if (model.multiline) field.enableMultiline();
			else field.disableMultiline();
		}
		return;
	}

	if (field instanceof PDFCheckBox) {
		const desired = Boolean(model.checked);
		if (field.isChecked() !== desired) {
			if (desired) field.check();
			else field.uncheck();
		}
		return;
	}

	if (field instanceof PDFRadioGroup) {
		const options = field.getOptions();
		const desired = model.value ?? '';
		if (desired && options.includes(desired)) {
			if (field.getSelected() !== desired) field.select(desired);
		} else if (field.getSelected()) {
			field.clear();
		}
		return;
	}

	if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
		const desiredOptions = model.options ?? [];
		if (!sameStrings(field.getOptions(), desiredOptions)) {
			field.clear();
			field.setOptions(desiredOptions);
		}
		if (field.isMultiselect() !== Boolean(model.multiSelect)) {
			if (model.multiSelect) field.enableMultiselect();
			else field.disableMultiselect();
		}
		const desired = model.selected ?? [];
		const effective = field.isMultiselect() ? desired : desired.slice(0, 1);
		if (!sameStrings(field.getSelected(), effective)) {
			field.clear();
			if (effective.length > 0) field.select(effective);
		}
		if (field instanceof PDFDropdown && field.isEditable() !== Boolean(model.editable)) {
			if (model.editable) field.enableEditing();
			else field.disableEditing();
		}
	}
}

function applyGeometry(field: PDFField, model: FieldModel, ctx: BuildContext): void {
	if (field instanceof PDFRadioGroup) {
		syncRadioWidgets(field, model, ctx);
		return;
	}

	const widgets = field.acroField.getWidgets();
	const count = Math.min(widgets.length, model.widgets.length);
	for (let i = 0; i < count; i += 1) {
		widgets[i].setRectangle(rectOptions(model.widgets[i].rect));
	}
	if (widgets.length !== model.widgets.length) {
		ctx.warnings.push(
			`"${model.name}" has ${widgets.length} widget(s) in the PDF but ${model.widgets.length} in the editor; only the matching ones were resized.`
		);
	}
}

function applyStyle(field: PDFField, model: FieldModel): void {
	// Buttons and signatures keep their original appearance untouched.
	if (!model.supported) return;

	const widgets = field.acroField.getWidgets();
	if (widgets.length === 0) return;

	let dirty = false;
	for (const { widget, modelWidget } of pairWidgets(field, model)) {
		const desired = modelWidgetStyle(modelWidget);
		if (sameWidgetStyle(readWidgetStyle(widget), desired)) continue;
		writeWidgetStyle(widget, desired);
		dirty = true;
	}

	// Style changes are not visible until the appearance streams are rebuilt.
	// markAsDirty is public at runtime but typed as protected by pdf-lib.
	if (dirty) (field as unknown as { markAsDirty?: () => void }).markAsDirty?.();
}

interface WidgetPair {
	widget: PDFWidgetAnnotation;
	modelWidget: FieldModel['widgets'][number];
}

function pairWidgets(field: PDFField, model: FieldModel): WidgetPair[] {
	const widgets = field.acroField.getWidgets();

	if (field instanceof PDFRadioGroup) {
		const options = field.getOptions();
		const pairs: WidgetPair[] = [];
		for (const modelWidget of model.widgets) {
			const widget = widgets.find(
				(candidate) => radioOptionFromWidget(candidate.getOnValue(), options) === modelWidget.option
			);
			if (widget) pairs.push({ widget, modelWidget });
		}
		return pairs;
	}

	const pairs: WidgetPair[] = [];
	const count = Math.min(widgets.length, model.widgets.length);
	for (let index = 0; index < count; index += 1) {
		pairs.push({ widget: widgets[index], modelWidget: model.widgets[index] });
	}
	return pairs;
}

function syncRadioWidgets(field: PDFRadioGroup, model: FieldModel, ctx: BuildContext): void {
	const desired = model.widgets.filter((widget) => widget.option);
	const wanted = new Set(desired.map((widget) => widget.option as string));
	const options = field.getOptions();

	const current = field.acroField.getWidgets();
	for (let i = current.length - 1; i >= 0; i -= 1) {
		const option = radioOptionFromWidget(current[i].getOnValue(), options);
		if (!option || !wanted.has(option)) field.acroField.removeWidget(i);
	}

	for (const widget of desired) {
		const option = widget.option as string;
		const currentOptions = field.getOptions();
		const existing = field.acroField
			.getWidgets()
			.find((candidate) => radioOptionFromWidget(candidate.getOnValue(), currentOptions) === option);
		if (existing) {
			existing.setRectangle(rectOptions(widget.rect));
		} else {
			const page = ctx.pages[widget.pageIndex] ?? ctx.pages[0];
			if (!page) {
				ctx.warnings.push(`Cannot add option "${option}": missing page.`);
				continue;
			}
			field.addOptionToPage(option, page, rectOptions(widget.rect));
		}
	}
}

async function regenerateAppearances(ctx: BuildContext): Promise<void> {
	if (ctx.touched.length === 0) return;
	const font = await ctx.doc.embedFont(StandardFonts.Helvetica);

	for (const field of ctx.touched) {
		if (!ctx.form.fieldIsDirty(field.ref)) continue;
		try {
			// Check boxes and radio groups have no text; their providers reject a font.
			if (field instanceof PDFCheckBox || field instanceof PDFRadioGroup) {
				field.updateAppearances();
			} else {
				const updatable = field as unknown as { updateAppearances?: (font?: PDFFont) => void };
				updatable.updateAppearances?.(font);
			}
		} catch (error) {
			ctx.warnings.push(
				`Could not refresh the appearance of "${field.getName()}": ${
					error instanceof Error ? error.message : String(error)
				}`
			);
		}
	}
}

function rectOptions(rect: Rect) {
	return {
		x: rect.x,
		y: rect.y,
		width: Math.max(rect.width, 1),
		height: Math.max(rect.height, 1)
	};
}

/**
 * Remove entries that no longer resolve to a dictionary (objects deleted while
 * removing fields). Mutating the arrays in place keeps live annotation intact.
 */
function pruneDanglingReferences(doc: PDFDocument): void {
	for (const page of doc.getPages()) {
		const annots = page.node.Annots();
		if (!annots) continue;
		pruneArray(annots);
	}

	const fields = doc.getForm().acroForm.dict.lookup(PDFName.of('Fields'), PDFArray);
	if (fields) pruneArray(fields);
}

function pruneArray(array: PDFArray): void {
	for (let index = array.size() - 1; index >= 0; index -= 1) {
		let resolved: unknown;
		try {
			resolved = array.lookup(index);
		} catch {
			resolved = undefined;
		}
		if (!(resolved instanceof PDFDict)) array.remove(index);
	}
}

function readTooltip(field: PDFField): string {
	const value = field.acroField.dict.get(PDFName.of('TU'));
	const decodable = value as unknown as { decodeText?: () => string } | undefined;
	if (decodable && typeof decodable.decodeText === 'function') {
		return decodable.decodeText();
	}
	return '';
}

function sameStrings(a: string[], b: string[]): boolean {
	return a.length === b.length && a.every((value, index) => value === b[index]);
}

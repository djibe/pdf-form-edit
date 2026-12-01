import {
	PDFCheckBox,
	PDFDict,
	PDFDocument,
	PDFDropdown,
	PDFName,
	PDFOptionList,
	PDFRadioGroup,
	PDFSignature,
	PDFTextField,
	type PDFField
} from 'pdf-lib';
import { normalizeRect } from './coords';
import { radioOptionFromWidget } from './radio';
import { readWidgetStyle } from './style';
import type { FieldModel, TextAlignment, WidgetModel } from './types';
import { newId } from '../model/fields';

export interface ExtractResult {
	fields: FieldModel[];
	hasXFA: boolean;
	encrypted: boolean;
	pageCount: number;
	warnings: string[];
}

interface WidgetLike {
	P(): { toString(): string } | undefined;
	dict: PDFDict;
	getRectangle(): { x: number; y: number; width: number; height: number };
	getOnValue(): PDFName | undefined;
}

/**
 * Read every AcroForm field of the document into the editable model.
 * Geometry and flags come from pdf-lib so that export can write them back 1:1.
 */
export async function extractFields(bytes: Uint8Array): Promise<ExtractResult> {
	const warnings: string[] = [];
	const doc = await PDFDocument.load(bytes, {
		ignoreEncryption: true,
		updateMetadata: false
	});

	const pageIndexByRef = new Map<string, number>();
	const pageIndexByDict = new Map<PDFDict, number>();
	const pages = doc.getPages();
	pages.forEach((page, index) => {
		pageIndexByRef.set(page.ref.toString(), index);
		const annots = page.node.Annots();
		if (!annots) return;
		for (let i = 0; i < annots.size(); i += 1) {
			try {
				const entry = annots.lookup(i);
				if (entry instanceof PDFDict) pageIndexByDict.set(entry, index);
			} catch {
				// Malformed annotation: the dictionary lookup below falls back to /P.
			}
		}
	});

	const resolvePageIndex = (widget: WidgetLike): number => {
		const ref = widget.P();
		if (ref) {
			const byRef = pageIndexByRef.get(ref.toString());
			if (byRef !== undefined) return byRef;
		}
		const byDict = pageIndexByDict.get(widget.dict);
		return byDict ?? -1;
	};

	const form = doc.getForm();
	const hasXFA = form.hasXFA();
	if (hasXFA) {
		warnings.push(
			'This PDF uses XFA form data. XFA is not editable: export will keep the standard fields only.'
		);
	}

	const fields: FieldModel[] = [];
	let unresolved = 0;

	for (const field of form.getFields()) {
		try {
			const model = readField(field, resolvePageIndex);
			if (!model) continue;
			if (model.widgets.length === 0) {
				unresolved += 1;
				continue;
			}
			fields.push(model);
		} catch (error) {
			warnings.push(
				`Could not read field "${safeName(field)}": ${error instanceof Error ? error.message : String(error)}`
			);
		}
	}

	if (unresolved > 0) {
		warnings.push(
			`${unresolved} field(s) are not attached to a page and were ignored.`
		);
	}

	return {
		fields,
		hasXFA,
		encrypted: doc.isEncrypted,
		pageCount: pages.length,
		warnings
	};
}

function readField(
	field: PDFField,
	resolvePageIndex: (widget: WidgetLike) => number
): FieldModel | null {
	const name = field.getName();
	const radioOptions = field instanceof PDFRadioGroup ? field.getOptions() : undefined;
	const supportsStyle =
		field instanceof PDFTextField ||
		field instanceof PDFCheckBox ||
		field instanceof PDFRadioGroup ||
		field instanceof PDFDropdown ||
		field instanceof PDFOptionList;
	const widgets = readWidgets(field, resolvePageIndex, radioOptions, supportsStyle);

	const base = {
		id: newId(),
		originalName: name,
		name,
		widgets,
		readOnly: field.isReadOnly(),
		required: field.isRequired(),
		exported: field.isExported(),
		tooltip: readTextField(field.acroField.dict, 'TU'),
		fontSize: parseFontSize(field.acroField.getDefaultAppearance()),
		supported: true
	};

	if (field instanceof PDFTextField) {
		const alignment = alignmentName(field.getAlignment());
		return {
			...base,
			type: 'text',
			value: field.getText() ?? '',
			alignment,
			multiline: field.isMultiline()
		};
	}

	if (field instanceof PDFCheckBox) {
		return {
			...base,
			type: 'checkbox',
			checked: field.isChecked()
		};
	}

	if (field instanceof PDFRadioGroup) {
		return {
			...base,
			type: 'radio',
			options: field.getOptions(),
			value: field.getSelected()
		};
	}

	if (field instanceof PDFDropdown) {
		return {
			...base,
			type: 'dropdown',
			options: field.getOptions(),
			selected: field.getSelected(),
			editable: field.isEditable(),
			multiSelect: field.isMultiselect()
		};
	}

	if (field instanceof PDFOptionList) {
		return {
			...base,
			type: 'optionlist',
			options: field.getOptions(),
			selected: field.getSelected(),
			multiSelect: field.isMultiselect()
		};
	}

	// Buttons and signatures cannot be re-created by pdf-lib. They stay visible,
	// draggable and removable, but their type-specific settings are locked.
	return {
		...base,
		type: field instanceof PDFSignature ? 'signature' : 'button',
		supported: false
	};
}

function readWidgets(
	field: PDFField,
	resolvePageIndex: (widget: WidgetLike) => number,
	radioOptions: string[] | undefined,
	includeStyle: boolean
): WidgetModel[] {
	const widgets = field.acroField.getWidgets();
	return widgets.map((widget) => {
		const model: WidgetModel = {
			id: newId(),
			pageIndex: resolvePageIndex(widget),
			rect: normalizeRect(widget.getRectangle())
		};
		if (field instanceof PDFRadioGroup) {
			const option = radioOptionFromWidget(widget.getOnValue(), radioOptions ?? []);
			if (option !== undefined) model.option = option;
		}
		if (includeStyle) Object.assign(model, readWidgetStyle(widget));
		return model;
	});
}

function readTextField(dict: PDFDict, key: string): string | undefined {
	const value = dict.get(PDFName.of(key));
	if (!value) return undefined;
	const decodable = value as unknown as { decodeText?: () => string };
	if (typeof decodable.decodeText === 'function') {
		return decodable.decodeText();
	}
	return undefined;
}

function parseFontSize(defaultAppearance: string | undefined): number | undefined {
	if (!defaultAppearance) return undefined;
	const match = /\/[^\s/]+\s+([0-9]*\.?[0-9]+)\s+Tf/.exec(defaultAppearance);
	if (!match) return undefined;
	const size = Number.parseFloat(match[1]);
	return Number.isFinite(size) ? size : undefined;
}

function alignmentName(alignment: number): TextAlignment {
	if (alignment === 1) return 'center';
	if (alignment === 2) return 'right';
	return 'left';
}

function safeName(field: PDFField): string {
	try {
		return field.getName();
	} catch {
		return '<unnamed>';
	}
}

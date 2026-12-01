import { describe, expect, it } from 'vitest';
import { PDFDocument, rgb } from 'pdf-lib';
import { extractFields } from '../src/lib/pdf/extract';
import { applyModel } from '../src/lib/pdf/apply';
import { createFieldModel } from '../src/lib/model/fields';
import { componentsToHex, hexToComponents, normalizeHexColor } from '../src/lib/pdf/color';
import type { DocState, FieldModel } from '../src/lib/pdf/types';

const PAGE = [600, 800] as const;

async function makeStyledFixture(): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const page = doc.addPage([...PAGE]);
	const form = doc.getForm();

	const name = form.createTextField('name');
	name.addToPage(page, {
		x: 50,
		y: 700,
		width: 200,
		height: 24,
		borderWidth: 2,
		borderColor: rgb(0, 0, 1),
		backgroundColor: rgb(1, 1, 0.9)
	});

	const agree = form.createCheckBox('agree');
	agree.addToPage(page, {
		x: 50,
		y: 640,
		width: 16,
		height: 16,
		borderWidth: 1,
		borderColor: rgb(0.5, 0.5, 0.5),
		backgroundColor: rgb(1, 1, 1)
	});

	const color = form.createRadioGroup('color');
	color.addOptionToPage('red', page, {
		x: 50,
		y: 560,
		width: 16,
		height: 16,
		borderWidth: 1,
		borderColor: rgb(0, 0, 0),
		backgroundColor: rgb(1, 1, 1)
	});
	color.addOptionToPage('blue', page, {
		x: 100,
		y: 560,
		width: 16,
		height: 16,
		borderWidth: 1,
		borderColor: rgb(0, 0, 0),
		backgroundColor: rgb(1, 1, 1)
	});

	return doc.save();
}

function stateFrom(fields: FieldModel[]): DocState {
	return {
		pages: [{ index: 0, box: { x: 0, y: 0, width: PAGE[0], height: PAGE[1] }, rotation: 0 }],
		fields
	};
}

function byName(fields: FieldModel[], name: string): FieldModel {
	const found = fields.find((field) => field.name === name);
	if (!found) throw new Error(`Missing field "${name}" in ${fields.map((f) => f.name).join(', ')}`);
	return found;
}

describe('colour helpers', () => {
	it('normalizes short and long hex values', () => {
		expect(normalizeHexColor('#ABC')).toBe('#aabbcc');
		expect(normalizeHexColor('#336699')).toBe('#336699');
		expect(normalizeHexColor('not-a-colour')).toBeNull();
		expect(normalizeHexColor(null)).toBeNull();
	});

	it('round-trips RGB components', () => {
		const components = hexToComponents('#336699');
		expect(components[0]).toBeCloseTo(0x33 / 255, 5);
		expect(components[1]).toBeCloseTo(0x66 / 255, 5);
		expect(components[2]).toBeCloseTo(0x99 / 255, 5);
		expect(componentsToHex(components)).toBe('#336699');
	});

	it('handles grey, CMYK and missing components', () => {
		expect(componentsToHex([0.5])).toBe('#808080');
		expect(componentsToHex([0, 0, 0, 1])).toBe('#000000');
		expect(componentsToHex([])).toBeNull();
		expect(componentsToHex(undefined)).toBeNull();
	});
});

describe('field border and background', () => {
	it('extracts the widget style from /BS and /MK', async () => {
		const result = await extractFields(await makeStyledFixture());

		const name = byName(result.fields, 'name').widgets[0];
		expect(name.borderWidth).toBeCloseTo(2, 1);
		expect(name.borderColor).toBe('#0000ff');
		expect(name.backgroundColor).toBe('#ffffe6');

		const agree = byName(result.fields, 'agree').widgets[0];
		expect(agree.borderWidth).toBeCloseTo(1, 1);
		expect(agree.borderColor).toBe('#808080');
		expect(agree.backgroundColor).toBe('#ffffff');

		const radio = byName(result.fields, 'color');
		expect(radio.widgets.map((widget) => widget.backgroundColor)).toEqual(['#ffffff', '#ffffff']);
	});

	it('writes changed styles for text, check box, radio and new fields', async () => {
		const original = await makeStyledFixture();
		const extracted = await extractFields(original);
		const fields = extracted.fields.map((field) => structuredClone(field));

		const name = byName(fields, 'name').widgets[0];
		name.borderWidth = 3;
		name.borderColor = '#ff0000';
		name.backgroundColor = null;

		const agree = byName(fields, 'agree').widgets[0];
		agree.borderWidth = 2;
		agree.borderColor = '#00aa00';
		agree.backgroundColor = '#00ff00';

		const color = byName(fields, 'color');
		for (const widget of color.widgets) {
			widget.borderWidth = 2;
			widget.borderColor = '#112233';
			widget.backgroundColor = null;
		}

		const added = createFieldModel('text', 0, { x: 100, y: 100, width: 120, height: 24 }, [
			...fields.map((field) => field.name)
		]);
		added.name = 'styled_new';
		added.widgets[0].borderWidth = 1.5;
		added.widgets[0].borderColor = '#123456';
		added.widgets[0].backgroundColor = '#abcdef';

		const result = await applyModel(original, stateFrom([...fields, added]));
		expect(result.warnings.filter((warning) => warning.includes('Could not refresh'))).toEqual([]);

		const reloaded = await extractFields(result.bytes);

		const reloadedName = byName(reloaded.fields, 'name').widgets[0];
		expect(reloadedName.borderWidth).toBeCloseTo(3, 1);
		expect(reloadedName.borderColor).toBe('#ff0000');
		expect(reloadedName.backgroundColor).toBeNull();

		const reloadedAgree = byName(reloaded.fields, 'agree').widgets[0];
		expect(reloadedAgree.borderWidth).toBeCloseTo(2, 1);
		expect(reloadedAgree.borderColor).toBe('#00aa00');
		expect(reloadedAgree.backgroundColor).toBe('#00ff00');

		const reloadedRadio = byName(reloaded.fields, 'color');
		expect(reloadedRadio.widgets.map((widget) => widget.borderColor)).toEqual([
			'#112233',
			'#112233'
		]);
		expect(reloadedRadio.widgets.map((widget) => widget.backgroundColor)).toEqual([null, null]);

		const reloadedNew = byName(reloaded.fields, 'styled_new').widgets[0];
		expect(reloadedNew.borderWidth).toBeCloseTo(1.5, 1);
		expect(reloadedNew.borderColor).toBe('#123456');
		expect(reloadedNew.backgroundColor).toBe('#abcdef');
	});
});

import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { extractFields } from '../src/lib/pdf/extract';
import { applyModel } from '../src/lib/pdf/apply';
import { createFieldModel } from '../src/lib/model/fields';
import type { DocState, FieldModel } from '../src/lib/pdf/types';

const PAGE = [600, 800] as const;

async function makeFixture(): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const page = doc.addPage([...PAGE]);
	const form = doc.getForm();

	const name = form.createTextField('name');
	name.addToPage(page, { x: 50, y: 700, width: 200, height: 20, borderWidth: 0 });
	name.setText('Alice');

	const agree = form.createCheckBox('agree');
	agree.addToPage(page, { x: 50, y: 660, width: 14, height: 14, borderWidth: 0 });
	agree.check();

	const color = form.createRadioGroup('color');
	color.addOptionToPage('red', page, { x: 50, y: 620, width: 14, height: 14, borderWidth: 0 });
	color.addOptionToPage('blue', page, { x: 50, y: 590, width: 14, height: 14, borderWidth: 0 });
	color.select('red');

	const plan = form.createDropdown('plan');
	plan.addToPage(page, { x: 300, y: 700, width: 150, height: 20, borderWidth: 0 });
	plan.setOptions(['a', 'b']);
	plan.select('a');

	const tags = form.createOptionList('tags');
	tags.addToPage(page, { x: 300, y: 600, width: 150, height: 60, borderWidth: 0 });
	tags.setOptions(['x', 'y']);
	tags.select(['x']);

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

describe('extractFields', () => {
	it('reads every supported AcroForm type with geometry and values', async () => {
		const bytes = await makeFixture();
		const result = await extractFields(bytes);

		expect(result.encrypted).toBe(false);
		expect(result.fields).toHaveLength(5);

		const name = byName(result.fields, 'name');
		expect(name.type).toBe('text');
		expect(name.value).toBe('Alice');
		expect(name.originalName).toBe('name');
		expect(name.supported).toBe(true);
		expect(name.widgets[0].pageIndex).toBe(0);
		expect(name.widgets[0].rect.x).toBeCloseTo(50, 1);
		expect(name.widgets[0].rect.width).toBeCloseTo(200, 1);

		expect(byName(result.fields, 'agree').checked).toBe(true);
		expect(byName(result.fields, 'color').type).toBe('radio');
		expect(byName(result.fields, 'color').value).toBe('red');
		expect(byName(result.fields, 'color').widgets.map((w) => w.option)).toEqual(['red', 'blue']);
		expect(byName(result.fields, 'plan').options).toEqual(['a', 'b']);
		expect(byName(result.fields, 'tags').selected).toEqual(['x']);
	});
});

describe('applyModel', () => {
	it('writes renames, moves, deletions, new fields and values', async () => {
		const original = await makeFixture();
		const extracted = await extractFields(original);

		const fields = extracted.fields.map((field) => structuredClone(field));

		// Rename + move + change value.
		const name = byName(fields, 'name');
		name.name = 'full_name';
		name.value = 'Bob';
		name.widgets[0].rect = { x: 150, y: 650, width: 210, height: 26 };

		// Delete the check box.
		const withoutAgree = fields.filter((field) => field.name !== 'agree');

		// Change radio + dropdown selection and options.
		const color = byName(withoutAgree, 'color');
		color.value = 'blue';

		const plan = byName(withoutAgree, 'plan');
		plan.options = ['a', 'b', 'c'];
		plan.selected = ['c'];

		// Add a brand new field.
		const added = createFieldModel(
			'text',
			0,
			{ x: 100, y: 100, width: 120, height: 24 },
			withoutAgree.map((field) => field.name)
		);
		added.name = 'added_field';
		added.value = 'Hello';

		const result = await applyModel(original, stateFrom([...withoutAgree, added]));

		const reloaded = await extractFields(result.bytes);
		const names = reloaded.fields.map((field) => field.name);
		expect(names).toContain('full_name');
		expect(names).not.toContain('name');
		expect(names).not.toContain('agree');
		expect(names).toContain('added_field');

		const renamed = byName(reloaded.fields, 'full_name');
		expect(renamed.value).toBe('Bob');
		expect(renamed.widgets[0].rect.x).toBeCloseTo(150, 1);
		expect(renamed.widgets[0].rect.y).toBeCloseTo(650, 1);
		expect(renamed.widgets[0].rect.width).toBeCloseTo(210, 1);

		const addedField = byName(reloaded.fields, 'added_field');
		expect(addedField.widgets[0].rect.x).toBeCloseTo(100, 1);
		expect(addedField.widgets[0].rect.y).toBeCloseTo(100, 1);
		expect(addedField.widgets[0].pageIndex).toBe(0);

		expect(byName(reloaded.fields, 'color').value).toBe('blue');
		expect(byName(reloaded.fields, 'plan').options).toEqual(['a', 'b', 'c']);
		expect(byName(reloaded.fields, 'plan').selected).toEqual(['c']);
	});

	it('never mutates the original bytes', async () => {
		const original = await makeFixture();
		const before = await extractFields(original);
		const withoutAgree = before.fields
			.filter((field) => field.name !== 'agree')
			.map((field) => structuredClone(field));

		await applyModel(original, stateFrom(withoutAgree));

		const after = await extractFields(original);
		expect(after.fields.map((field) => field.name)).toContain('agree');
	});

	it('keeps working when appearance regeneration cannot encode a value', async () => {
		const original = await makeFixture();
		const extracted = await extractFields(original);
		const fields = extracted.fields.map((field) => structuredClone(field));
		byName(fields, 'name').value = '日本語のテキスト';

		const result = await applyModel(original, stateFrom(fields));
		expect(result.bytes.length).toBeGreaterThan(0);

		const reloaded = await extractFields(result.bytes);
		expect(byName(reloaded.fields, 'name').value).toBe('日本語のテキスト');
	});
});

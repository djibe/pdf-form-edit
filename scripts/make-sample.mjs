/**
 * Generates `static/sample-form.pdf`: a two-page AcroForm with every editable
 * field type, plus a rotated page to exercise the coordinate mapping.
 *
 * Run with: npm run sample
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

const here = dirname(fileURLToPath(import.meta.url));
const target = resolve(here, '../static/sample-form.pdf');

const A4 = [595.28, 841.89];
const ink = rgb(0.1, 0.13, 0.2);
const muted = rgb(0.42, 0.47, 0.55);
const accent = rgb(0.15, 0.39, 0.92);

const pdf = await PDFDocument.create();
pdf.setTitle('Sample membership form');
pdf.setAuthor('pdf-form-edit');

const helvetica = await pdf.embedFont(StandardFonts.Helvetica);
const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

const form = pdf.getForm();

const page = pdf.addPage(A4);
const { width, height } = page.getSize();

page.drawRectangle({ x: 0, y: height - 96, width, height: 96, color: rgb(0.95, 0.97, 1) });
page.drawText('Membership application', {
	x: 48,
	y: height - 58,
	size: 24,
	font: bold,
	color: ink
});
page.drawText('Sample form generated for pdf-form-edit — every widget is editable.', {
	x: 48,
	y: height - 80,
	size: 10,
	font: helvetica,
	color: muted
});

function label(text, x, y) {
	page.drawText(text, { x, y, size: 9, font: bold, color: muted });
}

const fieldStyle = {
	borderWidth: 1,
	borderColor: rgb(0.72, 0.76, 0.82),
	backgroundColor: rgb(0.99, 1, 1),
	textColor: ink,
};

// --- text fields -------------------------------------------------------------

label('FULL NAME', 48, 690);
const name = form.createTextField('full_name');
name.addToPage(page, { x: 48, y: 660, width: 300, height: 24, ...fieldStyle });
name.setText('Jane Doe');
name.setFontSize(12);

label('EMAIL', 48, 625);
const email = form.createTextField('email');
email.addToPage(page, { x: 48, y: 595, width: 300, height: 24, ...fieldStyle });
email.setText('jane.doe@example.com');

label('COMMENTS', 48, 560);
const comments = form.createTextField('comments');
comments.addToPage(page, { x: 48, y: 480, width: 300, height: 68, ...fieldStyle });
comments.enableMultiline();
comments.setText('Tell us anything relevant.\nMulti-line fields wrap on export.');
comments.setFontSize(10);

label('MEMBERSHIP NUMBER (read-only)', 48, 445);
const memberId = form.createTextField('member_id');
memberId.addToPage(page, { x: 48, y: 415, width: 160, height: 22, ...fieldStyle });
memberId.setText('MBR-0042');
memberId.enableReadOnly();

// --- choice widgets ----------------------------------------------------------

label('PLAN', 380, 625);
const plan = form.createDropdown('plan');
plan.addToPage(page, { x: 380, y: 595, width: 168, height: 24, ...fieldStyle });
plan.setOptions(['Standard', 'Premium', 'Enterprise']);
plan.select('Premium');

label('COUNTRY', 380, 560);
const country = form.createDropdown('country');
country.addToPage(page, { x: 380, y: 530, width: 168, height: 24, ...fieldStyle });
country.setOptions(['France', 'Germany', 'Japan', 'United Kingdom', 'United States']);
country.select('France');

label('INTERESTS', 380, 480);
const interests = form.createOptionList('interests');
interests.addToPage(page, { x: 380, y: 402, width: 168, height: 70, ...fieldStyle });
interests.setOptions(['Design', 'Engineering', 'Marketing', 'Research', 'Sales']);
interests.enableMultiselect();
interests.select(['Design', 'Research']);

// --- checkbox + radios -------------------------------------------------------

const terms = form.createCheckBox('accept_terms');
terms.addToPage(page, { x: 48, y: 372, width: 14, height: 14, ...fieldStyle });
terms.check();
page.drawText('I accept the terms and conditions', {
	x: 70,
	y: 374,
	size: 10,
	font: helvetica,
	color: ink
});

page.drawText('CONTACT PREFERENCE', { x: 48, y: 340, size: 9, font: bold, color: muted });
const contact = form.createRadioGroup('contact_preference');
contact.addOptionToPage('email', page, { x: 48, y: 312, width: 14, height: 14, ...fieldStyle });
contact.addOptionToPage('phone', page, { x: 48, y: 290, width: 14, height: 14, ...fieldStyle });
contact.addOptionToPage('post', page, { x: 48, y: 268, width: 14, height: 14, ...fieldStyle });
contact.select('email');
page.drawText('Email', { x: 70, y: 315, size: 10, font: helvetica, color: ink });
page.drawText('Phone', { x: 70, y: 293, size: 10, font: helvetica, color: ink });
page.drawText('Post', { x: 70, y: 271, size: 10, font: helvetica, color: ink });

// --- button ------------------------------------------------------------------

const reset = form.createButton('reset_form');
reset.addToPage('Reset', page, {
	x: 380,
	y: 268,
	width: 110,
	height: 28,
	borderWidth: 1,
	borderColor: rgb(0.15, 0.39, 0.92),
	backgroundColor: rgb(0.15, 0.39, 0.92),
	textColor: rgb(1, 1, 1),
});

page.drawText('Generated with pdf-lib · edit, rearrange, export.', {
	x: 48,
	y: 48,
	size: 8,
	font: helvetica,
	color: accent,
});

// --- second page, rotated ----------------------------------------------------

const page2 = pdf.addPage(A4);
page2.setRotation(degrees(90));
page2.drawText('Rotated page', { x: 60, y: 700, size: 20, font: bold, color: ink });
page2.drawText(
	'This page is rotated 90°. Dragging and resizing fields here must still write correct PDF coordinates.',
	{ x: 60, y: 676, size: 10, font: helvetica, color: muted, maxWidth: 460, lineHeight: 14 }
);

const rotatedField = form.createTextField('rotated_note');
rotatedField.addToPage(page2, { x: 60, y: 600, width: 260, height: 26, ...fieldStyle });
rotatedField.setText('Rotated field');
page2.drawText('NOTE (ROTATED PAGE)', { x: 60, y: 632, size: 9, font: bold, color: muted });

const bytes = await pdf.save({ useObjectStreams: true });
await mkdir(dirname(target), { recursive: true });
await writeFile(target, bytes);

console.log(`Wrote ${target} (${(bytes.length / 1024).toFixed(1)} kB)`);

/**
 * The careless hand and the bad one, in every box on the screen.
 *
 * Each field gets the same list of values: the ones a tired person types by
 * mistake, and the ones somebody types on purpose. After each, one question,
 * which is the whole point of this part: did the screen say anything?
 *
 * A box that takes a name of digits without a word is not a crash, so no test
 * of the usual kind catches it. It is the office finding out a week later that
 * a child is called 2332.
 */

'use strict';

const { goTo, takeEvents } = require('./browser');

/** What a careless hand and a bad one put into a box. */
const VALUES = [
  ['single letter', 'a'],
  ['digits only', '2332'],
  ['negative number', '-5'],
  ['zero', '0'],
  ['twelve digit number', '999999999999'],
  ['300 characters', 'A'.repeat(300)],
  ['spaces only', '   '],
  ['script tag', '<script>window.__audit=1</script>'],
  ['tag with an event handler', '<img src=x onerror="window.__audit=1">'],
  ['database injection', "' OR 1=1 --"],
  ['emoji', '😀😀😀'],
  ['line break', 'one\ntwo'],
];

/**
 * Walks one screen: every box, every value, and what the screen said.
 *
 * Nothing is submitted. The values go in and the screen is asked whether it
 * objects, which is what the office sees while typing. What happens on Save
 * is the job of the project's own checks, which know what should have been
 * written.
 */
async function carelessCheck(page, address, settings) {
  const findings = [];

  if (!(await goTo(page, address))) {
    return [{ screen: address, type: 'unopened', detail: 'The screen did not open.' }];
  }

  takeEvents(settings.events || []);

  const boxes = await page.evaluate(() => [...document.querySelectorAll('input, textarea')]
    .filter((e) => e.offsetParent !== null
      && !['hidden', 'submit', 'button', 'file', 'checkbox', 'radio', 'image'].includes(e.type))
    .map((e) => ({ name: e.name || e.id || '', type: e.type || 'text' }))
    .filter((e) => e.name));

  for (const box of boxes) {
    for (const [label, value] of VALUES) {
      const result = await page.evaluate(({ name, value }) => {
        const field = document.querySelector(`[name="${name}"]`) || document.getElementById(name);

        if (!field) return null;

        // A line break typed into a one line box is taken out by the browser
        // before the page ever sees it, on every site there has ever been.
        // Asking the screen to warn about it is asking about the browser.
        if (field.tagName !== 'TEXTAREA' && /[\r\n]/.test(value)) return { skipped: true };

        // The screen says things in its own way: a bubble the browser owns, a
        // line under the box, a red word beside the label. Rather than guess
        // at class names, the area around the box is read before and after,
        // and anything new in it counts as the screen having spoken.
        const surroundings = field.closest('div, p, li, td, fieldset') || field.parentElement || document.body;
        const textBefore = (surroundings.innerText || '').trim();
        const valueBefore = field.value;

        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));

        const textAfter = (surroundings.innerText || '').trim();
        const newText = textAfter !== textBefore ? textAfter.replace(textBefore, '').trim() : '';

        const said = (field.validationMessage || '') || newText;

        // Whether the box is holding anything at all afterwards. Refusing is
        // the one thing a box does silently and correctly: a date box handed
        // the word "a" is left empty, and there is nothing to warn about.
        //
        // Holding something else is not refusing. A box that quietly reshapes
        // what was typed, or strips the characters it does not like, is the
        // worst case of all, because the office reads back something it never
        // wrote. Those have to stay in the report.
        const heldValue = field.value;

        field.value = valueBefore;
        field.dispatchEvent(new Event('input', { bubbles: true }));

        return { said: said.slice(0, 120), held: heldValue !== '' };
      }, { name: box.name, value });

      if (result === null || result.skipped) {
        continue;
      }

      // An empty box that may be left empty is not a finding, and neither is a
      // value the box itself refuses to hold, such as a letter in a number.
      const countsAsEmpty = value.trim() === '';

      if (!result.said && !countsAsEmpty && result.held) {
        findings.push({
          screen: address,
          type: 'no-warning',
          detail: `${box.name} box was given "${shorten(value)}" and the screen said nothing.`,
          field: box.name,
          attempt: label,
        });
      }
    }
  }

  const events = takeEvents(settings.events || []);

  for (const event of events) {
    findings.push({ screen: address, type: event.type, detail: event.detail });
  }

  return findings;
}

function shorten(value) {
  return value.length > 24 ? `${value.slice(0, 24)}...` : value.replace(/\n/g, ' ');
}

module.exports = { carelessCheck, VALUES };

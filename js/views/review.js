/**
 * Review screen: edit draft items before saving, or edit a saved entry.
 *
 * Routes: `#/review` shows the current draft; `#/entry/<id>` loads a saved
 * entry into a draft in edit mode.
 */

import * as db from '../db.js';
import * as draft from '../draft.js';
import * as dates from '../lib/dates.js';
import * as nutrition from '../lib/nutrition.js';
import * as ui from '../ui/components.js';

const { el } = ui;

/** The tab this view belongs to. */
export const tab = 'today';

/** Largest amount accepted, in grams or servings. */
const MAX_AMOUNT = 100_000;

const NUTRIENT_FIELDS = [
  ['calories', 'Calories', 'kcal'],
  ['protein', 'Protein', 'g'],
  ['carbs', 'Carbs', 'g'],
  ['fat', 'Fat', 'g'],
];

/**
 * Render the review screen.
 *
 * @param root - Container element.
 * @param route - `{ arg }`: an entry id when editing a saved entry.
 */
export async function render(root, { arg }) {
  let d;
  if (arg) {
    const entry = await db.getOne('entries', arg);
    if (!entry) {
      ui.mount(
        root,
        ui.pageHeader('Entry', { back: '#/today' }),
        ui.notice('This entry no longer exists.', 'warn'),
      );
      return;
    }
    d = draft.setDraft({
      date: entry.date,
      meal: entry.meal,
      mode: 'edit',
      entry,
      items: [draft.makeItem({ ...entry })],
    });
  } else {
    d = draft.getDraft();
  }
  if (!d || d.items.length === 0) {
    location.replace('#/today');
    return;
  }

  const editing = d.mode === 'edit';
  const backHash = editing
    ? `#/today?date=${d.date}`
    : `#/add?date=${d.date}&meal=${d.meal}`;
  const list = el('div', { class: 'review-items' });
  const totalsLine = el('p', { class: 'review-totals' });
  const errorBox = el('div');

  const refreshTotals = () => {
    const { totals, unknown } = nutrition.sumNutrients(
      d.items.map((i) => nutrition.nutrientsFor(i.food, i.amount)),
    );
    const part = (key, unit) => {
      if (unknown[key] === d.items.length) return `– ${unit}`;
      const mark = unknown[key] ? '+?' : '';
      const v =
        key === 'calories' ? ui.fmtKcal(totals[key]) : ui.fmtGrams(totals[key]);
      return `${v}${mark} ${unit}`;
    };
    totalsLine.textContent =
      `Total ${part('calories', 'kcal')} · P ${part('protein', 'g')} · ` +
      `C ${part('carbs', 'g')} · F ${part('fat', 'g')}`;
  };
  const renderItems = () => {
    list.replaceChildren(
      ...d.items.map((item) =>
        itemCard(item, {
          onChange: refreshTotals,
          onRemove: d.items.length > 1 && !editing
            ? () => {
                d.items = d.items.filter((i) => i !== item);
                renderItems();
              }
            : null,
        }),
      ),
    );
    refreshTotals();
  };
  renderItems();

  const anyEstimate = d.items.some((i) => i.estimate);
  const mealSelect = el(
    'select',
    {
      class: 'input',
      value: d.meal,
      onchange: (e) => {
        d.meal = e.target.value;
      },
    },
    draft.MEALS.map(([key, label]) => el('option', { value: key }, label)),
  );
  const dateInput = el('input', {
    type: 'date',
    class: 'input',
    value: d.date,
    onchange: (e) => {
      // A cleared date box would otherwise show blank but save the old date.
      if (dates.isValidKey(e.target.value)) d.date = e.target.value;
      else e.target.value = d.date;
    },
  });

  let saving = false;
  const save = async (e) => {
    // Ignore a second tap while the first save is still writing.
    if (saving) return;
    const problems = validate(d.items);
    errorBox.replaceChildren(
      ...problems.map((p) => ui.notice(p, 'error')),
    );
    if (problems.length) {
      errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    saving = true;
    const button = e.currentTarget;
    button.disabled = true;
    try {
      await saveDraft(d);
    } catch {
      saving = false;
      button.disabled = false;
      errorBox.replaceChildren(
        ui.notice('Saving failed. Nothing was saved; try again.', 'error'),
      );
      return;
    }
    db.requestPersistence();
    const date = d.date;
    draft.clearDraft();
    ui.toast(editing ? 'Entry updated' : 'Saved to diary');
    location.hash = `#/today?date=${date}`;
  };

  ui.mount(
    root,
    ui.pageHeader(editing ? 'Edit entry' : 'Review', { back: backHash }),
    anyEstimate
      ? ui.notice(
          'These values are AI estimates. Check names, amounts and numbers ' +
            'before saving.',
          'warn',
        )
      : null,
    list,
    el(
      'section',
      { class: 'card' },
      el(
        'div',
        { class: 'row-2' },
        ui.field('Meal', mealSelect),
        ui.field('Date', dateInput),
      ),
      totalsLine,
    ),
    errorBox,
    el(
      'div',
      { class: 'actions' },
      el(
        'button',
        { type: 'button', class: 'button primary', onclick: save },
        editing
          ? 'Save changes'
          : `Save ${d.items.length} item${d.items.length > 1 ? 's' : ''}`,
      ),
      editing
        ? el(
            'button',
            {
              type: 'button',
              class: 'button danger-outline',
              onclick: async () => {
                const ok = await ui.confirmSheet('Delete this entry?', {
                  confirmLabel: 'Delete',
                  destructive: true,
                });
                if (!ok) return;
                await db.deleteOne('entries', d.entry.id);
                draft.clearDraft();
                ui.toast('Entry deleted');
                location.hash = `#/today?date=${d.entry.date}`;
              },
            },
            'Delete entry',
          )
        : null,
      el(
        'a',
        {
          class: 'button secondary',
          href: backHash,
          onclick: () => draft.clearDraft(),
        },
        'Cancel',
      ),
    ),
  );
}

/**
 * Build the editor card for one item. Mutates `item` as the user types.
 *
 * @param item - A draft item.
 * @param handlers - `{ onChange, onRemove }`.
 * @returns The card element.
 */
function itemCard(item, { onChange, onRemove }) {
  const nutrientInputs = {};

  const syncNutrients = () => {
    const n = nutrition.nutrientsFor(item.food, item.amount);
    for (const [key] of NUTRIENT_FIELDS) {
      const input = nutrientInputs[key];
      if (document.activeElement !== input) {
        input.value = ui.fmtNumber(n[key], key === 'calories' ? 0 : 1);
      }
    }
    onChange();
  };

  const nameInput = el('input', {
    type: 'text',
    class: 'input',
    value: item.name,
    autocomplete: 'off',
    placeholder: 'Food name',
    oninput: (e) => {
      item.name = e.target.value;
    },
  });

  const amountInput = ui.numberInput({
    value: ui.fmtNumber(item.amount.value, 2),
    'aria-label': 'Amount',
    oninput: (e) => {
      const v = ui.parseNumber(e.target.value);
      item.amount = { ...item.amount, value: v };
      const valid = v > 0 && v <= MAX_AMOUNT;
      e.target.classList.toggle('invalid', !valid);
      // Nutrient edits need a valid amount to solve against, so lock
      // them instead of silently dropping what the user types.
      for (const input of Object.values(nutrientInputs)) {
        input.disabled = !valid;
      }
      syncNutrients();
    },
  });

  const unitSelect = el('select', {
    class: 'input',
    'aria-label': 'Unit',
    onchange: (e) => {
      item.amount = nutrition.convertAmount(
        item.food,
        item.amount,
        e.target.value,
      );
      amountInput.value = ui.fmtNumber(item.amount.value, 2);
      syncNutrients();
    },
  });
  const fillUnits = () => {
    unitSelect.replaceChildren(
      ...nutrition.unitsFor(item.food).map((u) =>
        el('option', { value: u }, unitLabel(item.food, u)),
      ),
    );
    unitSelect.value = item.amount.unit;
  };
  fillUnits();

  const servingInput = ui.numberInput({
    value: ui.fmtNumber(item.food.servingGrams, 1),
    placeholder: 'Optional',
    oninput: (e) => {
      const v = ui.parseNumber(e.target.value);
      item.food = nutrition.withServingGrams(item.food, v > 0 ? v : null);
      if (!nutrition.unitsFor(item.food).includes(item.amount.unit)) {
        item.amount = { value: 1, unit: 'serving' };
        amountInput.value = '1';
      }
      fillUnits();
      syncNutrients();
    },
  });

  const grid = el(
    'div',
    { class: 'nutrient-grid' },
    NUTRIENT_FIELDS.map(([key, label, unit]) => {
      const input = ui.numberInput({
        placeholder: 'Unknown',
        'aria-label': `${label} (${unit})`,
        oninput: (e) => {
          const v = ui.parseNumber(e.target.value);
          e.target.classList.toggle('invalid', Number.isNaN(v));
          if (Number.isNaN(v)) return;
          item.food = nutrition.withNutrientAt(item.food, item.amount, key, v);
          onChange();
        },
        onblur: syncNutrients,
      });
      nutrientInputs[key] = input;
      return ui.field(`${label} (${unit})`, input);
    }),
  );

  const metaBits = [
    item.brand,
    draft.SOURCE_LABELS[item.source],
    item.confidence ? `confidence: ${item.confidence}` : null,
  ].filter(Boolean);

  const card = el(
    'section',
    { class: 'card item-card' },
    el(
      'div',
      { class: 'item-head' },
      item.estimate ? el('span', { class: 'badge' }, 'Estimate') : null,
      el('span', { class: 'subtle' }, metaBits.join(' · ')),
      onRemove
        ? el(
            'button',
            {
              type: 'button',
              class: 'icon-button',
              'aria-label': 'Remove item',
              onclick: onRemove,
            },
            ui.icon('close'),
          )
        : null,
    ),
    ui.field('Name', nameInput),
    el(
      'div',
      { class: 'field' },
      el('span', { class: 'label' }, 'Amount'),
      el('div', { class: 'amount-row' }, amountInput, unitSelect),
    ),
    // Only manual entries lack a known weight; for AI estimates the
    // serving weight is the estimated portion and shouldn't be edited.
    item.food.basis === 'serving' && item.source === 'manual'
      ? ui.field(
          'Grams per serving',
          servingInput,
          'Add this to log by weight instead of servings.',
        )
      : null,
    grid,
    el(
      'p',
      { class: 'hint' },
      'Values are for the amount above. Leave a box empty if unknown.',
    ),
  );
  syncNutrients();
  return card;
}

/**
 * Label a unit option, e.g. "serving (30 g)".
 *
 * @param food - A canonical food.
 * @param unit - 'g' or 'serving'.
 * @returns The label.
 */
function unitLabel(food, unit) {
  if (unit === 'g') return 'grams';
  const bits = [];
  if (food.servingLabel) bits.push(food.servingLabel);
  if (food.servingGrams) bits.push(`${ui.fmtNumber(food.servingGrams)} g`);
  return bits.length ? `servings (${bits.join(', ')})` : 'servings';
}

/**
 * List problems that block saving.
 *
 * @param items - Draft items.
 * @returns Messages; empty when valid.
 */
function validate(items) {
  const problems = [];
  items.forEach((item, i) => {
    const which = items.length > 1 ? `Item ${i + 1}: ` : '';
    if (!item.name.trim()) problems.push(`${which}Enter a name.`);
    if (!(item.amount.value > 0) || item.amount.value > MAX_AMOUNT) {
      problems.push(`${which}Enter an amount between 0 and ${MAX_AMOUNT}.`);
    }
  });
  return problems;
}

/**
 * Write the draft's items to the diary.
 *
 * @param d - The draft.
 */
async function saveDraft(d) {
  const now = Date.now();
  const existing = d.mode === 'edit' ? d.entry : null;
  const entries = d.items.map((item, i) => ({
    id: existing?.id ?? crypto.randomUUID(),
    date: d.date,
    meal: d.meal,
    name: item.name.trim(),
    brand: item.brand,
    source: item.source,
    estimate: item.estimate,
    confidence: item.confidence,
    barcode: item.barcode,
    fdcId: item.fdcId,
    food: item.food,
    amount: item.amount,
    nutrients: nutrition.roundNutrients(
      nutrition.nutrientsFor(item.food, item.amount),
    ),
    // Offset keeps items from one save in their listed order.
    createdAt: existing?.createdAt ?? now + i,
    updatedAt: now,
  }));
  // One transaction: either every item is saved or none are.
  await db.putMany('entries', entries);
}

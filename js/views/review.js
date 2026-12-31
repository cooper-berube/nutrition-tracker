/**
 * Review screen ("Look right?"): check and adjust draft items before saving,
 * or edit a saved entry.
 *
 * Routes: `#/review` shows the current draft (`?edit=0` opens the editor for
 * the first item); `#/entry/<id>` loads a saved entry in edit mode.
 */

import * as db from '../db.js';
import * as draft from '../draft.js';
import * as dates from '../lib/dates.js';
import * as nutrition from '../lib/nutrition.js';
import * as ui from '../ui/components.js';
import * as photo from '../ui/photo.js';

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
 * @param route - `{ arg, params }`: arg is an entry id when editing.
 * @returns A cleanup function.
 */
export async function render(root, { arg, params }) {
  const d = await loadDraft(root, arg);
  if (!d) return undefined;

  const editing = d.mode === 'edit';
  const backHash = editing
    ? `#/meal/${d.meal}?date=${d.date}`
    : `#/add?date=${d.date}&meal=${d.meal}`;
  const summary = el('div', { class: 'summary' });
  const list = el('ul', { class: 'review-list' });
  const whenRow = el('div');
  const errorBox = el('div', { 'aria-live': 'polite' });
  const saveButton = el('button', { type: 'button', class: 'button primary' });
  let photoUrl = null;

  const isValidAmount = (a) => a.value > 0 && a.value <= MAX_AMOUNT;
  const mealLabel = () =>
    draft.MEALS.find(([key]) => key === d.meal)[1].toLowerCase();

  const paintSummary = () => {
    const { totals, unknown } = nutrition.sumNutrients(
      d.items.map((i) => nutrition.nutrientsFor(i.food, i.amount)),
    );
    const n = d.items.length;
    const part = (key, name) =>
      unknown[key] === n
        ? `${name} unknown`
        : `${name} ${ui.fmtGrams(totals[key])}${unknown[key] ? '+' : ''} g`;
    const anyEstimate = d.items.some((i) => i.estimate);
    ui.replace(
      summary,
      el(
        'p',
        { class: 'summary-number' },
        unknown.calories === n ? '?' : ui.fmtKcal(totals.calories),
        unknown.calories && unknown.calories < n ? '+' : '',
        el(
          'span',
          { class: 'summary-unit' },
          anyEstimate ? ' calories, estimated' : ' calories',
        ),
      ),
      el(
        'p',
        { class: 'subtle' },
        [
          part('protein', 'Protein'),
          part('carbs', 'carbs'),
          part('fat', 'fat'),
        ].join(', '),
      ),
      unknown.calories
        ? el(
            'p',
            { class: 'hint' },
            'Some calories are unknown and not counted. Tap an item to ' +
              'add them.',
          )
        : null,
    );
    saveButton.textContent = editing
      ? 'Save changes'
      : `Save to ${mealLabel()}`;
  };

  const paintList = () => {
    list.replaceChildren(
      ...d.items.map((item) =>
        itemRow(item, {
          valid: isValidAmount(item.amount),
          onStep: (direction) => {
            item.amount = nutrition.stepAmount(
              isValidAmount(item.amount)
                ? item.amount
                : { ...item.amount, value: 0 },
              direction,
            );
            paintList();
            paintSummary();
          },
          onOpen: () => openEditor(item),
        }),
      ),
    );
  };

  const openEditor = (item) => {
    const canRemove = !editing && d.items.length > 1;
    let close = null;
    const editor = itemEditor(item, {
      onChange: paintSummary,
      onRemove: canRemove
        ? () => {
            d.items = d.items.filter((i) => i !== item);
            close();
          }
        : null,
    });
    close = ui.openSheet(item.name.trim() || 'Food', editor, {
      onClose: () => {
        paintList();
        paintSummary();
      },
    });
  };

  const paintWhen = () => {
    const label = draft.MEALS.find(([key]) => key === d.meal)[1];
    ui.replace(
      whenRow,
      el(
        'button',
        { type: 'button', class: 'when-row', onclick: openWhen },
        el('span', { class: 'subtle' }, 'Logging to'),
        el(
          'span',
          { class: 'when-value' },
          `${label}, ${dates.labelForKey(d.date)}`,
        ),
        ui.icon('next'),
      ),
    );
  };

  const openWhen = () => {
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
    ui.openSheet(
      'Meal and day',
      [
        ui.segmented('review-meal', draft.MEALS, d.meal, (meal) => {
          d.meal = meal;
        }),
        ui.field('Day', dateInput),
      ],
      {
        onClose: () => {
          paintWhen();
          paintSummary();
        },
      },
    );
  };

  let saving = false;
  saveButton.addEventListener('click', async () => {
    // Ignore a second tap while the first save is still writing.
    if (saving) return;
    const problems = validate(d.items);
    ui.replace(errorBox, problems.map((p) => ui.notice(p, 'error')));
    if (problems.length) {
      errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    saving = true;
    saveButton.disabled = true;
    try {
      await saveDraft(d);
    } catch {
      saving = false;
      saveButton.disabled = false;
      ui.replace(
        errorBox,
        ui.notice('Saving failed. Nothing was saved; try again.', 'error'),
      );
      return;
    }
    db.requestPersistence();
    const date = d.date;
    draft.clearDraft();
    ui.toast(editing ? 'Entry updated' : 'Saved');
    location.hash = `#/today?date=${date}`;
  });

  const retake = photo.photoPicker(
    (p) => {
      draft.setPendingPhoto(p);
      location.replace(`#/ai?mode=photo&date=${d.date}&meal=${d.meal}`);
    },
    (message) => ui.replace(errorBox, ui.notice(message, 'error')),
  );

  let photoEl = null;
  if (d.photo) {
    photoUrl = URL.createObjectURL(d.photo.blob);
    photoEl = el('img', {
      class: 'meal-photo',
      src: photoUrl,
      alt: 'Your meal',
    });
  }

  const anyEstimate = d.items.some((i) => i.estimate);
  let headerAction;
  if (d.photo && !editing) {
    headerAction = ui.headerAction('Retake', retake.open);
  } else {
    headerAction = ui.headerAction('Cancel', () => {
      draft.clearDraft();
      location.hash = backHash;
    });
  }

  ui.mount(
    root,
    ui.pageHeader(editing ? 'Edit entry' : 'Look right?', {
      action: headerAction,
    }),
    retake.input,
    photoEl,
    summary,
    anyEstimate
      ? el(
          'p',
          { class: 'hint' },
          'AI estimates can be off. Adjust amounts with − and +, or tap a ' +
            'food to fix its name and numbers.',
        )
      : null,
    list,
    editing
      ? null
      : el(
          'button',
          {
            type: 'button',
            class: 'link add-missed',
            onclick: () => {
              const item = draft.makeItem({ source: 'manual' });
              d.items.push(item);
              paintList();
              paintSummary();
              openEditor(item);
            },
          },
          anyEstimate ? 'Add something it missed' : 'Add another food',
        ),
    whenRow,
    errorBox,
    saveButton,
    editing
      ? el(
          'button',
          {
            type: 'button',
            class: 'link danger center-link',
            onclick: async () => {
              const ok = await ui.confirmSheet('Delete this entry?', {
                confirmLabel: 'Delete',
                destructive: true,
              });
              if (!ok) return;
              await db.deleteOne('entries', d.entry.id);
              draft.clearDraft();
              ui.toast('Entry deleted');
              location.hash = `#/meal/${d.entry.meal}?date=${d.entry.date}`;
            },
          },
          'Delete entry',
        )
      : null,
  );
  paintList();
  paintSummary();
  paintWhen();
  const first = Number(params.get('edit'));
  if (params.has('edit') && d.items[first]) openEditor(d.items[first]);

  return () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
  };
}

/**
 * Load the draft to review: a saved entry, or the current draft.
 *
 * @param root - Container, used for the missing-entry message.
 * @param arg - Entry id, or empty for the current draft.
 * @returns The draft, or null if there is nothing to show.
 */
async function loadDraft(root, arg) {
  if (arg) {
    const entry = await db.getOne('entries', arg);
    if (!entry) {
      ui.mount(
        root,
        ui.pageHeader('Entry', { back: '#/today', backLabel: 'Today' }),
        ui.notice('This entry no longer exists.', 'warn'),
      );
      return null;
    }
    return draft.setDraft({
      date: entry.date,
      meal: entry.meal,
      mode: 'edit',
      entry,
      items: [draft.makeItem({ ...entry })],
    });
  }
  const d = draft.getDraft();
  if (!d || d.items.length === 0) {
    location.replace('#/today');
    return null;
  }
  return d;
}

/**
 * Describe an amount briefly, e.g. "150 g" or "1.5 servings".
 *
 * @param food - A canonical food.
 * @param amount - `{ value, unit }`.
 * @returns The label.
 */
function amountLabel(food, amount) {
  const v = amount.value;
  if (amount.unit === 'g') return `${ui.fmtNumber(v, 0)} g`;
  if (v === 1 && food.servingLabel && food.servingLabel !== 'AI portion') {
    return food.servingLabel;
  }
  return `${ui.fmtNumber(v, 2)} serving${v === 1 ? '' : 's'}`;
}

/**
 * Build one review row: name and calories, and a − amount + stepper.
 *
 * @param item - A draft item.
 * @param handlers - `{ valid, onStep, onOpen }`.
 * @returns The list item.
 */
function itemRow(item, { valid, onStep, onOpen }) {
  const kcal = valid
    ? nutrition.nutrientsFor(item.food, item.amount).calories
    : null;
  const name = item.name.trim();
  const amountText = valid ? amountLabel(item.food, item.amount) : '–';
  return el(
    'li',
    { class: 'review-row' },
    el(
      'button',
      {
        type: 'button',
        class: 'review-main',
        'aria-label': `Edit ${name || 'unnamed food'}`,
        onclick: onOpen,
      },
      el(
        'span',
        { class: name ? 'food-name' : 'food-name missing' },
        name || 'Add a name',
      ),
      el(
        'span',
        { class: 'food-meta' },
        kcal === null ? 'calories unknown' : `${ui.fmtKcal(kcal)} cal`,
      ),
    ),
    el(
      'div',
      { class: 'stepper' },
      el(
        'button',
        {
          type: 'button',
          class: 'step-button',
          'aria-label': `Less ${name || 'food'}`,
          onclick: () => onStep(-1),
        },
        '−',
      ),
      el(
        'span',
        { class: 'step-value', 'aria-live': 'polite' },
        amountText,
      ),
      el(
        'button',
        {
          type: 'button',
          class: 'step-button',
          'aria-label': `More ${name || 'food'}`,
          onclick: () => onStep(1),
        },
        '+',
      ),
    ),
  );
}

/**
 * Build the full editor for one item. Mutates `item` as the user types.
 *
 * @param item - A draft item.
 * @param handlers - `{ onChange, onRemove }`.
 * @returns The editor element.
 */
function itemEditor(item, { onChange, onRemove }) {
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

  const setAmountValid = (valid) => {
    amountInput.classList.toggle('invalid', !valid);
    // Nutrient edits need a valid amount to solve against, so lock them
    // instead of silently dropping what the user types.
    for (const input of Object.values(nutrientInputs)) {
      input.disabled = !valid;
    }
  };

  const amountInput = ui.numberInput({
    value: ui.fmtNumber(item.amount.value, 2),
    'aria-label': 'Amount',
    oninput: (e) => {
      const v = ui.parseNumber(e.target.value);
      item.amount = { ...item.amount, value: v };
      setAmountValid(v > 0 && v <= MAX_AMOUNT);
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
    item.estimate ? 'Estimate' : null,
    item.brand,
    draft.SOURCE_LABELS[item.source],
    item.confidence ? `${item.confidence} confidence` : null,
  ].filter(Boolean);

  const editor = el(
    'div',
    { class: 'item-editor' },
    el('p', { class: 'subtle' }, metaBits.join(' · ')),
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
    onRemove
      ? el(
          'button',
          {
            type: 'button',
            class: 'link danger center-link',
            onclick: onRemove,
          },
          'Remove this food',
        )
      : null,
  );
  syncNutrients();
  setAmountValid(item.amount.value > 0 && item.amount.value <= MAX_AMOUNT);
  return editor;
}

/**
 * Label a unit option, e.g. "servings (1 cup, 30 g)".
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
    const which = items.length > 1 ? `Food ${i + 1}: ` : '';
    if (!item.name.trim()) {
      problems.push(`${which}Tap the food to add a name.`);
    }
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

/** Goals screen: manual daily targets and an optional calorie estimate. */

import * as db from '../db.js';
import * as bmr from '../lib/bmr.js';
import * as units from '../lib/units.js';
import * as prefs from '../prefs.js';
import * as ui from '../ui/components.js';

const { el } = ui;

/** The tab this view belongs to. */
export const tab = 'settings';

/**
 * Render the goals screen.
 *
 * @param root - Container element.
 */
export async function render(root) {
  const [goals, settings, profile] = await Promise.all([
    prefs.getGoals(),
    prefs.getSettings(),
    db.getMeta('profile', {}),
  ]);
  const waterUnit = settings.waterUnit;

  const inputs = {
    calories: ui.numberInput({ value: ui.fmtNumber(goals.calories, 0) }),
    protein: ui.numberInput({ value: ui.fmtNumber(goals.protein, 0) }),
    carbs: ui.numberInput({ value: ui.fmtNumber(goals.carbs, 0) }),
    fat: ui.numberInput({ value: ui.fmtNumber(goals.fat, 0) }),
    water: ui.numberInput({
      value:
        goals.waterMl === null
          ? ''
          : ui.fmtNumber(units.fromMl(goals.waterMl, waterUnit), 0),
    }),
  };
  const errorBox = el('div');

  const save = async () => {
    const parsed = {};
    for (const [key, input] of Object.entries(inputs)) {
      const v = ui.parseNumber(input.value);
      if (Number.isNaN(v) || (v !== null && v <= 0)) {
        errorBox.replaceChildren(
          ui.notice('Goals must be positive numbers, or left empty.', 'error'),
        );
        input.focus();
        return;
      }
      parsed[key] = v === null ? null : Math.round(v);
    }
    const { water, ...rest } = parsed;
    await prefs.updateGoals({
      ...rest,
      waterMl: water === null ? null : Math.round(units.toMl(water, waterUnit)),
    });
    ui.toast('Goals saved');
    location.hash = '#/today';
  };

  ui.mount(
    root,
    ui.pageHeader('Goals', { back: '#/settings', backLabel: 'Settings' }),
    el(
      'section',
      { class: 'card' },
      el('h2', null, 'Daily targets'),
      ui.field('Calories (kcal)', inputs.calories),
      el(
        'div',
        { class: 'row-3' },
        ui.field('Protein (g)', inputs.protein),
        ui.field('Carbs (g)', inputs.carbs),
        ui.field('Fat (g)', inputs.fat),
      ),
      ui.field(`Water (${waterUnit === 'oz' ? 'fl oz' : 'ml'})`, inputs.water),
    ),
    errorBox,
    el(
      'button',
      { type: 'button', class: 'button primary', onclick: save },
      'Save goals',
    ),
    calculator(profile, settings.weightUnit, inputs),
  );
}

/**
 * Build the Mifflin-St Jeor estimate card.
 *
 * @param profile - Saved calculator inputs.
 * @param weightUnit - 'lb' or 'kg'; 'lb' also uses feet and inches.
 * @param goalInputs - The target inputs to fill when the user accepts.
 * @returns The card.
 */
function calculator(profile, weightUnit, goalInputs) {
  const imperial = weightUnit === 'lb';
  const state = {
    sex: profile.sex ?? 'female',
    activity: profile.activity ?? 'light',
    goal: profile.goal ?? 'maintain',
  };
  const heightFt = imperial && profile.heightCm
    ? units.cmToFtIn(profile.heightCm)
    : null;
  const f = {
    age: ui.numberInput({ value: profile.age ?? '' }),
    weight: ui.numberInput({
      value: profile.weightKg
        ? ui.fmtNumber(units.fromKg(profile.weightKg, weightUnit), 1)
        : '',
    }),
    cm: ui.numberInput({ value: profile.heightCm ?? '' }),
    ft: ui.numberInput({
      value: heightFt?.feet ?? '',
      'aria-label': 'Feet',
      placeholder: 'ft',
    }),
    in: ui.numberInput({
      value: heightFt ? ui.fmtNumber(heightFt.inches, 1) : '',
      'aria-label': 'Inches',
      placeholder: 'in',
    }),
  };
  const select = (key, options) =>
    el(
      'select',
      {
        class: 'input',
        value: state[key],
        onchange: (e) => {
          state[key] = e.target.value;
        },
      },
      Object.entries(options).map(([k, v]) =>
        el('option', { value: k }, v.label),
      ),
    );
  const result = el('div', { 'aria-live': 'polite' });

  const calculate = async () => {
    const num = (input) => ui.parseNumber(input.value) ?? Number.NaN;
    const weight = num(f.weight);
    const heightCm = imperial
      ? units.ftInToCm(num(f.ft), ui.parseNumber(f.in.value) ?? 0)
      : num(f.cm);
    const input = {
      sex: state.sex,
      age: num(f.age),
      weightKg: Number.isNaN(weight) ? weight : units.toKg(weight, weightUnit),
      heightCm,
      activity: state.activity,
      goal: state.goal,
    };
    let est;
    try {
      est = bmr.estimateCalories(input);
    } catch (err) {
      result.replaceChildren(ui.notice(err.message, 'error'));
      return;
    }
    await db.setMeta('profile', {
      sex: input.sex,
      age: input.age,
      weightKg: input.weightKg,
      heightCm: Math.round(input.heightCm * 10) / 10,
      activity: input.activity,
      goal: input.goal,
    });
    const macros = bmr.macroGrams(est.calories);
    result.replaceChildren(
      el(
        'div',
        { class: 'estimate' },
        el('p', { class: 'badge' }, 'Estimate'),
        el(
          'p',
          { class: 'estimate-number' },
          `${ui.fmtKcal(est.calories)} kcal/day`,
        ),
        el(
          'p',
          { class: 'subtle' },
          `BMR ${ui.fmtKcal(est.bmr)} · maintenance about ` +
            `${ui.fmtKcal(est.tdee)} kcal. Suggested split: ` +
            `${macros.protein} g protein, ${macros.carbs} g carbs, ` +
            `${macros.fat} g fat (30/40/30).`,
        ),
        el(
          'p',
          { class: 'hint' },
          'Mifflin-St Jeor is a population average; your real needs may ' +
            'differ by 10% or more. Adjust based on how your weight changes.',
        ),
        est.calories < est.bmr
          ? ui.notice(
              'This target is below your estimated BMR. Consider a smaller ' +
                'deficit or talk to a professional.',
              'warn',
            )
          : null,
        el(
          'button',
          {
            type: 'button',
            class: 'button secondary',
            onclick: () => {
              goalInputs.calories.value = String(est.calories);
              goalInputs.protein.value = String(macros.protein);
              goalInputs.carbs.value = String(macros.carbs);
              goalInputs.fat.value = String(macros.fat);
              ui.toast('Filled in. Edit if you like, then Save goals.');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            },
          },
          'Use these numbers',
        ),
      ),
    );
  };

  return el(
    'section',
    { class: 'card' },
    el('h2', null, 'Estimate my calories'),
    el(
      'p',
      { class: 'subtle' },
      'Optional. Uses the Mifflin-St Jeor equation.',
    ),
    el(
      'div',
      { class: 'field' },
      el('span', { class: 'label' }, 'Sex'),
      ui.segmented(
        'sex',
        [
          ['female', 'Female'],
          ['male', 'Male'],
        ],
        state.sex,
        (v) => {
          state.sex = v;
        },
      ),
    ),
    el(
      'div',
      { class: 'row-2' },
      ui.field('Age', f.age),
      ui.field(`Weight (${weightUnit})`, f.weight),
    ),
    imperial
      ? el(
          'div',
          { class: 'field' },
          el('span', { class: 'label' }, 'Height (ft, in)'),
          el('div', { class: 'row-2' }, f.ft, f.in),
        )
      : ui.field('Height (cm)', f.cm),
    ui.field('Activity', select('activity', bmr.ACTIVITY_LEVELS)),
    ui.field('Goal', select('goal', bmr.GOAL_ADJUSTMENTS)),
    el(
      'button',
      { type: 'button', class: 'button secondary', onclick: calculate },
      'Calculate estimate',
    ),
    result,
  );
}

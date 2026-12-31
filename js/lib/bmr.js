/**
 * Calorie goal estimates using the Mifflin-St Jeor equation.
 *
 * These are population estimates, not measurements, and the UI labels them
 * that way. The user can always edit the result.
 */

/** Activity multipliers applied to BMR to estimate daily energy use. */
export const ACTIVITY_LEVELS = {
  sedentary: { factor: 1.2, label: 'Sedentary (little exercise)' },
  light: { factor: 1.375, label: 'Light (1–3 days/week)' },
  moderate: { factor: 1.55, label: 'Moderate (3–5 days/week)' },
  active: { factor: 1.725, label: 'Active (6–7 days/week)' },
  veryActive: { factor: 1.9, label: 'Very active (hard daily training)' },
};

/** Daily calorie adjustments for each weight goal. */
export const GOAL_ADJUSTMENTS = {
  lose: { kcal: -500, label: 'Lose (about 0.5 kg / 1 lb a week)' },
  maintain: { kcal: 0, label: 'Maintain' },
  gain: { kcal: 300, label: 'Gain slowly' },
};

/** Default share of calories from each macro, in percent. */
export const DEFAULT_SPLIT = { protein: 30, carbs: 40, fat: 30 };

/** Energy per gram of each macro. */
export const KCAL_PER_GRAM = { protein: 4, carbs: 4, fat: 9 };

function requirePositive(name, value) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive number`);
  }
}

/**
 * Estimate basal metabolic rate with Mifflin-St Jeor.
 *
 * @param input - Body measurements.
 * @param input.sex - 'male' or 'female'.
 * @param input.weightKg - Body weight in kilograms.
 * @param input.heightCm - Height in centimetres.
 * @param input.age - Age in years.
 * @returns BMR in kcal per day.
 * @throws RangeError if any input is missing or out of range.
 */
export function mifflinStJeor({ sex, weightKg, heightCm, age }) {
  requirePositive('Weight', weightKg);
  requirePositive('Height', heightCm);
  requirePositive('Age', age);
  if (sex !== 'male' && sex !== 'female') {
    throw new RangeError('Sex must be male or female');
  }
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === 'male' ? base + 5 : base - 161;
}

/**
 * Estimate a daily calorie goal.
 *
 * @param input - Measurements plus `activity` and `goal` keys from
 *     ACTIVITY_LEVELS and GOAL_ADJUSTMENTS.
 * @returns `{ bmr, tdee, calories }`, each rounded to whole kcal.
 * @throws RangeError for invalid inputs.
 */
export function estimateCalories(input) {
  const level = ACTIVITY_LEVELS[input.activity];
  const goal = GOAL_ADJUSTMENTS[input.goal];
  if (!level) throw new RangeError('Choose an activity level');
  if (!goal) throw new RangeError('Choose a goal');
  const bmr = mifflinStJeor(input);
  const tdee = bmr * level.factor;
  return {
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    calories: Math.round(tdee + goal.kcal),
  };
}

/**
 * Turn a calorie goal and percentage split into macro grams.
 *
 * @param calories - Daily calories.
 * @param split - Percent of calories from protein, carbs and fat.
 * @returns Whole grams of protein, carbs and fat.
 */
export function macroGrams(calories, split = DEFAULT_SPLIT) {
  const out = {};
  for (const key of ['protein', 'carbs', 'fat']) {
    out[key] = Math.round((calories * (split[key] / 100)) / KCAL_PER_GRAM[key]);
  }
  return out;
}

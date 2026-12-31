/** Settings tab: goals, units, API keys and backup. */

import * as db from '../db.js';
import * as backup from '../lib/backup.js';
import * as dates from '../lib/dates.js';
import * as prefs from '../prefs.js';
import * as ui from '../ui/components.js';

const { el } = ui;

/** The tab this view belongs to. */
export const tab = 'settings';

/**
 * Render the settings screen.
 *
 * @param root - Container element.
 */
export async function render(root) {
  const [settings, geminiKey, usdaKey, lastExport] = await Promise.all([
    prefs.getSettings(),
    db.getSecret('geminiKey'),
    db.getSecret('usdaKey'),
    db.getMeta('lastExport'),
  ]);
  const setUnit = (key) => async (value) => {
    await prefs.updateSettings({ [key]: value });
    ui.toast('Saved');
  };

  ui.mount(
    root,
    ui.pageHeader('Settings'),
    el(
      'section',
      { class: 'card list' },
      el(
        'a',
        { class: 'list-row', href: '#/goals' },
        el('span', null, 'Goals and calorie estimate'),
        ui.icon('next'),
      ),
    ),
    el(
      'section',
      { class: 'card' },
      el('h2', null, 'Units'),
      el(
        'div',
        { class: 'field' },
        el('span', { class: 'label' }, 'Body weight'),
        ui.segmented(
          'weightUnit',
          [
            ['lb', 'lb'],
            ['kg', 'kg'],
          ],
          settings.weightUnit,
          setUnit('weightUnit'),
        ),
      ),
      el(
        'div',
        { class: 'field' },
        el('span', { class: 'label' }, 'Water'),
        ui.segmented(
          'waterUnit',
          [
            ['oz', 'fl oz'],
            ['ml', 'ml'],
          ],
          settings.waterUnit,
          setUnit('waterUnit'),
        ),
      ),
    ),
    keysCard(settings, geminiKey, usdaKey),
    backupCard(lastExport),
    el('p', { class: 'hint center' }, 'Macros · data stays on this device'),
  );
}

/**
 * Export all diary data as a JSON file, without API keys.
 *
 * Uses the share sheet on iPhone (Save to Files, AirDrop) when available,
 * otherwise a download. Pass a file prepared before the tap: iOS only
 * allows share() straight after a tap, so loading data first can block it.
 *
 * @param prepared - A file from buildBackupFile, or null to build one now.
 * @returns True if the file was shared or downloaded.
 */
export async function exportBackup(prepared = null) {
  const file = prepared ?? (await buildBackupFile());
  const name = file.name;
  let shared = false;
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      shared = true;
    } catch (err) {
      if (err?.name === 'AbortError') return false;
      // NotAllowedError: the tap "expired" while data loaded. Download.
      if (err?.name !== 'NotAllowedError') throw err;
    }
  }
  if (!shared) downloadFile(file);
  await db.setMeta('lastExport', Date.now());
  return true;
}

/**
 * Build the backup file from the current data.
 *
 * @returns A JSON File named for today's date.
 */
export async function buildBackupFile() {
  const now = new Date();
  const data = backup.makeBackup(await db.readAllData(), now);
  const json = JSON.stringify(data, null, 1);
  return new File([json], backup.backupFileName(now), {
    type: 'application/json',
  });
}

function plural(count, one, many = `${one}s`) {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const a = el('a', { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Build the backup card: export, import with confirmation, last export.
 *
 * @param lastExport - Time of the last export in ms, or null.
 * @returns The card.
 */
function backupCard(lastExport) {
  const status = el('div', { 'aria-live': 'polite' });
  // Data can't change while Settings is open, so prepare the file now.
  let prepared = null;
  buildBackupFile()
    .then((file) => {
      prepared = file;
    })
    .catch(() => {});
  const lastLine = el(
    'p',
    { class: 'subtle' },
    lastExport
      ? `Last export: ${dates.labelForKey(dates.toKey(new Date(lastExport)))}`
      : 'Never exported.',
  );

  const fileInput = el('input', {
    type: 'file',
    accept: 'application/json,.json',
    hidden: true,
    onchange: async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      let parsed;
      try {
        parsed = backup.parseBackup(await file.text());
      } catch (err) {
        const message =
          err instanceof backup.BackupError
            ? err.message
            : "This file couldn't be read.";
        status.replaceChildren(
          ui.notice(`Nothing was imported. ${message}`, 'error'),
        );
        return;
      }
      const c = parsed.counts;
      const when = parsed.exportedAt
        ? ` from ${parsed.exportedAt.toLocaleDateString()}`
        : '';
      const ok = await ui.confirmSheet(
        `Replace all data with this backup${when}?`,
        {
          confirmLabel: 'Replace my data',
          destructive: true,
          detail:
            `It has ${plural(c.entries, 'food entry', 'food entries')} ` +
            `over ${plural(c.days, 'day')}, ${plural(c.weights, 'weight')} ` +
            `and ${plural(c.water, 'water record')}. Everything ` +
            'currently on this device will be replaced and cannot be ' +
            'recovered unless you exported it. API keys are kept.',
        },
      );
      if (!ok) return;
      try {
        await db.replaceAllData(parsed.data);
      } catch {
        status.replaceChildren(
          ui.notice(
            'Import failed. Your existing data was not changed.',
            'error',
          ),
        );
        return;
      }
      ui.toast('Backup restored');
      location.hash = '#/today';
    },
  });

  return el(
    'section',
    { class: 'card', id: 'backup' },
    el('h2', null, 'Backup'),
    el(
      'p',
      { class: 'subtle' },
      'Your diary is stored only on this iPhone. Export a backup regularly ' +
        'and keep it in Files or iCloud Drive. Backups never include API ' +
        'keys.',
    ),
    lastLine,
    el(
      'button',
      {
        type: 'button',
        class: 'button primary',
        onclick: async () => {
          try {
            if (await exportBackup(prepared)) {
              lastLine.textContent = 'Last export: Today';
              ui.toast('Backup exported');
            }
          } catch {
            status.replaceChildren(
              ui.notice("The backup couldn't be exported. Try again.", 'error'),
            );
          }
        },
      },
      'Export backup',
    ),
    el(
      'button',
      {
        type: 'button',
        class: 'button secondary',
        onclick: () => fileInput.click(),
      },
      'Import backup…',
    ),
    fileInput,
    status,
  );
}

/**
 * Build the API keys card. Keys are stored only on this device.
 *
 * @param settings - Current settings, for the Gemini model name.
 * @param geminiKey - The saved Gemini key, or ''.
 * @param usdaKey - The saved USDA key, or ''.
 * @returns The card.
 */
function keysCard(settings, geminiKey, usdaKey) {
  const modelInput = el('input', {
    type: 'text',
    class: 'input',
    autocomplete: 'off',
    autocapitalize: 'off',
    autocorrect: 'off',
    spellcheck: 'false',
    value: settings.geminiModel,
  });
  return el(
    'section',
    { class: 'card' },
    el('h2', null, 'API keys'),
    el(
      'p',
      { class: 'subtle' },
      'Keys are saved only on this device. They are never included in ' +
        'backups. See the README for how to get them.',
    ),
    keyField('Google Gemini API key', 'geminiKey', geminiKey),
    keyField('USDA FoodData Central API key', 'usdaKey', usdaKey),
    ui.field(
      'Gemini model',
      modelInput,
      `Used for photo and description logging. Default: ` +
        `${prefs.DEFAULT_SETTINGS.geminiModel}.`,
    ),
    el(
      'button',
      {
        type: 'button',
        class: 'button secondary',
        onclick: async () => {
          const model = modelInput.value.trim();
          if (!/^[\w.-]+$/.test(model)) {
            ui.toast('Enter a model name like gemini-3.5-flash-lite', {
              error: true,
            });
            return;
          }
          await prefs.updateSettings({ geminiModel: model });
          ui.toast('Model saved');
        },
      },
      'Save model',
    ),
  );
}

/**
 * Build a masked key input with Save and Show controls.
 *
 * @param label - Field label.
 * @param name - Secret name in storage.
 * @param saved - The saved value.
 * @returns The field.
 */
function keyField(label, name, saved) {
  const input = el('input', {
    type: 'text',
    class: 'input masked',
    autocomplete: 'off',
    autocapitalize: 'off',
    autocorrect: 'off',
    spellcheck: 'false',
    placeholder: 'Paste key',
    value: saved,
  });
  const status = el(
    'p',
    { class: 'hint' },
    saved ? 'Saved on device.' : 'Not set.',
  );
  return el(
    'div',
    { class: 'field' },
    el('label', { for: `key-${name}` }, label),
    el(
      'div',
      { class: 'key-row' },
      Object.assign(input, { id: `key-${name}` }),
      el(
        'button',
        {
          type: 'button',
          class: 'button secondary',
          'aria-label': `Show or hide ${label}`,
          onclick: (e) => {
            const masked = input.classList.toggle('masked');
            e.currentTarget.textContent = masked ? 'Show' : 'Hide';
          },
        },
        'Show',
      ),
    ),
    el(
      'div',
      { class: 'row-2' },
      el(
        'button',
        {
          type: 'button',
          class: 'button primary',
          onclick: async () => {
            try {
              await db.setSecret(name, input.value);
            } catch {
              ui.toast("Couldn't save the key. Try again.", { error: true });
              return;
            }
            const has = Boolean(input.value.trim());
            status.textContent = has ? 'Saved on device.' : 'Not set.';
            ui.toast(has ? 'Key saved' : 'Key removed');
          },
        },
        'Save',
      ),
      el(
        'button',
        {
          type: 'button',
          class: 'button secondary',
          onclick: async () => {
            try {
              await db.setSecret(name, '');
            } catch {
              ui.toast("Couldn't remove the key. Try again.", { error: true });
              return;
            }
            input.value = '';
            status.textContent = 'Not set.';
            ui.toast('Key removed');
          },
        },
        'Remove',
      ),
    ),
    status,
  );
}

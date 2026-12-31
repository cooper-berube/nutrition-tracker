/**
 * Small DOM helpers shared by the views.
 *
 * Text from APIs is always added as text nodes, never as HTML, so food names
 * from Open Food Facts, USDA or Gemini cannot inject markup.
 */

const ICONS = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  camera:
    '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  text: '<svg viewBox="0 0 24 24"><path d="M5 6h14M5 11h14M5 16h9"/></svg>',
  barcode:
    '<svg viewBox="0 0 24 24"><path d="M4 6v12M7 6v12M11 6v12M14 6v12M17 6v12M20 6v12"/></svg>',
  search:
    '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  water:
    '<svg viewBox="0 0 24 24"><path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

/**
 * Create an element with properties and children.
 *
 * Props: `class`, `dataset`, `style` (object), `on<Event>` handlers,
 * `value` (set as a property after children so selects work), booleans as
 * presence attributes, anything else as an attribute.
 *
 * @param tag - Tag name.
 * @param props - Properties, or null.
 * @param children - Nodes, strings, numbers or nested arrays; null skipped.
 * @returns The element.
 */
export function el(tag, props = null, ...children) {
  const node = document.createElement(tag);
  let value;
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k === 'style' && typeof v === 'object') {
      Object.assign(node.style, v);
    } else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === 'value') value = v;
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  appendChildren(node, children);
  if (value !== undefined) node.value = String(value);
  return node;
}

/**
 * Append children to an existing element, skipping null and false.
 *
 * @param node - The parent element.
 * @param children - Nodes, strings or nested arrays.
 */
export function mount(node, ...children) {
  appendChildren(node, children);
}

/**
 * Replace an element's children, skipping null and false.
 *
 * @param node - The parent element.
 * @param children - Nodes, strings or nested arrays.
 */
export function replace(node, ...children) {
  node.replaceChildren();
  appendChildren(node, children);
}

function appendChildren(node, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) appendChildren(node, child);
    else if (child instanceof Node) node.append(child);
    else node.append(document.createTextNode(String(child)));
  }
}

/**
 * Create an inline icon from the built-in set.
 *
 * @param name - Icon name.
 * @returns A span containing the SVG.
 */
export function icon(name) {
  const span = document.createElement('span');
  span.className = 'icon';
  span.setAttribute('aria-hidden', 'true');
  // ICONS holds only constant markup defined above.
  span.innerHTML = ICONS[name] ?? '';
  return span;
}

/**
 * Parse a number typed by the user, accepting a comma decimal separator.
 *
 * @param text - The input text.
 * @returns The number, null for blank input, or NaN if invalid.
 */
export function parseNumber(text) {
  const s = String(text ?? '').trim().replace(',', '.');
  if (s === '') return null;
  if (!/^\d*\.?\d*$/.test(s) || s === '.') return Number.NaN;
  return Number(s);
}

/**
 * Format calories for display; unknown shows as an en dash.
 *
 * @param value - Kilocalories or null.
 * @returns The formatted text.
 */
export function fmtKcal(value) {
  if (value === null || value === undefined) return '–';
  return Math.round(value).toLocaleString();
}

/**
 * Format grams for display: one decimal under 10, else whole numbers.
 *
 * @param value - Grams or null.
 * @returns The formatted text.
 */
export function fmtGrams(value) {
  if (value === null || value === undefined) return '–';
  if (value < 10) return String(Math.round(value * 10) / 10);
  return Math.round(value).toLocaleString();
}

/**
 * Format a plain number with up to the given decimals.
 *
 * @param value - The number, or null.
 * @param digits - Maximum decimals.
 * @returns The formatted text, or an empty string for null.
 */
export function fmtNumber(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) return '';
  const f = 10 ** digits;
  return String(Math.round(value * f) / f);
}

/**
 * Create a numeric text input that shows the decimal keypad on iOS.
 *
 * @param props - Extra element props.
 * @returns The input.
 */
export function numberInput(props = {}) {
  return el('input', {
    type: 'text',
    inputmode: 'decimal',
    autocomplete: 'off',
    class: 'input',
    ...props,
  });
}

/**
 * Create a labelled form field.
 *
 * @param label - Label text.
 * @param control - The input element.
 * @param hint - Optional hint text under the field.
 * @returns The field wrapper.
 */
export function field(label, control, hint = null) {
  const id = control.id || `f-${Math.random().toString(36).slice(2, 9)}`;
  control.id = id;
  return el(
    'div',
    { class: 'field' },
    el('label', { for: id }, label),
    control,
    hint ? el('p', { class: 'hint' }, hint) : null,
  );
}

/**
 * Create a segmented control of radio buttons.
 *
 * @param name - Radio group name.
 * @param options - `[value, label]` pairs.
 * @param selected - The selected value.
 * @param onChange - Called with the new value.
 * @returns The control.
 */
export function segmented(name, options, selected, onChange) {
  return el(
    'div',
    { class: 'segmented', role: 'radiogroup' },
    options.map(([value, label]) => {
      const id = `${name}-${value}`;
      return [
        el('input', {
          type: 'radio',
          name,
          id,
          value,
          checked: value === selected,
          onchange: () => onChange(value),
        }),
        el('label', { for: id }, label),
      ];
    }),
  );
}

/**
 * Create a large-title header with an optional back link and action.
 *
 * @param title - Title text.
 * @param options - `{ back, backLabel, action }`: back is a hash shown as a
 *     small link above the title; action is an element on the right.
 * @returns The header.
 */
export function pageHeader(
  title,
  { back = null, backLabel = 'Back', action = null } = {},
) {
  return el(
    'header',
    { class: 'page-header' },
    back
      ? el('a', { class: 'back-link', href: back }, icon('back'), backLabel)
      : null,
    el('div', { class: 'title-row' }, el('h1', null, title), action),
  );
}

/**
 * Create a text link for a header action, such as Cancel.
 *
 * @param label - Link text.
 * @param target - A hash to navigate to, or a click handler.
 * @returns The link or button.
 */
export function headerAction(label, target) {
  if (typeof target === 'function') {
    return el(
      'button',
      { type: 'button', class: 'header-action', onclick: target },
      label,
    );
  }
  return el('a', { class: 'header-action', href: target }, label);
}

/**
 * Open a bottom sheet with a title, content and a Done button.
 *
 * @param title - Sheet title.
 * @param content - Element(s) to show.
 * @param options - `{ onClose, doneLabel }`.
 * @returns A function that closes the sheet.
 */
export function openSheet(title, content, options = {}) {
  const { onClose = null, doneLabel = 'Done' } = options;
  const opener = document.activeElement;
  const behind = [
    document.getElementById('view'),
    document.querySelector('.tabbar'),
  ];
  const titleId = `sheet-title-${Date.now()}`;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    for (const node of behind) node?.removeAttribute('inert');
    overlay.remove();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', close);
    onClose?.();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  const overlay = el(
    'div',
    {
      class: 'sheet-overlay',
      onclick: (e) => {
        if (e.target === overlay) close();
      },
    },
    el(
      'div',
      {
        class: 'sheet tall',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': titleId,
        tabindex: '-1',
      },
      el(
        'div',
        { class: 'sheet-head' },
        el('h2', { id: titleId }, title),
        headerAction(doneLabel, close),
      ),
      el('div', { class: 'sheet-body' }, content),
    ),
  );
  document.addEventListener('keydown', onKey);
  // Leaving the screen (including the Back gesture) closes the sheet.
  window.addEventListener('hashchange', close);
  document.body.append(overlay);
  // Keep keyboard and screen-reader focus inside the sheet while it's open.
  for (const node of behind) node?.setAttribute('inert', '');
  overlay.querySelector('.sheet').focus({ preventScroll: true });
  return close;
}

let toastTimer = null;

/**
 * Show a brief message at the bottom of the screen.
 *
 * @param message - Text to show.
 * @param options - `{ actionLabel, onAction, duration, error }`.
 */
export function toast(message, options = {}) {
  const { actionLabel, onAction, duration = 4000, error = false } = options;
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const node = el(
    'div',
    { class: error ? 'toast error' : 'toast', role: 'status' },
    el('span', null, message),
    actionLabel
      ? el(
          'button',
          {
            type: 'button',
            class: 'toast-action',
            onclick: () => {
              node.remove();
              onAction?.();
            },
          },
          actionLabel,
        )
      : null,
  );
  document.body.append(node);
  toastTimer = setTimeout(() => node.remove(), duration);
}

/**
 * Ask the user to confirm an action in a bottom sheet.
 *
 * @param message - The question.
 * @param options - `{ confirmLabel, destructive, detail }`.
 * @returns True if confirmed.
 */
export function confirmSheet(message, options = {}) {
  const { confirmLabel = 'OK', destructive = false, detail = null } = options;
  return new Promise((resolve) => {
    const close = (result) => {
      overlay.remove();
      resolve(result);
    };
    const overlay = el(
      'div',
      {
        class: 'sheet-overlay',
        onclick: (e) => {
          if (e.target === overlay) close(false);
        },
      },
      el(
        'div',
        { class: 'sheet', role: 'dialog', 'aria-modal': 'true' },
        el('p', { class: 'sheet-title' }, message),
        detail ? el('p', { class: 'sheet-detail' }, detail) : null,
        el(
          'button',
          {
            type: 'button',
            class: destructive ? 'button danger' : 'button primary',
            onclick: () => close(true),
          },
          confirmLabel,
        ),
        el(
          'button',
          {
            type: 'button',
            class: 'button secondary',
            onclick: () => close(false),
          },
          'Cancel',
        ),
      ),
    );
    document.body.append(overlay);
    overlay.querySelector('.button').focus();
  });
}

/**
 * Create a horizontal progress bar.
 *
 * @param value - Current amount.
 * @param goal - Target amount, or null when no goal is set.
 * @returns The bar element.
 */
export function progressBar(value, goal) {
  const pct = goal ? Math.min(100, (value / goal) * 100) : 0;
  const over = goal ? value > goal : false;
  return el(
    'div',
    { class: over ? 'bar over' : 'bar', role: 'presentation' },
    el('span', { style: { width: `${pct}%` } }),
  );
}

/**
 * Create a notice box for errors, warnings or information.
 *
 * @param text - Message text.
 * @param kind - 'info', 'warn' or 'error'.
 * @param extra - Optional extra children, such as buttons.
 * @returns The notice.
 */
export function notice(text, kind = 'info', ...extra) {
  return el(
    'div',
    { class: `notice ${kind}`, role: kind === 'error' ? 'alert' : null },
    el('p', null, text),
    extra,
  );
}

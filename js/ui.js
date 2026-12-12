// Small DOM helpers and controls shared by the pages.

const SVG_NS = 'http://www.w3.org/2000/svg';

function setAttrs(el, attrs) {
    for (const [k, v] of Object.entries(attrs || {})) {
        if (v === undefined || v === null || v === false) {
            continue;
        }
        if (k === 'class') {
            el.setAttribute('class', v);
        } else if (k.startsWith('on') && typeof v === 'function') {
            el.addEventListener(k.slice(2), v);
        } else if (k === 'dataset') {
            Object.assign(el.dataset, v);
        } else if (k === 'style') {
            Object.assign(el.style, v);  // through the CSSOM, which the page's CSP allows
        } else if (v === true) {
            el.setAttribute(k, '');
        } else {
            el.setAttribute(k, v);
        }
    }
}

function appendAll(el, children) {
    for (const c of children.flat(Infinity)) {
        if (c !== null && c !== undefined && c !== false) {
            el.append(c instanceof Node ? c : document.createTextNode(String(c)));
        }
    }
}

export function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    setAttrs(el, attrs);
    appendAll(el, children);
    return el;
}

export function s(tag, attrs = {}, ...children) {
    const el = document.createElementNS(SVG_NS, tag);
    setAttrs(el, attrs);
    appendAll(el, children);
    return el;
}

export const $ = (sel) => document.querySelector(sel);

// ---------------- icons (24 × 24, stroked) ----------------

const ICONS = {
    mouse: [['rect', { x: 6, y: 3, width: 12, height: 18, rx: 6 }], ['path', { d: 'M12 7v3' }]],
    scroll: [['path', { d: 'M12 4v16M8.5 7.5 12 4l3.5 3.5M8.5 16.5 12 20l3.5-3.5' }]],
    wave: [['path', { d: 'M3 16c2.2 0 3-8 6-8s3.6 8 6 8c1.6 0 2.4-2 3-3.5.4-1 1.2-1.5 3-1.5' }]],
    chip: [['rect', { x: 6, y: 6, width: 12, height: 12, rx: 2 }],
        ['path', { d: 'M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3' }]],
    check: [['path', { d: 'M5 12.5l4.5 4.5L19 7.5' }]],
    lock: [['rect', { x: 5, y: 11, width: 14, height: 9, rx: 2 }], ['path', { d: 'M8 11V8a4 4 0 0 1 8 0v3' }]],
    target: [['circle', { cx: 12, cy: 12, r: 8 }], ['circle', { cx: 12, cy: 12, r: 2.5 }]],
    info: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 11v5M12 7.8v.2' }]],
    undo: [['path', { d: 'M9 14 4 9l5-5' }], ['path', { d: 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11' }]],
    power: [['path', { d: 'M12 3v8' }], ['path', { d: 'M6.6 6.6a7.5 7.5 0 1 0 10.8 0' }]],
    swap: [['path', { d: 'M7 4 3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7' }]],
    arrow: [['path', { d: 'M5 12h14M13 6l6 6-6 6' }]],
    usb: [['path', { d: 'M12 3v15M12 3 9.5 6h5L12 3M7 11v2.5l5 3M17 9v3l-5 3' }], ['circle', { cx: 12, cy: 19.5, r: 1.5 }],
        ['circle', { cx: 7, cy: 10, r: 1 }], ['rect', { x: 16, y: 7, width: 2, height: 2 }]],
    dot: [['circle', { cx: 12, cy: 12, r: 3 }]],
};

export function icon(name, size = 18) {
    return s('svg', {
        class: 'icon', width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        'aria-hidden': 'true', focusable: 'false',
    }, ...(ICONS[name] || []).map(([tag, a]) => s(tag, a)));
}

// ---------------- messages ----------------

export function toast(message, kind = 'info') {
    const el = h('div', { class: `toast ${kind}`, role: kind === 'error' ? 'alert' : 'status' },
        kind === 'ok' && icon('check', 16), kind === 'error' && icon('info', 16), h('span', {}, message));
    $('#toasts').append(el);
    const stay = kind === 'error' ? 7000 : 2600;
    setTimeout(() => el.classList.add('gone'), stay);
    setTimeout(() => el.remove(), stay + 500);
}

export function fail(e) {
    console.error(e);
    toast(e && e.message ? e.message : String(e), 'error');
}

// per-viewer conveniences (button names, buttons seen): may be unavailable
export const store = {
    get(key, fallback) {
        try {
            const v = localStorage.getItem('mt2ui.' + key);
            return v === null ? fallback : JSON.parse(v);
        } catch {
            return fallback;
        }
    },
    set(key, value) {
        try {
            localStorage.setItem('mt2ui.' + key, JSON.stringify(value));
        } catch {
            // ignore
        }
    },
};

// ---------------- layout ----------------

// Every page: what to look at / change on the left, details or a place to try it on the right.
export function page({ title, lead, tools, main, panel, panelLabel, panelFit }) {
    return h('div', { class: 'page' + (panel ? '' : ' no-panel') },
        h('div', { class: 'page-main' },
            h('div', { class: 'page-head' },
                h('div', { class: 'page-title' }, h('h1', {}, title), lead && h('p', {}, lead)),
                tools && h('div', { class: 'page-tools' }, tools)),
            main),
        panel && h('aside', { class: 'page-panel' + (panelFit ? ' fit' : ''), 'aria-label': panelLabel || title }, panel));
}

// a group of setting rows (like the macOS settings app)
export function group(title, sub, ...rows) {
    return h('section', { class: 'group' },
        h('div', { class: 'group-head' }, h('h2', {}, title), sub && h('p', {}, sub)),
        h('div', { class: 'group-body' }, ...rows));
}

export function row(label, sub, control) {
    return h('div', { class: 'row' },
        h('div', { class: 'row-text' }, h('div', { class: 'row-label' }, label), sub && h('div', { class: 'row-sub' }, sub)),
        control && h('div', { class: 'row-control' }, control));
}

// ---------------- controls ----------------

export function switchControl({ checked, onChange, label, key }) {
    return h('label', { class: 'switch' },
        h('input', {
            type: 'checkbox', role: 'switch', checked, 'aria-label': label, dataset: { key },
            onchange: (e) => onChange(e.target.checked),
        }),
        h('span', { class: 'switch-track', 'aria-hidden': 'true' }));
}

export function sliderControl({ min, max, step, value, format, onInput, label, key }) {
    const out = h('output', { class: 'slider-value' }, format(value));
    const input = h('input', {
        type: 'range', min, max, step, value, 'aria-label': label, dataset: { key },
        oninput: (e) => {
            const v = Number(e.target.value);
            out.textContent = format(v);
            paintRange(e.target);
            onInput(v);
        },
    });
    paintRange(input);
    return h('div', { class: 'slider' }, input, out);
}

// the filled part of a range input (the CSS reads --fill)
function paintRange(input) {
    const min = Number(input.min), max = Number(input.max);
    const pct = ((Number(input.value) - min) / (max - min)) * 100;
    input.style.setProperty('--fill', `${Math.max(0, Math.min(100, pct))}%`);
}

// options: [[value, label, iconName?], ...]
export function segmented({ options, value, onChange, label, key, size }) {
    return h('div', { class: 'segmented' + (size ? ' ' + size : ''), role: 'radiogroup', 'aria-label': label },
        ...options.map(([v, text, ic]) => h('button', {
            type: 'button', role: 'radio', 'aria-checked': String(v === value), class: v === value ? 'on' : '',
            dataset: { key: `${key}:${v}` },
            onclick: () => {
                if (v !== value) {
                    onChange(v);
                }
            },
        }, ic && icon(ic, 16), h('span', {}, text))));
}

export function button(label, { kind = '', iconName, onClick, key, disabled, title } = {}) {
    return h('button', {
        type: 'button', class: 'btn' + (kind ? ' ' + kind : ''), onclick: onClick, dataset: { key }, disabled, title,
    }, iconName && icon(iconName, 16), h('span', {}, label));
}

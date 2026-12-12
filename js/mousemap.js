// The picture on the "ボタン" page: a thumb trackball seen from above (front at the top),
// drawn simply, with a callout for every button saying what it does. Clicking a button
// or its callout selects it; buttons pressed on the real mouse light up.
//
// All coordinates are in an 800 × 520 box; the callouts are HTML laid over the SVG at the
// same relative positions (the box keeps its aspect ratio).

import { h, s, icon } from './ui.js?v=8e2965990b';

export const W = 800;
export const H = 520;
const SHIFT = -10;  // the drawing sits a little left of the middle

const BODY = 'M 418 62 C 492 58 556 92 568 168 C 580 244 574 340 548 404 C 522 468 462 494 410 492 ' +
    'C 346 490 290 462 272 404 C 254 346 262 262 290 190 C 314 126 356 66 418 62 Z';
const BALL = { cx: 334, cy: 336 };
// the two main buttons end along a gentle curve
const ZONE = 'M 200 0 H 640 V 226 Q 470 262 300 236 Q 250 228 200 236 Z';
const SEAM = 'M 318 238 Q 470 262 640 226';

// where each callout sits and the point on the drawing it points at
const SLOTS = {
    b1: { side: 'left', y: 96, at: [374, 150] },
    // MX Ergo: the front side button is Forward (5), the one behind it Back (4)
    b5: { side: 'left', y: 184, at: [306, 204] },
    b4: { side: 'left', y: 258, at: [299, 234] },
    ball: { side: 'left', y: 400, at: [312, 362] },
    b3: { side: 'right', y: 96, at: [420, 110] },
    tilt: { side: 'right', y: 170, at: [446, 136] },
    b2: { side: 'right', y: 244, at: [508, 168] },
    b32: { side: 'right', y: 318, at: [396, 262] },
};
const LEFT_EDGE = 232;   // callouts on the left end here
const RIGHT_EDGE = 584;  // and on the right start here
const MARGIN = 12;

export const MAP_IDS = Object.keys(SLOTS);

const pct = (v, of) => `${(v / of) * 100}%`;

function stateClass(it, selected) {
    return [it.id === selected && 'selected', it.down && 'down', it.custom && 'custom'].filter(Boolean).join(' ');
}

// hovering a callout also highlights its part of the drawing, and the other way round
function hoverHandlers(id) {
    const set = (on) => {
        for (const el of document.querySelectorAll(`[data-item="${id}"]`)) {
            el.classList.toggle('hover', on);
        }
    };
    return { onmouseenter: () => set(true), onmouseleave: () => set(false) };
}

function drawing(items, selected, onSelect) {
    const byId = new Map(items.map((it) => [it.id, it]));
    const part = (id, el, flash) => {
        const it = byId.get(id);
        if (!it) {
            return null;
        }
        el.setAttribute('class', `hot ${stateClass(it, selected)}`);
        el.dataset.item = id;
        if (flash) {
            el.dataset.flash = flash;
        }
        el.addEventListener('click', () => onSelect(id));
        const hv = hoverHandlers(id);
        el.addEventListener('mouseenter', hv.onmouseenter);
        el.addEventListener('mouseleave', hv.onmouseleave);
        return el;
    };
    const ribs = [];
    for (let y = 108; y <= 162; y += 9) {
        ribs.push(s('line', { x1: 414, x2: 426, y1: y, y2: y }));
    }
    return s('g', { transform: `translate(${SHIFT} 0)` },
        s('defs', {},
            s('clipPath', { id: 'mm-clip' }, s('path', { d: BODY })),
            s('clipPath', { id: 'mm-zone' }, s('path', { d: ZONE })),
            s('radialGradient', { id: 'mm-ball', cx: '36%', cy: '32%', r: '75%' },
                s('stop', { offset: '0%', class: 'ball-hi' }),
                s('stop', { offset: '100%', class: 'ball-lo' }))),
        s('path', { d: BODY, class: 'm-body' }),
        s('g', { 'clip-path': 'url(#mm-clip)' },
            s('g', { 'clip-path': 'url(#mm-zone)' },
                part('b1', s('path', { d: 'M 362 20 H 417 V 280 H 316 C 318 180 334 90 362 20 Z' })),
                part('b2', s('rect', { x: 423, y: 20, width: 200, height: 260 }))),
            s('path', { d: SEAM, class: 'm-seam' })),
        s('path', { d: BODY, class: 'm-edge' }),
        // wheel tilt: a hit area beside the wheel, with arrows
        part('tilt', s('g', {},
            s('rect', { x: 386, y: 112, width: 68, height: 48, rx: 10, class: 'm-tilt-hit' }),
            s('path', { d: 'M 401 128 l -8 8 l 8 8', class: 'm-chev', 'data-flash': 'tilt-left' }),
            s('path', { d: 'M 439 128 l 8 8 l -8 8', class: 'm-chev', 'data-flash': 'tilt-right' }))),
        part('b3', s('rect', { x: 409, y: 96, width: 22, height: 80, rx: 11 }), 'wheel'),
        s('g', { class: 'm-ribs' }, ...ribs),
        part('b5', s('rect', { x: 291, y: 197.5, width: 30, height: 13, rx: 6.5, transform: 'rotate(-20 306 204)' })),
        part('b4', s('rect', { x: 284, y: 227.5, width: 30, height: 13, rx: 6.5, transform: 'rotate(-20 299 234)' })),
        part('ball', s('g', {},
            s('circle', { ...BALL, r: 62, class: 'm-ring' }),
            s('circle', { ...BALL, r: 52, class: 'm-ball', fill: 'url(#mm-ball)' }))),
        part('b32', s('circle', { cx: 396, cy: 262, r: 9 })));
}

function leader(it, selected) {
    const slot = SLOTS[it.id];
    const [tx, ty] = [slot.at[0] + SHIFT, slot.at[1]];
    const x0 = slot.side === 'left' ? LEFT_EDGE : RIGHT_EDGE;
    const x1 = slot.side === 'left' ? x0 + 18 : x0 - 18;
    const cls = stateClass(it, selected);
    return s('g', { class: `leader ${cls}`, dataset: { item: it.id } },
        s('polyline', { points: `${x0},${slot.y} ${x1},${slot.y} ${tx},${ty}` }),
        s('circle', { cx: tx, cy: ty, r: 4.5 }));
}

function callout(it, selected, onSelect) {
    const slot = SLOTS[it.id];
    const left = slot.side === 'left';
    const style = left
        ? { right: pct(W - LEFT_EDGE, W), width: pct(LEFT_EDGE - MARGIN, W), top: pct(slot.y, H) }
        : { left: pct(RIGHT_EDGE, W), width: pct(W - MARGIN - RIGHT_EDGE, W), top: pct(slot.y, H) };
    return h('button', {
        type: 'button', class: `callout ${slot.side} ${stateClass(it, selected)}`, style,
        dataset: { item: it.id, key: 'item:' + it.id }, 'aria-pressed': String(it.id === selected),
        onclick: () => onSelect(it.id), ...hoverHandlers(it.id),
    },
        h('span', { class: 'callout-name' }, it.locked && icon('lock', 12), h('span', {}, it.name),
            it.tag && h('span', { class: `tag ${it.tagKind || ''}`, title: `押しながら${it.tag}` }, it.tag)),
        h('span', { class: 'callout-value' }, h('span', { class: 'callout-text' }, it.value)));
}

// items: [{id (one of MAP_IDS), name, value, tag?, tagKind?, custom, locked, down}]
export function mouseStage({ items, selected, onSelect }) {
    const shown = items.filter((it) => SLOTS[it.id]);
    return h('div', { class: 'stage' },
        s('svg', { class: 'stage-svg', viewBox: `0 0 ${W} ${H}`, role: 'presentation' },
            drawing(shown, selected, onSelect),
            ...shown.map((it) => leader(it, selected))),
        ...shown.map((it) => callout(it, selected, onSelect)));
}

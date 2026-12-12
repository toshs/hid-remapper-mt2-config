// "試す": scroll or pinch over this box and the speed of every event is drawn over the
// last few seconds, so the momentum after a flick can be seen while tuning it.

import { h, icon } from './ui.js?v=8e2965990b';

const SPAN_MS = 4000;
let samples = [];  // kept while switching pages
let zoom = 1;
let travel = 0;

export function tryPad() {
    const stripes = h('div', { class: 'try-stripes' });
    const zoomEl = h('div', { class: 'try-zoom' }, h('span', {}, 'Aa'));
    const surface = h('div', {
        class: 'try-surface', tabindex: '0', 'aria-label': 'スクロールとピンチを試す場所',
    }, stripes, zoomEl, h('div', { class: 'try-hint' }, 'ここでスクロール・ピンチ'));
    const canvas = h('canvas', { class: 'try-canvas', 'aria-hidden': 'true' });
    const numbers = h('div', { class: 'try-numbers' });
    const root = h('div', { class: 'try' },
        h('div', { class: 'panel-head' },
            h('h2', {}, '試す'),
            h('p', {}, '枠の上で、ボタンを押しながらボールを動かしてみてください。グラフは動きの速さで、弾いた後に続く部分が慣性です。')),
        surface,
        h('div', { class: 'try-graph' },
            canvas,
            h('div', { class: 'try-legend' },
                h('span', {}, h('i', { class: 'swatch scroll' }), 'スクロール'),
                h('span', {}, h('i', { class: 'swatch pinch' }), 'ピンチ'),
                h('span', { class: 'try-axis' }, '← 4 秒前　今 →'))),
        h('div', { class: 'try-foot' },
            numbers,
            h('button', {
                type: 'button', class: 'btn small ghost',
                onclick: () => {
                    samples = [];
                    zoom = 1;
                    travel = 0;
                    draw();
                },
            }, icon('undo', 14), h('span', {}, 'リセット'))));

    let raf = 0;
    const draw = () => drawPad({ canvas, stripes, zoomEl, numbers });
    const loop = () => {
        draw();
        const last = samples.length ? samples[samples.length - 1].t : 0;
        raf = root.isConnected && performance.now() - last < SPAN_MS + 200 ? requestAnimationFrame(loop) : 0;
    };
    surface.addEventListener('wheel', (e) => {
        e.preventDefault();
        const t = performance.now();
        if (e.ctrlKey) {
            zoom = Math.min(6, Math.max(0.25, zoom * Math.exp(-e.deltaY / 100)));
            samples.push({ t, v: -e.deltaY, kind: 'pinch' });
        } else {
            const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
            travel += d;
            samples.push({ t, v: d, kind: 'scroll' });
        }
        if (!raf) {
            raf = requestAnimationFrame(loop);
        }
    }, { passive: false });
    // draw once it's in the page (it needs its size)
    requestAnimationFrame(() => {
        draw();
        if (samples.length && !raf) {
            raf = requestAnimationFrame(loop);
        }
    });
    return root;
}

function drawPad({ canvas, stripes, zoomEl, numbers }) {
    const ratio = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const hgt = canvas.clientHeight;
    if (!w || !hgt) {
        return;
    }
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(hgt * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(hgt * ratio);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, hgt);
    const css = getComputedStyle(document.documentElement);
    const color = (name) => css.getPropertyValue(name).trim();
    const now = performance.now();
    samples = samples.filter((x) => now - x.t < SPAN_MS);
    const mid = Math.round(hgt / 2) + 0.5;
    ctx.strokeStyle = color('--border');
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, mid);
    ctx.lineTo(w, mid);
    ctx.stroke();
    const max = Math.max(40, ...samples.map((x) => Math.abs(x.v)));
    for (const x of samples) {
        const px = w - ((now - x.t) / SPAN_MS) * w;
        const len = (Math.abs(x.v) / max) * (hgt / 2 - 4);
        ctx.fillStyle = color(x.kind === 'pinch' ? '--pinch' : '--accent');
        ctx.fillRect(px - 1.5, x.v >= 0 ? mid - len : mid, 3, Math.max(1, len));
    }
    stripes.style.backgroundPositionY = `${-travel * 0.5}px`;
    zoomEl.style.transform = `translate(-50%, -50%) scale(${zoom})`;
    const recent = samples.filter((x) => x.kind === 'scroll' && now - x.t < 1000);
    const sum = recent.reduce((a, x) => a + Math.abs(x.v), 0);
    numbers.textContent = `直近 1 秒のスクロール量 ${Math.round(sum)}　ピンチ ×${zoom.toFixed(2)}`;
}

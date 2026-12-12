// "ボタン": the mouse with what every button does (left), the selected button's settings
// (right).

import { h, icon, page, segmented, switchControl, store, button as btn } from './ui.js?v=8e2965990b';
import { U, button, sortKeys } from './model.js?v=8e2965990b';
import {
    buttonLabel, defaultActionLabel, CLICK_CHOICES, PRESETS, presetFor, CODE_TO_KEY, KEY, keyLabel,
    usageLabel, mappingText,
} from './names.js?v=8e2965990b';
import { mouseStage } from './mousemap.js?v=8e2965990b';

const DPI_BUTTON = 32;
const ON_MAP = [1, 2, 3, 4, 5];

const ui = {
    selected: null,    // 'b<n>', 'tilt', 'ball' or null
    pickTab: null,     // tab of the action picker the user opened (null: the one of the current action)
    tiltSide: 'left',
    findUntil: 0,
    findStarted: 0,
};

// ---------------- data ----------------

const nicknames = (ctx) => store.get('names.' + ctx.inputDeviceId(), {});
const seenButtons = (ctx) => store.get('seen.' + ctx.inputDeviceId(), []);

function buttonName(ctx, n) {
    return nicknames(ctx)[n] || buttonLabel(n);
}

function hasDpi(ctx) {
    const m = ctx.state.model;
    return !!(ctx.state.hidpp && ctx.state.hidpp.dpiCid) || !!m.buttons[DPI_BUTTON] || m.lockedButtons.includes(DPI_BUTTON);
}

function mapButtons(ctx) {
    return hasDpi(ctx) ? [...ON_MAP, DPI_BUTTON] : ON_MAP;
}

// buttons not in the picture: assigned, seen pressed, named or added by hand
function otherButtons(ctx) {
    const m = ctx.state.model;
    const set = new Set([
        ...Object.keys(m.buttons).map(Number), ...m.lockedButtons, ...seenButtons(ctx),
        ...Object.keys(nicknames(ctx)).map(Number),
    ]);
    const onMap = new Set(mapButtons(ctx));
    return [...set].filter((n) => !onMap.has(n)).sort((a, b) => a - b);
}

function addSeen(ctx, n) {
    const seen = seenButtons(ctx);
    if (!seen.includes(n)) {
        store.set('seen.' + ctx.inputDeviceId(), [...seen, n]);
    }
}

function getButton(ctx, n) {
    return ctx.state.model.buttons[n] || { press: { type: 'default' }, hold: 'none' };
}

function setButton(ctx, n, b) {
    if (b.press.type === 'default' && b.hold === 'none') {
        delete ctx.state.model.buttons[n];
    } else {
        ctx.state.model.buttons[n] = b;
    }
    ctx.changed();
    ctx.rerender();
}

function select(ctx, id) {
    ui.selected = id;
    ui.pickTab = null;
    ctx.rerender();
    // in a narrow window the settings are under the picture
    if (window.matchMedia('(max-width: 900px)').matches) {
        document.querySelector('.page-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

// ---------------- texts ----------------

const HOLD_NAMES = { scroll: 'スクロール', pinch: 'ピンチ' };

function pressShort(n, press) {
    switch (press.type) {
        case 'default': return n !== null && defaultActionLabel(n) === `ボタン ${n}` ? '標準' : defaultActionLabel(n);
        case 'none': return '何もしない';
        case 'keys': {
            if (!press.usages.length) {
                return 'キー未設定';
            }
            const p = presetFor(press.usages);
            return p ? p.label : sortKeys(press.usages).map(keyLabel).join('');
        }
        case 'usage': return CLICK_CHOICES.find((c) => c.usage === press.usage)?.label || usageLabel(press.usage);
    }
    return '';
}

function pressSentence(n, press) {
    if (press.type === 'none') {
        return '何もしない';
    }
    if (press.type === 'default' && defaultActionLabel(n) === `ボタン ${n}`) {
        return `ボタン ${n} のまま`;
    }
    return press.type === 'default' ? `「${defaultActionLabel(n)}」` : `「${pressShort(n, press)}」`;
}

function describeButton(n, b) {
    if (n === DPI_BUTTON && b.press.type === 'default' && b.hold === 'none') {
        return 'マウス自身が精密モードを切り替えます（Pico は何もしません）。';
    }
    const text = pressSentence(n, b.press);
    if (b.hold === 'scroll') {
        return `押しながらボールを動かすとトラックパッドのスクロール。短く押すと${text}。`;
    }
    if (b.hold === 'pinch') {
        return `押しながらボールを上下に動かすとピンチ（拡大・縮小）。短く押すと${text}。`;
    }
    if (b.press.type === 'default') {
        return text.startsWith('「') ? `変更なし。押すと${text}。` : `変更なし（${text}）。`;
    }
    return b.press.type === 'none' ? '押しても何もしません。' : `押すと${text}。`;
}

const HOLD_HINT = {
    none: 'ふつうのボタンとして動きます。',
    scroll: '押している間はボールでトラックパッドの 2 本指スクロール（弾くと慣性つき）。速さは「スクロール・ピンチ」で。',
    pinch: '押している間はボールを上へ転がすと拡大、下へで縮小。速さは「スクロール・ピンチ」で。',
};

// ---------------- callouts ----------------

function buttonItem(ctx, n) {
    const locked = ctx.state.model.lockedButtons.includes(n);
    const b = getButton(ctx, n);
    return {
        id: 'b' + n,
        name: buttonName(ctx, n),
        locked,
        tag: !locked && b.hold !== 'none' ? HOLD_NAMES[b.hold] : null,
        tagKind: b.hold,
        value: locked ? '旧設定ツールで設定' : pressShort(n, b.press),
        custom: locked || b.hold !== 'none' || b.press.type !== 'default',
        down: ctx.pressed.has(n),
    };
}

function tiltItem(ctx) {
    const m = ctx.state.model;
    const t = m.tilt;
    let value;
    if (m.tiltLocked) {
        value = '旧設定ツールで設定';
    } else if (t.mode === 'scroll') {
        value = t.reverse ? '横スクロール（逆）' : '横スクロール';
    } else if (t.left.type === 'none' && t.right.type === 'none') {
        value = '何もしない';
    } else {
        value = `← ${pressShort(null, t.left)}　→ ${pressShort(null, t.right)}`;
    }
    return { id: 'tilt', name: 'ホイールを左右に倒す', value, locked: m.tiltLocked, custom: m.tiltLocked || t.mode !== 'scroll' || t.reverse };
}

function ballItem(ctx) {
    const holds = new Set(Object.values(ctx.state.model.buttons).map((b) => b.hold));
    const extra = [holds.has('scroll') && 'スクロール', holds.has('pinch') && 'ピンチ'].filter(Boolean);
    return { id: 'ball', name: 'ボール', value: extra.length ? `カーソル・${extra.join('・')}` : 'カーソル', custom: false };
}

// ---------------- page ----------------

export function renderButtonsPage(ctx) {
    const items = [...mapButtons(ctx).map((n) => buttonItem(ctx, n)), tiltItem(ctx), ballItem(ctx)];
    return page({
        title: 'ボタン',
        lead: 'ボタンを選んで、右側で動作を決めます。マウスのボタンを押すと図の中で光ります。',
        tools: findTool(ctx),
        main: h('div', { class: 'buttons-main' },
            h('div', { class: 'stage-card' },
                mouseStage({ items, selected: ui.selected, onSelect: (id) => select(ctx, id) })),
            othersRow(ctx)),
        panel: inspector(ctx),
        panelLabel: '選んだボタンの設定',
    });
}

function findTool(ctx) {
    const active = Date.now() < ui.findUntil;
    return h('button', {
        type: 'button', class: 'btn' + (active ? ' primary listening' : ''), dataset: { key: 'find' },
        'aria-pressed': String(active),
        onclick: () => {
            if (active) {
                ui.findUntil = 0;
            } else {
                ui.findStarted = Date.now();
                ui.findUntil = ui.findStarted + 10000;
                setTimeout(() => {
                    if (ui.findUntil && Date.now() >= ui.findUntil) {
                        ui.findUntil = 0;
                        ctx.rerender();
                    }
                }, 10100);
            }
            ctx.rerender();
        },
    }, icon('target', 16), h('span', {}, active ? 'マウスのボタンを押してください…' : '押して選ぶ'));
}

function othersRow(ctx) {
    const list = otherButtons(ctx);
    const shown = new Set([...mapButtons(ctx), ...list]);
    const max = Math.max(ctx.state.theirButtons || 0, 8);
    const addable = [];
    for (let n = 1; n <= max; n++) {
        if (!shown.has(n)) {
            addable.push(n);
        }
    }
    return h('div', { class: 'others' },
        h('span', { class: 'others-label' }, '図にないボタン'),
        h('div', { class: 'others-list' },
            list.length
                ? list.map((n) => {
                    const it = buttonItem(ctx, n);
                    return h('button', {
                        type: 'button', dataset: { item: it.id, key: 'item:' + it.id },
                        class: ['other', ui.selected === it.id && 'selected', it.down && 'down', it.custom && 'custom'].filter(Boolean).join(' '),
                        onclick: () => select(ctx, it.id),
                    },
                        h('span', { class: 'other-name' }, it.locked && icon('lock', 12), it.name),
                        h('span', { class: 'other-value' }, it.tag && h('span', { class: `tag ${it.tagKind}` }, it.tag), it.value));
                })
                : h('span', { class: 'muted small' }, 'ほかのボタンは、押すとここに出ます。'),
            addable.length > 0 && h('select', {
                class: 'add-select', 'aria-label': 'ボタン番号を指定して追加',
                onchange: (e) => {
                    const n = Number(e.target.value);
                    if (n) {
                        addSeen(ctx, n);
                        select(ctx, 'b' + n);
                    }
                },
            }, h('option', { value: '' }, '＋ 番号で追加'), ...addable.map((n) => h('option', { value: n }, `ボタン ${n}`)))));
}

// a physical button was pressed or released (from the Pico's input monitor)
export function buttonsInput(ctx, n, down) {
    if (!down) {
        return;
    }
    const finding = Date.now() < ui.findUntil && !(n === 1 && Date.now() - ui.findStarted < 400);
    const known = mapButtons(ctx).includes(n) || otherButtons(ctx).includes(n);
    if (!known) {
        addSeen(ctx, n);
    }
    if (finding) {
        ui.findUntil = 0;
        ui.selected = 'b' + n;
        ui.pickTab = null;
    }
    if (finding || !known) {
        ctx.rerender();
    }
}

// ---------------- inspector ----------------

function inspector(ctx) {
    const id = ui.selected;
    if (!id) {
        return emptyInspector();
    }
    if (id === 'tilt') {
        return ctx.state.model.tiltLocked ? lockedInspector(ctx, 'ホイールを左右に倒す', (x) => x.source === U.HSCROLL) : tiltInspector(ctx);
    }
    if (id === 'ball') {
        return ballInspector(ctx);
    }
    const n = Number(id.slice(1));
    if (ctx.state.model.lockedButtons.includes(n)) {
        return lockedInspector(ctx, buttonName(ctx, n), (x) => x.source === (U.BUTTON_PAGE | n));
    }
    return buttonInspector(ctx, n);
}

function emptyInspector() {
    return h('div', { class: 'insp empty' },
        h('div', { class: 'empty-icon' }, icon('mouse', 28)),
        h('h2', {}, 'ボタンを選んでください'),
        h('p', {}, '図のボタンか吹き出しをクリックすると、ここで動作を変えられます。'),
        h('ul', { class: 'tips' },
            h('li', {}, 'マウスのボタンを押すと、図の中で光ります。'),
            h('li', {}, '「押して選ぶ」を使うと、次に押したボタンがそのまま選ばれます。'),
            h('li', {}, '変更はすぐ Pico に送られ、試せます。気に入ったら右上の「保存」を押してください。')));
}

function nameField(ctx, n) {
    return h('input', {
        class: 'insp-name', value: buttonName(ctx, n), 'aria-label': 'ボタンの名前（この画面での呼び名）',
        dataset: { key: 'name' }, maxlength: 24,
        onkeydown: (e) => {
            if (e.key === 'Enter') {
                e.target.blur();
            }
        },
        onchange: (e) => {
            const names = nicknames(ctx);
            const v = e.target.value.trim();
            if (v && v !== buttonLabel(n)) {
                names[n] = v;
            } else {
                delete names[n];
            }
            store.set('names.' + ctx.inputDeviceId(), names);
            ctx.rerender();
        },
    });
}

function head(title, badge, summary) {
    return h('div', { class: 'insp-head' },
        h('div', { class: 'insp-title' }, title, badge && h('span', { class: 'badge' }, badge)),
        summary && h('p', { class: 'insp-summary' }, summary));
}

function section(title, ...children) {
    return h('section', { class: 'insp-sec' }, title && h('h3', {}, title), ...children);
}

function buttonInspector(ctx, n) {
    const b = getButton(ctx, n);
    const changed = b.press.type !== 'default' || b.hold !== 'none';
    return h('div', { class: 'insp' },
        head(nameField(ctx, n), n === DPI_BUTTON ? 'Logitech' : `ボタン ${n}`, describeButton(n, b)),
        section(b.hold === 'none' ? '押したとき' : '短く押したとき',
            picker(ctx, { press: b.press, onChange: (press) => setButton(ctx, n, { ...b, press }), n, keyPrefix: 'press' })),
        section('押しながらボールを動かす',
            segmented({
                options: [['none', 'なし'], ['scroll', 'スクロール', 'scroll'], ['pinch', 'ピンチ', 'swap']],
                value: b.hold, label: '押しながらボールを動かす', key: 'hold',
                onChange: (v) => setButton(ctx, n, { ...b, hold: v }),
            }),
            h('p', { class: 'hint' }, HOLD_HINT[b.hold])),
        n === DPI_BUTTON && h('p', { class: 'hint' },
            '何か割り当てると Pico がこのボタンを受け取り、マウスの精密モードは切り替わらなくなります。「標準」に戻すとマウスに返します。'),
        changed && h('div', { class: 'insp-foot' },
            btn('このボタンを元の動作に戻す', {
                kind: 'ghost small', iconName: 'undo', key: 'reset-button',
                onClick: () => setButton(ctx, n, { press: { type: 'default' }, hold: 'none' }),
            })));
}

function tiltInspector(ctx) {
    const m = ctx.state.model;
    const t = m.tilt;
    const setTilt = (next) => {
        m.tilt = next;
        ctx.changed();
        ctx.rerender();
    };
    const summary = t.mode === 'scroll'
        ? `倒すと横スクロール${t.reverse ? '（逆向き）' : ''}。1 回倒すごとに 1 段進みます。`
        : `左に倒すと${pressSentence(null, t.left)}、右に倒すと${pressSentence(null, t.right)}。`;
    const side = ui.tiltSide;
    return h('div', { class: 'insp' },
        head('ホイールを左右に倒す', 'ホイール', summary),
        section('倒したとき',
            segmented({
                options: [['scroll', '横スクロール'], ['actions', '操作を割り当てる']],
                value: t.mode, label: '倒したとき', key: 'tilt-mode',
                onChange: (v) => setTilt({ ...t, mode: v }),
            })),
        t.mode === 'scroll'
            ? section(null, h('label', { class: 'inline-switch' },
                h('span', {}, h('strong', {}, '逆向きにする'), h('small', {}, '標準: 左に倒すと左へスクロール')),
                switchControl({ checked: t.reverse, label: '逆向きにする', key: 'tilt-reverse', onChange: (v) => setTilt({ ...t, reverse: v }) })))
            : section(null,
                segmented({
                    options: [['left', `左に倒す：${pressShort(null, t.left)}`], ['right', `右に倒す：${pressShort(null, t.right)}`]],
                    value: side, label: 'どちら側', key: 'tilt-side', size: 'tall',
                    onChange: (v) => {
                        ui.tiltSide = v;
                        ui.pickTab = null;
                        ctx.rerender();
                    },
                }),
                picker(ctx, {
                    press: t[side], allowDefault: false, n: null, keyPrefix: 'tilt-' + side,
                    onChange: (press) => setTilt({ ...t, [side]: press }),
                }),
                h('p', { class: 'hint' }, '1 回倒すごとに 1 回押した扱いです（押しっぱなしにはなりません）。')));
}

function ballInspector(ctx) {
    const m = ctx.state.model;
    const holders = Object.entries(m.buttons).filter(([, b]) => b.hold !== 'none');
    return h('div', { class: 'insp' },
        head('ボール', 'カーソル', 'ボールを転がすとカーソルが動きます。ボタンを押しながら動かすと、そのボタンの設定でスクロールやピンチになります。'),
        section('押しながら動かすボタン',
            holders.length
                ? h('div', { class: 'link-list' }, ...holders.map(([n, b]) => h('button', {
                    type: 'button', class: 'link-row', dataset: { key: 'goto:' + n },
                    onclick: () => select(ctx, 'b' + n),
                }, h('span', {}, buttonName(ctx, Number(n))), h('span', { class: `tag ${b.hold}` }, HOLD_NAMES[b.hold]), icon('arrow', 16))))
                : h('p', { class: 'hint' }, 'まだありません。ボタンを選んで「押しながらボールを動かす」を設定してください。')),
        section('速さと慣性',
            h('div', { class: 'link-list' },
                h('button', { type: 'button', class: 'link-row', onclick: () => ctx.go('motion') },
                    h('span', {}, 'スクロール・ピンチの速さと向き'), icon('arrow', 16)),
                h('button', { type: 'button', class: 'link-row', onclick: () => ctx.go('momentum') },
                    h('span', {}, '慣性の付き方'), icon('arrow', 16)))));
}

function lockedInspector(ctx, title, pred) {
    return h('div', { class: 'insp' },
        head(title, '変更不可', null),
        h('div', { class: 'note' }, icon('lock', 16),
            h('span', {}, '旧設定ツールで細かく設定されているため、ここでは変更せずそのまま残します。')),
        section('今の割り当て', mappingList(ctx.state.model.extra.filter(pred))));
}

export function mappingList(list) {
    return h('ul', { class: 'mapping-list' }, ...list.map((x) => {
        const t = mappingText(x);
        return h('li', {}, h('span', {}, t.from), icon('arrow', 14), h('span', {}, t.to), h('small', {}, t.detail));
    }));
}

// ---------------- action picker ----------------

function pressValue(press) {
    switch (press.type) {
        case 'default': return 'default';
        case 'none': return 'none';
        case 'usage': return 'usage:' + press.usage;
        case 'keys': {
            const p = presetFor(press.usages);
            return p ? 'preset:' + PRESETS.indexOf(p) : 'keys';
        }
    }
    return 'default';
}

const PICK_TABS = [['click', 'クリック'], ['mac', 'Mac の操作'], ['keys', 'キー入力']];
const tabOf = (value) => (value.startsWith('preset:') ? 'mac' : value === 'keys' ? 'keys' : 'click');

function picker(ctx, { press, onChange, n, allowDefault = true, keyPrefix }) {
    const cur = pressValue(press);
    const tab = ui.pickTab || tabOf(cur);
    const opt = (value, label, sub, next) => h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(cur === value),
        class: 'opt' + (cur === value ? ' on' : ''), dataset: { key: `${keyPrefix}:${value}` },
        onclick: () => {
            if (cur !== value) {
                ui.pickTab = tabOf(value);
                onChange(next());
            }
        },
    }, h('span', { class: 'opt-label' }, label), sub && h('span', { class: 'opt-sub' }, sub));

    let body;
    if (tab === 'click') {
        const clicks = CLICK_CHOICES.filter((c) => n === null || c.usage !== button(n));
        const unusual = press.type === 'usage' && !CLICK_CHOICES.some((c) => c.usage === press.usage);
        body = h('div', { class: 'opts', role: 'radiogroup', 'aria-label': 'クリック' },
            allowDefault && opt('default', '標準', defaultActionLabel(n), () => ({ type: 'default' })),
            opt('none', '何もしない', null, () => ({ type: 'none' })),
            ...clicks.map((c) => opt('usage:' + c.usage, c.label, null, () => ({ type: 'usage', usage: c.usage }))),
            unusual && opt('usage:' + press.usage, usageLabel(press.usage), null, () => press));
    } else if (tab === 'mac') {
        body = h('div', { class: 'opts two', role: 'radiogroup', 'aria-label': 'Mac の操作' },
            ...PRESETS.map((p, i) => opt('preset:' + i, p.label, sortKeys(p.usages).map(keyLabel).join(' '),
                () => ({ type: 'keys', usages: [...p.usages] }))));
    } else {
        body = keyRecorder(press.type === 'keys' && cur === 'keys' ? press.usages : [], onChange, keyPrefix);
    }
    return h('div', { class: 'picker' },
        h('div', { class: 'pick-tabs', role: 'tablist' }, ...PICK_TABS.map(([v, label]) => h('button', {
            type: 'button', role: 'tab', 'aria-selected': String(v === tab), class: v === tab ? 'on' : '',
            dataset: { key: `${keyPrefix}-tab:${v}` },
            onclick: () => {
                ui.pickTab = v;
                ctx.rerender();
            },
        }, label, tabOf(cur) === v && h('span', { class: 'tab-dot', title: '今の設定' })))),
        body);
}

const MODS = [[KEY.CMD, '⌘', 'command'], [KEY.OPT, '⌥', 'option'], [KEY.CTRL, '⌃', 'control'], [KEY.SHIFT, '⇧', 'shift']];
const isMod = (u) => (u & 0xFFFF) >= 0xE0 && (u & 0xFFFF) <= 0xE7;

function keyRecorder(usages, onChange, keyPrefix) {
    const main = usages.filter((u) => !isMod(u));
    const update = (next) => onChange({ type: 'keys', usages: sortKeys([...new Set(next)]) });
    const label = h('span', {}, main.length ? main.map(keyLabel).join(' ') : 'クリックしてからキーを押す');
    const capture = h('button', {
        type: 'button', class: 'key-capture', dataset: { key: keyPrefix + ':capture' },
        onclick: (e) => {
            e.currentTarget.classList.add('recording');
            label.textContent = 'キーを押してください…';
        },
        onkeydown: (e) => {
            if (!e.currentTarget.classList.contains('recording')) {
                return;
            }
            const code = CODE_TO_KEY[e.code];
            if (e.key === 'Escape' && !e.metaKey && !e.ctrlKey && !e.altKey) {
                e.currentTarget.blur();
                return;
            }
            if (!code || isMod(code)) {
                return;  // wait for a non-modifier key
            }
            e.preventDefault();
            const next = [code];
            if (e.metaKey) next.push(KEY.CMD);
            if (e.altKey) next.push(KEY.OPT);
            if (e.ctrlKey) next.push(KEY.CTRL);
            if (e.shiftKey) next.push(KEY.SHIFT);
            // modifiers chosen with the buttons above stay
            update([...usages.filter(isMod), ...next]);
        },
        onblur: (e) => {
            e.currentTarget.classList.remove('recording');
            label.textContent = main.length ? main.map(keyLabel).join(' ') : 'クリックしてからキーを押す';
        },
    }, icon('dot', 14), label);
    return h('div', { class: 'keys' },
        h('div', { class: 'key-preview', 'aria-label': '送るキー' },
            usages.length ? sortKeys(usages).map((u) => h('kbd', {}, keyLabel(u))) : h('span', { class: 'muted' }, 'まだ設定されていません')),
        h('div', { class: 'mods', role: 'group', 'aria-label': '修飾キー' }, ...MODS.map(([u, sym, name]) => {
            const on = usages.includes(u);
            return h('button', {
                type: 'button', class: 'mod' + (on ? ' on' : ''), 'aria-pressed': String(on),
                dataset: { key: `${keyPrefix}:mod:${u}` },
                onclick: () => update(on ? usages.filter((x) => x !== u) : [...usages, u]),
            }, h('b', {}, sym), h('span', {}, name));
        })),
        capture,
        h('p', { class: 'hint' }, '修飾キーは上で選び、文字や記号のキーは枠をクリックしてから押します。⌘W・⌘Q のようにブラウザが先に反応するものは、⌘ を上で選んでから W だけ押してください。'));
}

// Settings screen for the HID Remapper in Magic Trackpad 2 mode (see ../README.md).
//
// The whole screen fits in the window: a top bar (pages, save), and on each page what to
// change on the left and details or a place to try it on the right.

import { Remapper, REPORT_ID_MONITOR, parseMonitorReport } from './protocol.js?v=8e2965990b';
import { U, buttonNumber, mappingsToModel, modelToMappings, cloneModel } from './model.js?v=8e2965990b';
import { deviceLabel } from './names.js?v=8e2965990b';
import { DemoDevice } from './demo-device.js?v=8e2965990b';
import { h, $, icon, toast, fail } from './ui.js?v=8e2965990b';
import { renderButtonsPage, buttonsInput } from './page-buttons.js?v=8e2965990b';
import { renderMotionPage, renderMomentumPage } from './page-motion.js?v=8e2965990b';
import { renderDevicePage, MT2_DESC } from './page-device.js?v=8e2965990b';

const PAGES = [
    { id: 'buttons', label: 'ボタン', icon: 'mouse', render: renderButtonsPage },
    { id: 'motion', label: 'スクロール・ピンチ', icon: 'scroll', render: renderMotionPage },
    { id: 'momentum', label: '慣性', icon: 'wave', render: renderMomentumPage },
    { id: 'device', label: '接続と本体', icon: 'chip', render: renderDevicePage },
];

const state = {
    remapper: null,
    hid: null,
    demo: false,
    config: null,
    host: null,
    theirButtons: 0,
    hidpp: null,
    model: null,
    params: null,
    saved: null,         // what's in the device's flash: {model, params, key}
    lastApplied: null,   // key of what's in the device's RAM
    notice: null,
    page: PAGES.some((p) => '#' + p.id === location.hash) ? location.hash.slice(1) : 'buttons',
};

const pressed = new Set();  // buttons held down on the real mouse

function inputDeviceId() {
    return state.host && state.host.mounts ? deviceLabel(state.host.vid, state.host.pid).id : 'default';
}

function snapshotKey(model, params) {
    const keys = modelToMappings(model)
        .map((x) => [x.source, x.target, x.scaling, x.layers, x.flags, x.hubPorts || 0].join(','))
        .sort();
    return JSON.stringify({ keys, params });
}

const isDirty = () => !!state.saved && snapshotKey(state.model, state.params) !== state.saved.key;

// what the pages get to work with
const ctx = {
    state,
    pressed,
    inputDeviceId,
    changed,
    rerender,
    go,
    setMode,
    rebootAsked() {
        if (isDirty()) {
            toast('保存していない変更は再起動で消えます。先に「保存」か「元に戻す」をしてください。', 'error');
            return;
        }
        reboot('Pico を再起動しました。もう一度「接続する」を押してください。');
    },
};

// ---------------- device ----------------

const isConfigInterface = (d) => d.collections.some((c) => c.usagePage === 0xFF00 && c.usage === 0x20);

async function connect() {
    if (!('hid' in navigator)) {
        toast('このブラウザは WebHID に対応していません。Chrome か Edge で開いてください。', 'error');
        return;
    }
    try {
        const devices = await navigator.hid.requestDevice({ filters: [{ usagePage: 0xFF00, usage: 0x20 }] });
        const dev = devices.find(isConfigInterface);
        if (dev) {
            await attach(dev);
        }
    } catch (e) {
        fail(e);
    }
}

async function attach(hid) {
    try {
        if (!hid.opened) {
            await hid.open();
        }
        state.hid = hid;
        state.remapper = new Remapper(hid);
        state.notice = null;
        hid.addEventListener('inputreport', onInputReport);
        await load();
        await state.remapper.exclusive(() => state.remapper.setMonitor(true));
    } catch (e) {
        state.hid = null;
        state.remapper = null;
        fail(e);
        render();
    }
}

function detach(message) {
    state.hid = null;
    state.remapper = null;
    state.saved = null;
    state.notice = message;
    pressed.clear();
    render();
}

async function load() {
    const r = await state.remapper.exclusive(() => state.remapper.readAll());
    state.config = r.config;
    state.host = r.host;
    state.hidpp = r.hidpp;
    state.params = r.params;
    state.theirButtons = Math.max(0, ...r.theirUsages
        .filter((x) => (x.usage >>> 16) === 0x0009)
        .map((x) => (x.usage & 0xFFFF) + x.count - 1));
    state.model = mappingsToModel(r.mappings);
    const key = snapshotKey(state.model, state.params);
    state.saved = { model: cloneModel(state.model), params: state.params && { ...state.params }, key };
    state.lastApplied = key;
    render();
}

let applyTimer = null;

// a setting changed: send it to the device a moment later (it's tried right away, not saved)
function changed() {
    renderSaveState();
    clearTimeout(applyTimer);
    applyTimer = setTimeout(() => applyNow(false).catch(fail), 300);
}

async function applyNow(persist) {
    if (!state.remapper) {
        return;
    }
    clearTimeout(applyTimer);
    const key = snapshotKey(state.model, state.params);
    if (!persist && key === state.lastApplied) {
        return;
    }
    const mappings = modelToMappings(state.model);
    const params = state.params;
    await state.remapper.exclusive(() => state.remapper.apply(state.config, mappings, params, persist));
    state.lastApplied = key;
    if (persist) {
        state.saved = { model: cloneModel(state.model), params: params && { ...params }, key };
    }
    renderSaveState();
    refreshStatus();
}

// the DPI button is taken over (or given back) a moment after a change: show it
async function refreshStatus() {
    try {
        await new Promise((r) => setTimeout(r, 600));
        if (!state.remapper) {
            return;
        }
        const [host, hidpp] = await state.remapper.exclusive(async () =>
            [await state.remapper.getHostStatus(), await state.remapper.getHidppStatus()]);
        const before = JSON.stringify([state.host, state.hidpp]);
        state.host = host;
        state.hidpp = hidpp;
        if (before !== JSON.stringify([host, hidpp]) && (state.page === 'device' || state.page === 'buttons')) {
            rerender();
        }
    } catch {
        // not important
    }
}

async function save() {
    try {
        await applyNow(true);
        toast('保存しました。Pico を再起動しても残ります。', 'ok');
    } catch (e) {
        fail(e);
    }
}

function revert() {
    state.model = cloneModel(state.saved.model);
    state.params = state.saved.params && { ...state.saved.params };
    rerender();
    changed();
    toast('保存してある設定に戻しました。', 'ok');
}

async function reboot(message) {
    try {
        await state.remapper.exclusive(() => state.remapper.reboot());
    } catch {
        // the device may go away before answering
    }
    if (state.demo) {
        await load();
        toast('再起動しました（デモ）', 'ok');
        return;
    }
    detach(message);
}

async function setMode(desc) {
    try {
        if (isDirty()) {
            toast('先に「保存」か「元に戻す」をしてください。', 'error');
            return;
        }
        state.config = { ...state.config, desc };
        await applyNow(true);
        await reboot(desc === MT2_DESC
            ? 'トラックパッドモードに切り替えて再起動しました。USB の名乗りが変わるので、もう一度「接続する」を押してください。'
            : '通常マウスモードに切り替えて再起動しました。もう一度「接続する」を押してください。');
    } catch (e) {
        fail(e);
    }
}

// ---------------- live input (monitor) ----------------

function onInputReport(e) {
    if (e.reportId !== REPORT_ID_MONITOR) {
        return;
    }
    for (const it of parseMonitorReport(e.data)) {
        const n = buttonNumber(it.usage);
        if (n !== null) {
            buttonActivity(n, it.value !== 0);
        } else if (it.usage === U.VSCROLL && it.value) {
            flash('wheel');
        } else if (it.usage === U.HSCROLL && it.value) {
            flash(it.value < 0 ? 'tilt-left' : 'tilt-right');
        }
    }
}

function buttonActivity(n, down) {
    if (down) {
        pressed.add(n);
    } else {
        pressed.delete(n);
    }
    for (const el of document.querySelectorAll(`[data-item="b${n}"]`)) {
        el.classList.toggle('down', down);
    }
    if (state.page === 'buttons' && state.model) {
        buttonsInput(ctx, n, down);
    }
}

function flash(name) {
    for (const el of document.querySelectorAll(`[data-flash~="${name}"]`)) {
        el.classList.remove('flash');
        el.getBoundingClientRect();
        el.classList.add('flash');
    }
    if (name.startsWith('tilt')) {
        for (const el of document.querySelectorAll('[data-item="tilt"]')) {
            el.classList.remove('flash');
            el.getBoundingClientRect();
            el.classList.add('flash');
        }
    }
}

// ---------------- rendering ----------------

function go(id) {
    if (state.page === id) {
        return;
    }
    state.page = id;
    history.replaceState(null, '', '#' + id);
    render();
    $('.page-main')?.focus({ preventScroll: true });
}

function render() {
    renderTopbar();
    const app = $('#app');
    if (!state.remapper || !state.model) {
        app.className = 'welcome-wrap';
        app.replaceChildren(renderWelcome());
        return;
    }
    app.className = 'app';
    const def = PAGES.find((p) => p.id === state.page) || PAGES[0];
    // the MT2 additions (host status, momentum parameters) are missing: plain HID Remapper
    const stock = !state.demo && state.host === null && state.params === null;
    app.replaceChildren(...[
        stock && h('div', { class: 'banner' },
            icon('info', 18),
            h('span', {}, h('strong', {}, 'このファームウェアはトラックパッド（MT2）対応版ではないようです。'),
                ' ボタンの割り当ては変えられますが、スクロール・ピンチ・慣性の設定は効きません。')),
        !stock && state.config.desc !== MT2_DESC && h('div', { class: 'banner' },
            icon('info', 18),
            h('span', {}, h('strong', {}, 'Pico は通常マウスモードです。'), ' スクロールやピンチのジェスチャを使うにはトラックパッドモードにします（Pico が再起動します）。'),
            h('button', { type: 'button', class: 'btn primary small', onclick: () => setMode(MT2_DESC) }, 'トラックパッドモードにする')),
        def.render(ctx),
    ].filter(Boolean));
    const main = $('.page-main');
    if (main) {
        main.tabIndex = -1;
    }
}

// re-render the current page keeping focus and scroll positions
function rerender() {
    const key = document.activeElement?.dataset?.key;
    const scrolls = [...document.querySelectorAll('.page-main, .page-panel')].map((el) => el.scrollTop);
    render();
    [...document.querySelectorAll('.page-main, .page-panel')].forEach((el, i) => {
        el.scrollTop = scrolls[i] || 0;
    });
    if (key) {
        document.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
    }
}

function renderTopbar() {
    const connected = !!(state.remapper && state.model);
    const tabs = $('#tabs');
    tabs.hidden = !connected;
    tabs.replaceChildren(...PAGES.map((p) => h('a', {
        href: '#' + p.id, class: 'tab' + (p.id === state.page ? ' on' : ''),
        'aria-current': p.id === state.page ? 'page' : null,
        onclick: (e) => {
            e.preventDefault();
            go(p.id);
        },
    }, icon(p.icon, 17), h('span', {}, p.label))));
    const sub = $('#brand-sub');
    if (!connected) {
        sub.textContent = '未接続';
    } else {
        const s = state.host;
        const input = s && s.hid_interfaces ? deviceLabel(s.vid, s.pid).name : '入力機器なし';
        const mode = state.config.desc === MT2_DESC ? 'トラックパッドモード' : '通常マウスモード';
        sub.textContent = `${state.demo ? 'デモ・' : ''}${input} ・ ${mode}`;
    }
    renderSaveState();
}

function renderSaveState() {
    const connected = !!(state.remapper && state.model);
    const dirty = connected && isDirty();
    const el = $('#save-state');
    el.replaceChildren();
    el.className = 'save-state' + (dirty ? ' dirty' : '');
    if (connected) {
        el.append(dirty ? h('i', { class: 'pending-dot' }) : icon('check', 16),
            h('span', {}, dirty ? '試用中（未保存）' : '保存済み'));
    }
    $('#save').hidden = !dirty;
    $('#revert').hidden = !dirty;
}

// WebHID only exists on a secure page (https or localhost): Chrome / Edge on a computer,
// and Chrome 158+ on Android 17+. Opened over http from another device on the LAN, it
// needs that address marked as secure in chrome://flags (or only the demo is available).
function welcomeAction() {
    if (!window.isSecureContext) {
        const flag = 'chrome://flags/#unsafely-treat-insecure-origin-as-secure';
        return [
            h('div', { class: 'note' }, icon('info', 16),
                h('div', {},
                    h('p', {}, 'このアドレス（http）のままでは Pico につなげません。WebHID は安全な接続でしか使えないためです。ここではデモで画面を試せます。'),
                    h('p', {}, 'この端末に Pico をつないで設定するには（Android は Chrome 158 以降・Android 17 以降）:'),
                    h('ol', { class: 'flag-steps' },
                        h('li', {}, 'Chrome で ', h('code', {}, flag), ' を開く'),
                        h('li', {}, '「Insecure origins treated as secure」に ', h('code', {}, location.origin), ' を入れて Enabled にし、Chrome を再起動'),
                        h('li', {}, 'Android では、設定で Chrome の USB（HID）アクセスを許可しておく')))),
            h('a', { class: 'btn primary big', href: '?demo' }, 'デモを開く'),
        ];
    }
    return 'hid' in navigator
        ? h('button', { type: 'button', class: 'btn primary big', onclick: connect }, '接続する')
        : h('div', { class: 'note warn' }, icon('info', 16), h('span', {}, 'このブラウザは WebHID に対応していません。パソコンの Chrome か Edge、または Android の Chrome（158 以降）で開いてください。'));
}

function renderWelcome() {
    return h('div', { class: 'welcome' },
        h('div', { class: 'welcome-mark' }, icon('mouse', 34)),
        h('h1', {}, 'トラックボール設定'),
        h('p', { class: 'welcome-lead' }, 'Pico（HID Remapper）につないで、ボタンの役割、スクロールやピンチの速さ、慣性を調整します。変更はすぐに試せて、「保存」で Pico に残ります。'),
        state.notice && h('div', { class: 'note' }, icon('info', 16), h('span', {}, state.notice)),
        welcomeAction(),
        window.isSecureContext && h('ol', { class: 'steps' },
            h('li', {}, 'Pico をこの端末（Mac やスマホ）に、マウス（受信機）を Pico につなぎます。'),
            h('li', {}, '「接続する」を押し、一覧から「Magic Trackpad」または「HID Remapper」を選びます。'),
            h('li', {}, '一度許可すると、次からは開くだけで自動で接続します。')),
        window.isSecureContext && h('a', { class: 'demo-link', href: '?demo' }, 'Pico なしでデモを見る'));
}

// ---------------- start ----------------

async function start() {
    $('#save').addEventListener('click', save);
    $('#revert').addEventListener('click', revert);
    window.addEventListener('beforeunload', (e) => {
        if (isDirty()) {
            e.preventDefault();
        }
    });
    window.addEventListener('hashchange', () => {
        const id = location.hash.slice(1);
        if (PAGES.some((p) => p.id === id)) {
            go(id);
        }
    });
    // stop the Pico's input monitor reports (best effort)
    window.addEventListener('pagehide', () => {
        if (state.remapper && !state.demo) {
            state.remapper.setMonitor(false).catch(() => {});
        }
    });

    if (new URLSearchParams(location.search).has('demo')) {
        state.demo = true;
        const demo = new DemoDevice();
        window.demoDevice = demo;  // for tests
        await attach(demo);
        return;
    }
    render();
    if ('hid' in navigator) {
        navigator.hid.addEventListener('disconnect', (e) => {
            if (e.device === state.hid) {
                detach('Pico との接続が切れました。');
            }
        });
        navigator.hid.addEventListener('connect', (e) => {
            if (!state.hid && isConfigInterface(e.device)) {
                attach(e.device);
            }
        });
        // reconnect to a device this page was allowed to use before
        const known = (await navigator.hid.getDevices()).find(isConfigInterface);
        if (known) {
            await attach(known);
        }
    }
}

window.mt2ui = { state, modelToMappings, go };  // for tests
start().catch(fail);

// Japanese labels: buttons, keys, presets, known input devices.

import { U, button, buttonNumber, isKey, sortKeys } from './model.js?v=8e2965990b';

const BUTTON_LABELS = {
    1: '左ボタン',
    2: '右ボタン',
    3: 'ホイール押し',
    4: '戻るボタン',
    5: '進むボタン',
    32: 'DPI ボタン',  // Logitech HID++, see firmware/src/hidpp.h
};

export function buttonLabel(n) {
    return BUTTON_LABELS[n] || `ボタン ${n}`;
}

// what a button does when nothing is assigned to it
const DEFAULT_ACTIONS = {
    1: '左クリック',
    2: '右クリック',
    3: '中クリック',
    4: '戻る',
    5: '進む',
    32: '精密モード（マウス側）',
};

export function defaultActionLabel(n) {
    return DEFAULT_ACTIONS[n] || `ボタン ${n}`;
}

// what a press can be turned into (besides "keys" and "none")
export const CLICK_CHOICES = [
    { usage: button(1), label: '左クリック' },
    { usage: button(2), label: '右クリック' },
    { usage: button(3), label: '中クリック' },
    { usage: button(4), label: '戻る' },
    { usage: button(5), label: '進む' },
    { usage: button(6), label: 'ボタン 6' },
    { usage: button(7), label: 'ボタン 7' },
    { usage: button(8), label: 'ボタン 8' },
];

const K = (code) => (U.KEYBOARD_PAGE | code) >>> 0;
export const KEY = {
    CTRL: K(0xE0), SHIFT: K(0xE1), OPT: K(0xE2), CMD: K(0xE3),
    RIGHT: K(0x4F), LEFT: K(0x50), DOWN: K(0x51), UP: K(0x52),
};

// macOS shortcuts that are handy on extra mouse buttons
export const PRESETS = [
    { label: 'Mission Control', usages: [KEY.CTRL, KEY.UP] },
    { label: 'アプリケーションウインドウ', usages: [KEY.CTRL, KEY.DOWN] },
    { label: '左の操作スペースへ', usages: [KEY.CTRL, KEY.LEFT] },
    { label: '右の操作スペースへ', usages: [KEY.CTRL, KEY.RIGHT] },
    { label: 'コピー', usages: [KEY.CMD, K(0x06)] },
    { label: 'ペースト', usages: [KEY.CMD, K(0x19)] },
    { label: '取り消す', usages: [KEY.CMD, K(0x1D)] },
    { label: 'タブを閉じる', usages: [KEY.CMD, K(0x1A)] },
    { label: '前のタブ', usages: [KEY.CMD, KEY.SHIFT, K(0x2F)] },
    { label: '次のタブ', usages: [KEY.CMD, KEY.SHIFT, K(0x30)] },
];

export function presetFor(usages) {
    const key = sortKeys(usages).join(',');
    return PRESETS.find((p) => sortKeys(p.usages).join(',') === key) || null;
}

// KeyboardEvent.code -> HID keyboard usage (page 7)
export const CODE_TO_KEY = (() => {
    const t = {};
    for (let i = 0; i < 26; i++) {
        t['Key' + String.fromCharCode(65 + i)] = 0x04 + i;
    }
    for (let i = 1; i <= 9; i++) {
        t['Digit' + i] = 0x1E + i - 1;
    }
    t.Digit0 = 0x27;
    for (let i = 1; i <= 12; i++) {
        t['F' + i] = 0x3A + i - 1;
    }
    Object.assign(t, {
        Enter: 0x28, Escape: 0x29, Backspace: 0x2A, Tab: 0x2B, Space: 0x2C, Minus: 0x2D,
        Equal: 0x2E, BracketLeft: 0x2F, BracketRight: 0x30, Backslash: 0x31, Semicolon: 0x33,
        Quote: 0x34, Backquote: 0x35, Comma: 0x36, Period: 0x37, Slash: 0x38,
        Home: 0x4A, PageUp: 0x4B, Delete: 0x4C, End: 0x4D, PageDown: 0x4E,
        ArrowRight: 0x4F, ArrowLeft: 0x50, ArrowDown: 0x51, ArrowUp: 0x52,
        IntlRo: 0x87, IntlYen: 0x89, Lang1: 0x90, Lang2: 0x91,
        ControlLeft: 0xE0, ShiftLeft: 0xE1, AltLeft: 0xE2, MetaLeft: 0xE3,
        ControlRight: 0xE4, ShiftRight: 0xE5, AltRight: 0xE6, MetaRight: 0xE7,
    });
    for (const k of Object.keys(t)) {
        t[k] = K(t[k]);
    }
    return t;
})();

const KEY_SYMBOLS = {
    0xE0: '⌃', 0xE1: '⇧', 0xE2: '⌥', 0xE3: '⌘', 0xE4: '⌃', 0xE5: '⇧', 0xE6: '⌥', 0xE7: '⌘',
    0x28: '↩', 0x29: 'esc', 0x2A: '⌫', 0x2B: '⇥', 0x2C: 'space', 0x4C: '⌦',
    0x4F: '→', 0x50: '←', 0x51: '↓', 0x52: '↑', 0x4A: 'home', 0x4D: 'end', 0x4B: 'pgup', 0x4E: 'pgdn',
    0x90: 'かな', 0x91: '英数', 0x89: '¥', 0x87: '_',
};

export function keyLabel(usage) {
    const c = usage & 0xFFFF;
    if (KEY_SYMBOLS[c]) {
        return KEY_SYMBOLS[c];
    }
    if (c >= 0x04 && c <= 0x1D) {
        return String.fromCharCode(65 + c - 0x04);
    }
    if (c >= 0x1E && c <= 0x26) {
        return String(c - 0x1E + 1);
    }
    if (c === 0x27) {
        return '0';
    }
    if (c >= 0x3A && c <= 0x45) {
        return 'F' + (c - 0x3A + 1);
    }
    const punct = { 0x2D: '-', 0x2E: '=', 0x2F: '[', 0x30: ']', 0x31: '\\', 0x33: ';', 0x34: "'", 0x35: '`', 0x36: ',', 0x37: '.', 0x38: '/' };
    return punct[c] || `キー 0x${c.toString(16)}`;
}

export function keysLabel(usages) {
    const p = presetFor(usages);
    const keys = sortKeys(usages).map(keyLabel).join('');
    return p ? `${p.label}（${keys}）` : keys;
}

const TARGET_LABELS = {
    [U.LAYER1]: 'レイヤー 1',
    [U.LAYER2]: 'レイヤー 2',
    [U.NOTHING]: 'なし',
    [U.PINCH_ACTIVE]: 'ピンチ（押している間）',
    [U.PINCH]: 'ピンチ量',
    [U.SCROLL_ACTIVE]: 'トラックパッドスクロール（押している間）',
    [U.SCROLL_X]: 'スクロール X',
    [U.SCROLL_Y]: 'スクロール Y',
    [U.WHEEL_X]: 'ホイール（トラックパッド経由）X',
    [U.WHEEL_Y]: 'ホイール（トラックパッド経由）',
    [U.TAP_BUTTON]: 'タップ用ボタン（2 回でスマートズーム）',
    [U.SINGLE_TAP]: 'タップ用ボタンの 1 回タップ',
    [U.CUR_X]: 'カーソル X',
    [U.CUR_Y]: 'カーソル Y',
    [U.VSCROLL]: 'ホイール',
    [U.HSCROLL]: '横スクロール',
};

// any usage, for the "kept as is" list
export function usageLabel(usage) {
    if (usage in TARGET_LABELS) {
        return TARGET_LABELS[usage];
    }
    const n = buttonNumber(usage);
    if (n !== null) {
        return buttonLabel(n);
    }
    if (isKey(usage)) {
        return 'キー ' + keyLabel(usage);
    }
    if ((usage >>> 16) === 0xFFF1) {
        return `レイヤー ${usage & 0xFFFF}`;
    }
    if ((usage >>> 16) === 0xFFF2) {
        return `マクロ ${usage & 0xFFFF}`;
    }
    if ((usage >>> 16) === 0xFFF3) {
        return `式 ${usage & 0xFFFF}`;
    }
    return '0x' + (usage >>> 0).toString(16).padStart(8, '0');
}

// one mapping as text, for the lists of mappings this screen keeps as they are
export function mappingText(x) {
    const layers = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => x.layers & (1 << i)).join(',');
    const flags = [x.flags & 1 && 'sticky', x.flags & 2 && 'タップ', x.flags & 4 && 'ホールド'].filter(Boolean).join(' ');
    return {
        from: usageLabel(x.source),
        to: usageLabel(x.target),
        detail: `×${(x.scaling / 1000).toFixed(2)}　レイヤー ${layers}${flags ? '　' + flags : ''}`,
    };
}

export const KNOWN_DEVICES = {
    '046d:c548': 'Logi Bolt 受信機',
    '046d:c52b': 'Logi Unifying 受信機',
    '046d:c547': 'Logitech USB 受信機',
};

export function deviceLabel(vid, pid) {
    const id = `${vid.toString(16).padStart(4, '0')}:${pid.toString(16).padStart(4, '0')}`;
    return { id, name: KNOWN_DEVICES[id] || 'USB 機器' };
}

export function pressLabel(press) {
    switch (press.type) {
        case 'default': return 'そのまま';
        case 'none': return '何もしない';
        case 'keys': return keysLabel(press.usages);
        case 'usage': {
            const c = CLICK_CHOICES.find((x) => x.usage === press.usage);
            return c ? c.label : usageLabel(press.usage);
        }
    }
    return '';
}

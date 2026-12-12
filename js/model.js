// Converts between the device's mapping list and the settings shown on screen.
//
// Mapping: {source, target, scaling, layers, flags, hubPorts} (usages as numbers,
// layers as a bit mask: bit 0 = layer 0 ...). The shapes produced here are the same as
// tools/remapctl.py mt2_mappings():
//   button held = scroll:  B→Layer 1, B→(tap action, TAP), B→Scroll active   on layers 0+1
//                          Cursor X/Y → Scroll X/Y                          on layer 1
//   button held = pinch:   B→Layer 2, B→(tap action, TAP), B→Pinch active    on layers 0+2
//                          Cursor Y → Pinch, Cursor X → nothing             on layer 2
//     with smart zoom:     B→Tap button instead of B→(tap action, TAP)      on layers 0+2
//                          Single tap → tap action                          on layers 0-2
//                          (two quick taps = two-finger double tap; a single tap comes out
//                          as "Single tap" once no second one follows, firmware mt2.h)
//   plain button:          B→target(s)                                      on layers 0-2
//   wheel:                 V scroll → V scroll × scaling                    on layers 0-2, or
//                          V scroll → Wheel Y (through the trackpad: smooth, with momentum)
//                          × -scaling × WHEEL_PAD_UNITS
//   wheel tilt:            H scroll → H scroll × scaling (reversed / faster), or
//                          H scroll → target, scaling -1000 (tilt left) / +1000 (tilt right):
//                          a relative input presses a button target when input × scaling > 0
// Anything that doesn't fit these shapes is kept as it is ("extra") and written back.

export const U = {
    BUTTON_PAGE: 0x00090000,
    KEYBOARD_PAGE: 0x00070000,
    CUR_X: 0x00010030,
    CUR_Y: 0x00010031,
    VSCROLL: 0x00010038,
    HSCROLL: 0x000C0238,
    LAYER1: 0xFFF10001,
    LAYER2: 0xFFF10002,
    NOTHING: 0x00000000,
    PINCH_ACTIVE: 0xFF200001,
    PINCH: 0xFF200002,
    SCROLL_ACTIVE: 0xFF200003,
    SCROLL_X: 0xFF200004,
    SCROLL_Y: 0xFF200005,
    WHEEL_X: 0xFF200006,
    WHEEL_Y: 0xFF200007,
    TAP_BUTTON: 0xFF200008,
    SINGLE_TAP: 0xFF200009,
};

// Wheel through the trackpad: pad units per notch at speed 1.0 (firmware mt2.h). The
// fingers move the opposite way to a wheel event's sign, so the scaling's sign flips.
export const WHEEL_PAD_UNITS = 300;

export const L0 = 1, L1 = 2, L2 = 4;
export const ALL_LAYERS = L0 | L1 | L2;
export const TAP = 2;

export const button = (n) => (U.BUTTON_PAGE | n) >>> 0;
export const buttonNumber = (usage) => ((usage >>> 16) === 0x0009 ? (usage & 0xFFFF) : null);
export const isKey = (usage) => (usage >>> 16) === 0x0007;
const MODIFIER_ORDER = [0xE0, 0xE4, 0xE2, 0xE6, 0xE1, 0xE5, 0xE3, 0xE7];  // ctrl, opt, shift, cmd

export function sortKeys(usages) {
    const rank = (u) => {
        const i = MODIFIER_ORDER.indexOf(u & 0xFFFF);
        return i >= 0 ? i : 100;
    };
    return [...usages].sort((a, b) => rank(a) - rank(b) || a - b);
}

// What a button press does:
//   {type: 'default'}           the button itself (unchanged)
//   {type: 'usage', usage}      another button / click
//   {type: 'keys', usages}      a key or shortcut (keyboard usages, sent together)
//   {type: 'none'}              nothing
// What holding it does: 'none' | 'scroll' | 'pinch'

export function defaultModel() {
    return {
        buttons: {},  // button number -> {press, hold}
        scroll: { speed: 1.5, reverse: false, horizontal: true },
        pinch: { speed: 1.0, reverse: false, smartZoom: false },
        wheel: { speed: 1.0, reverse: false, momentum: false },
        // tilt: mode 'scroll' (horizontal scroll) or 'actions' (left / right: press as above,
        // without 'default')
        tilt: { mode: 'scroll', speed: 1.0, reverse: false, left: { type: 'none' }, right: { type: 'none' } },
        tiltLocked: false,  // tilt mappings this screen can't show (kept in extra)
        extra: [],    // mappings kept as they are
        lockedButtons: [],  // buttons whose mappings are all in extra
        orphanAxes: { scroll: [], pinch: [] },
    };
}

const m = (source, target, scaling, layers, flags = 0) =>
    ({ source: source >>> 0, target: target >>> 0, scaling, layers, flags, hubPorts: 0 });

function pressTargets(press) {
    return press.type === 'usage' ? [press.usage] : press.type === 'keys' ? sortKeys(press.usages) : [];
}

function speedScaling(speed, negative) {
    const s = Math.round(speed * 1000);
    return negative ? -s : s;
}

// ---------------- model -> mappings ----------------

export function modelToMappings(model) {
    const out = [];
    let anyScroll = false;
    let anyPinch = false;
    const singleTap = [];  // targets of "Single tap" (smart zoom)
    const buttons = Object.keys(model.buttons).map(Number).sort((a, b) => a - b);
    for (const n of buttons) {
        const { press, hold } = model.buttons[n];
        const b = button(n);
        const tapTargets = (press.type === 'default') ? [b]
            : (press.type === 'usage') ? [press.usage]
                : (press.type === 'keys') ? sortKeys(press.usages)
                    : [];
        if (hold === 'scroll' || hold === 'pinch') {
            const layer = hold === 'scroll' ? L1 : L2;
            const mask = L0 | layer;
            out.push(m(b, hold === 'scroll' ? U.LAYER1 : U.LAYER2, 1000, mask));
            if (hold === 'pinch' && model.pinch.smartZoom) {
                out.push(m(b, U.TAP_BUTTON, 1000, mask));
                tapTargets.filter((t) => !singleTap.includes(t)).forEach((t) => singleTap.push(t));
            } else {
                for (const t of tapTargets) {
                    out.push(m(b, t, 1000, mask, TAP));
                }
            }
            out.push(m(b, hold === 'scroll' ? U.SCROLL_ACTIVE : U.PINCH_ACTIVE, 1000, mask));
            anyScroll ||= hold === 'scroll';
            anyPinch ||= hold === 'pinch';
        } else if (press.type === 'none') {
            out.push(m(b, U.NOTHING, 1000, ALL_LAYERS));
        } else if (press.type !== 'default') {
            for (const t of tapTargets) {
                out.push(m(b, t, 1000, ALL_LAYERS));
            }
        }
    }
    if (anyScroll) {
        // ball down (positive Y) moves the fingers up: page down with natural scrolling
        const s = speedScaling(model.scroll.speed, !model.scroll.reverse);
        out.push(model.scroll.horizontal ? m(U.CUR_X, U.SCROLL_X, s, L1) : m(U.CUR_X, U.NOTHING, 1000, L1));
        out.push(m(U.CUR_Y, U.SCROLL_Y, s, L1));
    }
    singleTap.forEach((t) => out.push(m(U.SINGLE_TAP, t, 1000, ALL_LAYERS)));
    if (anyPinch) {
        // ball up (negative Y) spreads the fingers: zoom in
        out.push(m(U.CUR_Y, U.PINCH, speedScaling(model.pinch.speed, !model.pinch.reverse), L2));
        out.push(m(U.CUR_X, U.NOTHING, 1000, L2));
    }
    if (model.wheel.momentum) {
        out.push(m(U.VSCROLL, U.WHEEL_Y, speedScaling(model.wheel.speed * WHEEL_PAD_UNITS, !model.wheel.reverse), ALL_LAYERS));
    } else if (model.wheel.reverse || model.wheel.speed !== 1) {
        out.push(m(U.VSCROLL, U.VSCROLL, speedScaling(model.wheel.speed, model.wheel.reverse), ALL_LAYERS));
    }
    const tilt = model.tilt;
    if (tilt && !model.tiltLocked) {
        if (tilt.mode === 'scroll') {
            if (tilt.reverse || tilt.speed !== 1) {
                out.push(m(U.HSCROLL, U.HSCROLL, speedScaling(tilt.speed, tilt.reverse), ALL_LAYERS));
            }
        } else {
            const left = pressTargets(tilt.left);
            const right = pressTargets(tilt.right);
            left.forEach((t) => out.push(m(U.HSCROLL, t, -1000, ALL_LAYERS)));
            right.forEach((t) => out.push(m(U.HSCROLL, t, 1000, ALL_LAYERS)));
            if (!left.length && !right.length) {
                out.push(m(U.HSCROLL, U.NOTHING, 1000, ALL_LAYERS));  // tilting does nothing
            }
        }
    }
    const orphans = model.orphanAxes || { scroll: [], pinch: [] };
    if (!anyScroll) {
        out.push(...orphans.scroll.map((x) => ({ ...x })));
    }
    if (!anyPinch) {
        out.push(...orphans.pinch.map((x) => ({ ...x })));
    }
    return out.concat(model.extra.map((x) => ({ ...x })));
}

// ---------------- mappings -> model ----------------

const same = (a, b) => a.source === b.source && a.target === b.target && a.scaling === b.scaling &&
    a.layers === b.layers && a.flags === b.flags && (a.hubPorts || 0) === (b.hubPorts || 0);

function takeOne(list, pred) {
    const i = list.findIndex(pred);
    return i >= 0 ? list.splice(i, 1)[0] : null;
}

function pressFromTargets(n, targets) {
    if (targets.length === 0) {
        return { type: 'none' };
    }
    if (targets.length === 1 && targets[0] === button(n)) {
        return { type: 'default' };
    }
    if (targets.length === 1 && targets[0] === U.NOTHING) {
        return { type: 'none' };
    }
    if (targets.every(isKey)) {
        return { type: 'keys', usages: sortKeys(targets) };
    }
    if (targets.length === 1) {
        return { type: 'usage', usage: targets[0] };
    }
    return null;
}

// The mappings of one button, if they have one of the shapes above. singleTap: the
// targets of "Single tap" (null if those mappings don't have the plain shape).
function decodeButton(n, list, singleTap) {
    const b = button(n);
    const plain = (x) => x.scaling === 1000 && !(x.hubPorts || 0);
    for (const hold of ['scroll', 'pinch']) {
        const mask = L0 | (hold === 'scroll' ? L1 : L2);
        const layerTarget = hold === 'scroll' ? U.LAYER1 : U.LAYER2;
        const activeTarget = hold === 'scroll' ? U.SCROLL_ACTIVE : U.PINCH_ACTIVE;
        const has = (t, f) => list.some((x) => plain(x) && x.target === t && x.layers === mask && x.flags === f);
        if (hold === 'pinch' && has(layerTarget, 0) && has(activeTarget, 0) && has(U.TAP_BUTTON, 0)) {
            if (list.length !== 3 || !singleTap) {
                return null;
            }
            const press = pressFromTargets(n, singleTap);
            return press ? { press, hold, smartZoom: true } : null;
        }
        if (has(layerTarget, 0) && has(activeTarget, 0)) {
            const taps = list.filter((x) => !(x.flags === 0 && (x.target === layerTarget || x.target === activeTarget)));
            if (taps.length !== list.length - 2 ||
                !taps.every((x) => plain(x) && x.layers === mask && x.flags === TAP)) {
                return null;
            }
            const press = pressFromTargets(n, taps.map((x) => x.target));
            return press ? { press, hold } : null;
        }
    }
    if (!list.every((x) => plain(x) && x.layers === ALL_LAYERS && x.flags === 0)) {
        return null;
    }
    const press = pressFromTargets(n, list.map((x) => x.target));
    if (!press || press.type === 'default') {
        return null;  // a mapping to itself; keep it as it is
    }
    return { press, hold: 'none' };
}

function decodeTilt(list) {
    const plain = list.every((x) => x.layers === ALL_LAYERS && !x.flags && !x.hubPorts);
    if (!plain) {
        return null;
    }
    const base = defaultModel().tilt;
    if (list.length === 1 && list[0].target === U.HSCROLL && list[0].scaling !== 0) {
        return { ...base, speed: Math.abs(list[0].scaling) / 1000, reverse: list[0].scaling < 0 };
    }
    if (list.length === 1 && list[0].target === U.NOTHING && list[0].scaling === 1000) {
        return { ...base, mode: 'actions' };
    }
    if (list.some((x) => x.target === U.HSCROLL || x.target === U.NOTHING || Math.abs(x.scaling) !== 1000)) {
        return null;
    }
    const side = (sign) => {
        const targets = list.filter((x) => Math.sign(x.scaling) === sign).map((x) => x.target);
        if (!targets.length) {
            return { type: 'none' };
        }
        if (targets.every(isKey)) {
            return { type: 'keys', usages: sortKeys(targets) };
        }
        return targets.length === 1 ? { type: 'usage', usage: targets[0] } : null;
    };
    const left = side(-1);
    const right = side(1);
    return left && right ? { ...base, mode: 'actions', left, right } : null;
}

export function mappingsToModel(mappings) {
    const model = defaultModel();
    const rest = mappings.map((x) => ({ ...x, hubPorts: x.hubPorts || 0 }));

    // gesture axes
    const sy = takeOne(rest, (x) => x.source === U.CUR_Y && x.target === U.SCROLL_Y && x.layers === L1 && !x.flags && !x.hubPorts);
    let sx = null;
    if (sy) {
        model.scroll.speed = Math.abs(sy.scaling) / 1000;
        model.scroll.reverse = sy.scaling > 0;
        sx = takeOne(rest, (x) => x.source === U.CUR_X && x.layers === L1 && !x.flags && !x.hubPorts &&
            ((x.target === U.SCROLL_X && x.scaling === sy.scaling) || (x.target === U.NOTHING && x.scaling === 1000)));
        // (without any horizontal mapping the screen shows "off"; writing back then adds
        // "Cursor X → nothing", so the cursor no longer drifts while scrolling)
        model.scroll.horizontal = sx ? sx.target === U.SCROLL_X : false;
    }
    const py = takeOne(rest, (x) => x.source === U.CUR_Y && x.target === U.PINCH && x.layers === L2 && !x.flags && !x.hubPorts);
    let px = null;
    if (py) {
        model.pinch.speed = Math.abs(py.scaling) / 1000;
        model.pinch.reverse = py.scaling > 0;
        px = takeOne(rest, (x) => same(x, m(U.CUR_X, U.NOTHING, 1000, L2)));
    }
    const wheel = takeOne(rest, (x) => x.source === U.VSCROLL && (x.target === U.VSCROLL || x.target === U.WHEEL_Y) &&
        x.layers === ALL_LAYERS && !x.flags && !x.hubPorts && x.scaling !== 0);
    if (wheel && wheel.target === U.WHEEL_Y) {
        model.wheel.momentum = true;
        model.wheel.speed = Math.round(Math.abs(wheel.scaling) / WHEEL_PAD_UNITS) / 1000;
        model.wheel.reverse = wheel.scaling > 0;
    } else if (wheel) {
        model.wheel.speed = Math.abs(wheel.scaling) / 1000;
        model.wheel.reverse = wheel.scaling < 0;
    }

    // wheel tilt
    const tiltMaps = rest.filter((x) => x.source === U.HSCROLL);
    if (tiltMaps.length) {
        const t = decodeTilt(tiltMaps);
        if (t) {
            model.tilt = t;
            tiltMaps.forEach((x) => rest.splice(rest.indexOf(x), 1));
        } else {
            model.tiltLocked = true;  // stays in rest, so in extra
        }
    }

    // "Single tap" (smart zoom), taken out of rest if a button uses it
    const singles = rest.filter((x) => x.source === U.SINGLE_TAP);
    const singleTap = singles.every((x) => x.layers === ALL_LAYERS && !x.flags && !x.hubPorts && x.scaling === 1000)
        ? singles.map((x) => x.target) : null;

    // buttons
    const bySource = new Map();
    for (const x of rest) {
        if (buttonNumber(x.source) !== null) {
            if (!bySource.has(x.source)) {
                bySource.set(x.source, []);
            }
            bySource.get(x.source).push(x);
        }
    }
    const decoded = new Set();
    for (const [source, list] of bySource) {
        const n = buttonNumber(source);
        const d = decodeButton(n, list, singleTap);
        if (d) {
            if (d.smartZoom) {
                delete d.smartZoom;
                model.pinch.smartZoom = true;
                singles.forEach((x) => decoded.add(x));
            }
            model.buttons[n] = d;
            list.forEach((x) => decoded.add(x));
        } else {
            model.lockedButtons.push(n);
        }
    }
    model.extra = rest.filter((x) => !decoded.has(x));
    // Axis mappings without a button held for that gesture are kept as they were, but
    // only written back while no button uses the gesture (else they'd be doubled).
    const holds = Object.values(model.buttons).map((x) => x.hold);
    model.orphanAxes = {
        scroll: holds.includes('scroll') ? [] : [sy, sx].filter(Boolean),
        pinch: holds.includes('pinch') ? [] : [py, px].filter(Boolean),
    };
    return model;
}

// Compares two mapping lists ignoring order.
export function sameMappings(a, b) {
    const key = (x) => [x.source, x.target, x.scaling, x.layers, x.flags, x.hubPorts || 0].join(',');
    const ka = a.map(key).sort();
    const kb = b.map(key).sort();
    return ka.length === kb.length && ka.every((k, i) => k === kb[i]);
}

export function cloneModel(model) {
    return JSON.parse(JSON.stringify(model));
}

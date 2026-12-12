// "スクロール・ピンチ" and "慣性": settings on the left, a place to try them on the right.

import { h, icon, page, group, row, switchControl, sliderControl, button } from './ui.js?v=8e2965990b';
import { tryPad } from './trypad.js?v=8e2965990b';
import { DEFAULT_PARAMS } from './demo-device.js?v=8e2965990b';

const times = (v) => '×' + v.toFixed(2);

function unusedNote(ctx, hold) {
    if (Object.values(ctx.state.model.buttons).some((b) => b.hold === hold)) {
        return null;
    }
    const name = hold === 'scroll' ? 'スクロール' : 'ピンチ';
    return h('div', { class: 'note inline' }, icon('info', 16),
        h('span', {}, `「押しながら${name}」のボタンがないので、今は使われていません。`),
        h('button', { type: 'button', class: 'link', onclick: () => ctx.go('buttons') }, 'ボタンを設定'));
}

export function renderMotionPage(ctx) {
    const m = ctx.state.model;
    const set = (fn) => (v) => {
        fn(v);
        ctx.changed();
    };
    return page({
        title: 'スクロール・ピンチ',
        lead: 'ボタンを押しながらボールを動かしたときの速さと向き、ホイールの設定です。右の枠ですぐ試せます。',
        main: h('div', { class: 'groups' },
            group('トラックパッドスクロール', 'ボタンを押しながらボールを動かす（2 本指スクロール）',
                unusedNote(ctx, 'scroll'),
                row('速さ', null, sliderControl({
                    min: 0.25, max: 4, step: 0.05, value: m.scroll.speed, format: times, label: 'スクロールの速さ', key: 'scroll-speed',
                    onInput: set((v) => { m.scroll.speed = v; }),
                })),
                row('逆向きにする', '標準: ボールを下へ転がすとページが下へ進む', switchControl({
                    checked: m.scroll.reverse, label: 'スクロールを逆向きにする', key: 'scroll-reverse',
                    onChange: set((v) => { m.scroll.reverse = v; }),
                })),
                row('横スクロールも使う', 'オフにすると縦だけ（斜めにずれにくくなります）', switchControl({
                    checked: m.scroll.horizontal, label: '横スクロールも使う', key: 'scroll-horizontal',
                    onChange: set((v) => { m.scroll.horizontal = v; }),
                }))),
            group('ピンチ（拡大・縮小）', 'ボタンを押しながらボールを上下に動かす',
                unusedNote(ctx, 'pinch'),
                row('速さ', null, sliderControl({
                    min: 0.25, max: 4, step: 0.05, value: m.pinch.speed, format: times, label: 'ピンチの速さ', key: 'pinch-speed',
                    onInput: set((v) => { m.pinch.speed = v; }),
                })),
                row('逆向きにする', '標準: ボールを上へ転がすと拡大', switchControl({
                    checked: m.pinch.reverse, label: 'ピンチを逆向きにする', key: 'pinch-reverse',
                    onChange: set((v) => { m.pinch.reverse = v; }),
                })),
                row('2 回押しでスマートズーム', 'ボタンをすばやく 2 回押すと、トラックパッドの 2 本指ダブルタップと同じように拡大・元に戻します。1 回押しの動作（進むなど）は約 0.25 秒あとに出ます', switchControl({
                    checked: m.pinch.smartZoom, label: '2 回押しでスマートズーム', key: 'pinch-smart-zoom',
                    onChange: set((v) => { m.pinch.smartZoom = v; }),
                }))),
            h('div', { dataset: { flash: 'wheel' }, class: 'flash-target' },
                group('ホイール', 'ふつうは 1 段ずつ。なめらかにするとトラックパッド経由になります',
                    row('なめらかにして慣性を付ける', '回している間は一定の速さでなめらかに進み、速く回して止めるとトラックパッドのように滑り続けます。逆に回すと止まります', switchControl({
                        checked: m.wheel.momentum, label: 'ホイールをなめらかにして慣性を付ける', key: 'wheel-momentum',
                        onChange: set((v) => { m.wheel.momentum = v; }),
                    })),
                    row('速さ', null, sliderControl({
                        min: 0.5, max: 4, step: 0.25, value: m.wheel.speed, format: times, label: 'ホイールの速さ', key: 'wheel-speed',
                        onInput: set((v) => { m.wheel.speed = v; }),
                    })),
                    row('逆向きにする', 'Mac の「ナチュラルなスクロール」に対して逆。トラックパッドスクロールには影響しません', switchControl({
                        checked: m.wheel.reverse, label: 'ホイールを逆向きにする', key: 'wheel-reverse',
                        onChange: set((v) => { m.wheel.reverse = v; }),
                    }))))),
        panel: tryPad(),
        panelLabel: '試す',
    });
}

// ---------------- momentum ----------------

const PARAM_INFO = [
    ['stop_frames', 'ボールが急に止まったとみなすまで', 1, 20, 'フレーム'],
    ['coast_quiet_ms', '惰性が終わったとみなす静止時間', 8, 1000, 'ms'],
    ['coast_max_ms', '惰性を無視する最長時間', 0, 10000, 'ms'],
    ['coast_check_ms', '惰性が減速しているか見る間隔', 16, 1000, 'ms'],
    ['coast_slowing_pct', 'その間に落ちるべき速さ（以下）', 50, 100, '%'],
    ['coast_speedup_pct', '押し直したとみなす加速', 100, 250, '%'],
    ['coast_speedup_min', '押し直し判定の上乗せ', 0, 100, ''],
    ['coast_reverse_travel', '逆回転で慣性を止める距離', 1, 255, ''],
    ['suppress_quiet_ms', 'ボタンを離した後、惰性の転がりをカーソルに出さない（静止まで）', 0, 1000, 'ms'],
    ['suppress_max_ms', '同（最長。手で動かし始めたらすぐ戻ります）', 0, 5000, 'ms'],
];

let detailsOpen = false;

export function renderMomentumPage(ctx) {
    const p = ctx.state.params;
    const main = !p
        ? h('div', { class: 'note' }, icon('info', 16),
            h('span', {}, 'この Pico のファームウェアは慣性の調整に対応していません（古いファームウェア）。'))
        : momentumGroups(ctx, p);
    return page({
        title: '慣性',
        lead: 'ボールを弾いたとき、ホイールを速く回したときに付く慣性の出方です。右の枠で確かめながら調整できます。',
        main,
        panel: tryPad(),
        panelLabel: '試す',
    });
}

function momentumGroups(ctx, p) {
    const set = (k) => (v) => {
        p[k] = v;
        ctx.changed();
    };
    const level = (v) => (v <= 9 ? '出やすい' : v <= 18 ? 'ふつう' : '出にくい');
    return h('div', { class: 'groups' },
        group('慣性の付き方', null,
            row('ボタンを押したままでも慣性を付ける', 'オフでも、ボールを転がしながらボタンを離せば慣性が付きます', switchControl({
                checked: !!p.held_momentum, label: 'ボタンを押したままでも慣性を付ける', key: 'held-momentum',
                onChange: (v) => set('held_momentum')(v ? 1 : 0),
            })),
            row('慣性の出やすさ', '弾いたとみなす速さ。左ほどゆっくり転がしても慣性が付きます', sliderControl({
                min: 4, max: 48, step: 1, value: p.flick_min_speed, label: '慣性の出やすさ', key: 'flick-min',
                format: (v) => `${v}（${level(v)}）`, onInput: set('flick_min_speed'),
            })),
            row('減速の見きわめ', '最高速からこの割合まで遅くなったら「手を離れた」とみなします。大きいほど早めに慣性へ', sliderControl({
                min: 50, max: 95, step: 1, value: p.flick_drop_pct, label: '減速の見きわめ', key: 'flick-drop',
                format: (v) => `${v}%`, onInput: set('flick_drop_pct'),
            }))),
        group('ホイールの慣性', '「なめらかにして慣性を付ける」をオンにしたホイールを、続けて速く回して止めたとき',
            ctx.state.model.wheel.momentum ? null : h('div', { class: 'note inline' }, icon('info', 16),
                h('span', {}, 'ホイールの「なめらかにして慣性を付ける」がオフなので、今は使われていません。'),
                h('button', { type: 'button', class: 'link', onclick: () => ctx.go('motion') }, 'ホイールを設定')),
            row('続けて回す段数', 'この段数以上を続けて速く回したときだけ慣性が付きます。大きいほど付きにくい', sliderControl({
                min: 2, max: 30, step: 1, value: p.wheel_flick_notches, label: '慣性が付くまでに続けて回す段数', key: 'wheel-flick-notches',
                format: (v) => `${v} 段`, onInput: set('wheel_flick_notches'),
            })),
            row('回す速さ', 'その段数を平均してこの速さ以上で回したとき。大きいほど付きにくい', sliderControl({
                min: 5, max: 60, step: 1, value: Math.round(1000 / p.wheel_flick_gap_ms), label: '慣性が付く回す速さ', key: 'wheel-flick-rate',
                format: (v) => `毎秒 ${v} 段`, onInput: (v) => set('wheel_flick_gap_ms')(Math.min(200, Math.max(10, Math.round(1000 / v)))),
            }))),
        h('details', {
            class: 'group details', open: detailsOpen,
            ontoggle: (e) => { detailsOpen = e.target.open; },
        },
            h('summary', { class: 'group-head' },
                h('div', {}, h('h2', {}, '詳細な設定'), h('p', {}, '惰性の見分け方と、ボタンを離した後のカーソル'))),
            h('div', { class: 'group-body' }, ...PARAM_INFO.map(([k, label, min, max, unit]) =>
                row(label, null, h('span', { class: 'number' },
                    h('input', {
                        type: 'number', min, max, value: p[k], 'aria-label': label, dataset: { key: 'param:' + k },
                        onchange: (e) => {
                            const v = Math.max(min, Math.min(max, Math.round(Number(e.target.value) || 0)));
                            e.target.value = v;
                            set(k)(v);
                        },
                    }),
                    h('small', {}, unit)))))),
        h('div', { class: 'groups-foot' },
            button('慣性の設定を既定値に戻す', {
                kind: 'ghost', iconName: 'undo', key: 'momentum-defaults',
                onClick: () => {
                    ctx.state.params = { ...DEFAULT_PARAMS };
                    ctx.changed();
                    ctx.rerender();
                },
            })));
}

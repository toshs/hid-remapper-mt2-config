// "接続と本体": what's plugged into the Pico, the Logitech DPI button, the Pico itself, and
// the mappings this screen keeps as they are.

import { h, icon, page, group, row, button } from './ui.js?v=8e2965990b';
import { U, buttonNumber } from './model.js?v=8e2965990b';
import { deviceLabel } from './names.js?v=8e2965990b';
import { mappingList } from './page-buttons.js?v=8e2965990b';

export const MT2_DESC = 6;

function chip(kind, text) {
    return h('span', { class: `status ${kind}` }, h('i', {}), text);
}

function inputRow(ctx) {
    const s = ctx.state.host;
    if (!s) {
        return row('入力機器', 'このファームウェアは入力側の状態を報告しません', null);
    }
    if (!(s.port_flags & 2)) {
        return row('何もつながっていません', 'Pico の USB ポートに受信機かマウスを挿してください', chip('warn', '未接続'));
    }
    if (!s.hid_interfaces) {
        return row('認識中', '機器はつながっていますが、まだ使える状態になっていません', chip('warn', '認識中'));
    }
    const d = deviceLabel(s.vid, s.pid);
    return row(d.name, `${d.id}　ボタン ${ctx.state.theirButtons} 個　${s.port_flags & 4 ? 'フルスピード' : 'ロースピード'}`, chip('ok', '接続中'));
}

function dpiRow(ctx) {
    const hp = ctx.state.hidpp;
    if (!hp || hp.state === 0) {
        return null;
    }
    if (!hp.dpiCid) {
        return row('Logitech の DPI ボタン', 'マウスの応答待ち（マウスを動かすと再試行します）', chip('warn', '確認中'));
    }
    return row('Logitech の DPI ボタン',
        `CID 0x${hp.dpiCid.toString(16).padStart(4, '0')}。${hp.diverted ? '割り当てがあるので Pico が受け取っています' : '割り当てがないので、マウス自身が精密モードを切り替えます'}`,
        chip(hp.diverted ? 'ok' : 'idle', hp.diverted ? 'Pico が使用中' : 'マウス側'));
}

export function renderDevicePage(ctx) {
    const mt2 = ctx.state.config.desc === MT2_DESC;
    const m = ctx.state.model;
    const kept = m.extra.filter((x) => !m.lockedButtons.includes(buttonNumber(x.source)) &&
        !(m.tiltLocked && x.source === U.HSCROLL));
    const orphans = [...m.orphanAxes.scroll, ...m.orphanAxes.pinch];
    return page({
        title: '接続と本体',
        lead: 'Pico と、Pico につないだマウスの状態です。',
        main: h('div', { class: 'groups' },
            group('入力機器', 'Pico の USB ポートにつないだもの', inputRow(ctx), dpiRow(ctx)),
            group('Pico', null,
                row('モード', mt2 ? 'トラックパッドモード（macOS のネイティブなスクロール・ピンチ）' : '通常マウスモード',
                    button(mt2 ? '通常マウスモードにする' : 'トラックパッドモードにする', {
                        kind: mt2 ? '' : 'primary', key: 'mode', onClick: () => ctx.setMode(mt2 ? 0 : MT2_DESC),
                    })),
                row('再起動', 'BOOTSEL なしで Pico を再起動します。保存していない変更は消えます', button('再起動', {
                    iconName: 'power', key: 'reboot',
                    onClick: () => ctx.rebootAsked(),
                })))),
        panel: h('div', { class: 'side-info' },
            h('div', { class: 'panel-head' }, h('h2', {}, 'この画面で扱わない割り当て'),
                h('p', {}, 'マクロや細かい設定など。保存してもそのまま残り、旧設定ツールで編集できます。')),
            kept.length || orphans.length
                ? mappingList([...kept, ...orphans])
                : h('p', { class: 'muted small' }, 'ありません。')),
        panelLabel: 'その他の割り当て',
        panelFit: true,
    });
}

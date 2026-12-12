// An in-memory stand-in for the Pico (opened with ?demo): speaks the same feature-report
// protocol as the firmware, so the screen can be tried and tested without hardware.

import { crc32 } from './crc32.js?v=8e2965990b';
import { CMD, CONFIG_VERSION, MT2_PARAM_FIELDS, REPORT_ID_CONFIG, REPORT_ID_MONITOR, unpack } from './protocol.js?v=8e2965990b';

// the configuration of the real device when this was written (tools/remapctl.py read)
export const SAMPLE_CONFIG = {
    flags: 64, passthru: 255, pst: 1000000, interval: 0, thold: 200000, debounce: 5, desc: 6, macroDur: 1,
};
export const SAMPLE_MAPPINGS = [
    { source: 0x00010038, target: 0x00010038, scaling: -1000, layers: 7, flags: 0, hubPorts: 0 },
    { source: 0x00090004, target: 0xfff10001, scaling: 1000, layers: 3, flags: 0, hubPorts: 0 },
    { source: 0x00090004, target: 0x00090004, scaling: 1000, layers: 3, flags: 2, hubPorts: 0 },
    { source: 0x00090004, target: 0xff200003, scaling: 1000, layers: 3, flags: 0, hubPorts: 0 },
    { source: 0x00010030, target: 0xff200004, scaling: -1500, layers: 2, flags: 0, hubPorts: 0 },
    { source: 0x00010031, target: 0xff200005, scaling: -1500, layers: 2, flags: 0, hubPorts: 0 },
    { source: 0x00090005, target: 0xfff10002, scaling: 1000, layers: 5, flags: 0, hubPorts: 0 },
    { source: 0x00090005, target: 0x00090005, scaling: 1000, layers: 5, flags: 2, hubPorts: 0 },
    { source: 0x00090005, target: 0xff200001, scaling: 1000, layers: 5, flags: 0, hubPorts: 0 },
    { source: 0x00010031, target: 0xff200002, scaling: -1000, layers: 4, flags: 0, hubPorts: 0 },
    { source: 0x00010030, target: 0x00000000, scaling: 1000, layers: 4, flags: 0, hubPorts: 0 },
];
export const DEFAULT_PARAMS = {
    version: 2, held_momentum: 1, flick_min_speed: 12, flick_drop_pct: 75, stop_frames: 3,
    coast_quiet_ms: 60, coast_max_ms: 1500, coast_check_ms: 80, coast_slowing_pct: 95,
    coast_speedup_pct: 130, coast_speedup_min: 3, coast_reverse_travel: 16,
    suppress_quiet_ms: 120, suppress_max_ms: 800,
    wheel_flick_notches: 6, wheel_flick_gap_ms: 40,
};
// an MX Ergo S on a Logi Bolt receiver, as the Pico reported it
const SAMPLE_THEIR_USAGES = [
    [0x00010030, 2], [0x00010038, 1], [0x00090001, 16], [0x000c0001, 767], [0x00070000, 256],
];

const SIZES = { u8: 1, u16: 2, u32: 4, i32: 4 };

function reply(fields) {
    const out = new Uint8Array(33);
    out[0] = REPORT_ID_CONFIG;
    const dv = new DataView(out.buffer, 1, 32);
    let pos = 0;
    for (const [type, value] of fields) {
        if (type === 'u8') dv.setUint8(pos, value);
        if (type === 'u16') dv.setUint16(pos, value, true);
        if (type === 'u32') dv.setUint32(pos, value >>> 0, true);
        if (type === 'i32') dv.setInt32(pos, value, true);
        pos += SIZES[type];
    }
    dv.setUint32(28, crc32(out.subarray(1, 29)), true);
    return new DataView(out.buffer);
}

export class DemoDevice {
    constructor() {
        this.productName = 'HID Remapper（デモ）';
        this.opened = true;
        this.config = { ...SAMPLE_CONFIG };
        this.mappings = SAMPLE_MAPPINGS.map((m) => ({ ...m }));
        this.params = { ...DEFAULT_PARAMS };
        this.persisted = this.snapshot();
        this.monitor = false;
        this.suspended = false;
        this.rebooted = 0;
        this.listeners = [];
        this.pending = reply([]);
    }

    snapshot() {
        return JSON.parse(JSON.stringify({ config: this.config, mappings: this.mappings, params: this.params }));
    }

    async open() {}
    async close() {}

    addEventListener(type, fn) {
        if (type === 'inputreport') {
            this.listeners.push(fn);
        }
    }

    removeEventListener(type, fn) {
        this.listeners = this.listeners.filter((x) => x !== fn);
    }

    // pretend a mouse button (or the wheel) was used: items [{usage, value}]
    emitMonitor(items) {
        if (!this.monitor) {
            return;
        }
        const data = new DataView(new ArrayBuffer(63));
        items.slice(0, 7).forEach((it, i) => {
            data.setUint32(i * 9, it.usage >>> 0, true);
            data.setInt32(i * 9 + 4, it.value, true);
        });
        for (const fn of this.listeners) {
            fn({ reportId: REPORT_ID_MONITOR, data });
        }
    }

    async sendFeatureReport(reportId, bytes) {
        const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        if (dv.getUint32(28, true) !== crc32(bytes.subarray(0, 28)) || dv.getUint8(0) !== CONFIG_VERSION) {
            this.pending = reply(Array(28).fill(['u8', 0xFF]));
            return;
        }
        const cmd = dv.getUint8(1);
        const data = new DataView(bytes.buffer, bytes.byteOffset + 2, 26);
        const c = this.config;
        switch (cmd) {
            case CMD.GET_CONFIG:
                this.pending = reply([['u8', CONFIG_VERSION], ['u8', c.flags], ['u8', c.passthru], ['u32', c.pst],
                    ['u16', this.mappings.length], ['u32', 0], ['u32', SAMPLE_THEIR_USAGES.length],
                    ['u8', c.interval], ['u32', c.thold], ['u8', c.debounce], ['u8', c.desc], ['u8', c.macroDur], ['u16', 0]]);
                break;
            case CMD.GET_MAPPING: {
                const [i] = unpack(data, ['u32']);
                const m = this.mappings[i];
                this.pending = reply([['u32', m.target], ['u32', m.source], ['i32', m.scaling],
                    ['u8', m.layers], ['u8', m.flags], ['u8', m.hubPorts]]);
                break;
            }
            case CMD.GET_THEIR_USAGES: {
                const [i] = unpack(data, ['u32']);
                const f = [];
                for (let j = 0; j < 3; j++) {
                    const u = SAMPLE_THEIR_USAGES[i + j] || [0, 0];
                    f.push(['u32', u[0]], ['u32', u[1]]);
                }
                this.pending = reply(f);
                break;
            }
            case CMD.SET_CONFIG: {
                const [flags, passthru, pst, interval, thold, debounce, desc, macroDur] =
                    unpack(data, ['u8', 'u8', 'u32', 'u8', 'u32', 'u8', 'u8', 'u8']);
                this.config = { flags, passthru, pst, interval, thold, debounce, desc, macroDur };
                break;
            }
            case CMD.CLEAR_MAPPING:
                this.mappings = [];
                break;
            case CMD.ADD_MAPPING: {
                const [target, source, scaling, layers, flags, hubPorts] =
                    unpack(data, ['u32', 'u32', 'i32', 'u8', 'u8', 'u8']);
                this.mappings.push({ source, target, scaling, layers, flags, hubPorts });
                break;
            }
            case CMD.PERSIST_CONFIG:
                this.persisted = this.snapshot();
                this.pending = reply([['u8', 1]]);
                break;
            case CMD.SUSPEND:
                this.suspended = true;
                break;
            case CMD.RESUME:
                this.suspended = false;
                break;
            case CMD.SET_MONITOR_ENABLED:
                [this.monitor] = unpack(data, ['u8']).map(Boolean);
                break;
            case CMD.GET_HOST_STATUS:
                this.pending = reply([['u8', 2], ['u8', 7], ['u8', 1], ['u8', 4], ['u16', 1], ['u16', 0],
                    ['u16', 1], ['u16', 4], ['u16', 0x046d], ['u16', 0xc548], ['u16', 429], ['u32', 1234]]);
                break;
            case CMD.GET_HIDPP_STATUS:
                // ready, device 2, feature 10, 9 controls, DPI = CID 0x00FD
                this.pending = reply([['u8', 5], ['u8', 2], ['u8', 10], ['u8', 9], ['u16', 0x00FD],
                    ['u8', this.mappings.some((m) => m.source === 0x00090020) ? 1 : 0], ['u8', 0], ['u8', 0], ['u8', 0]]);
                break;
            case CMD.GET_MT2_PARAMS:
                this.pending = reply(MT2_PARAM_FIELDS.map(([n, t]) => [t, this.params[n]]));
                break;
            case CMD.SET_MT2_PARAMS: {
                const vals = unpack(data, MT2_PARAM_FIELDS.map(([, t]) => t));
                this.params = Object.fromEntries(MT2_PARAM_FIELDS.map(([n], i) => [n, vals[i]]));
                break;
            }
            case CMD.REBOOT: {
                this.rebooted++;
                const p = JSON.parse(JSON.stringify(this.persisted));
                this.config = p.config;
                this.mappings = p.mappings;
                this.params = p.params;
                break;
            }
            default:
                this.pending = reply(Array(28).fill(['u8', 0xFF]));
        }
    }

    async receiveFeatureReport(reportId) {
        return this.pending;
    }
}

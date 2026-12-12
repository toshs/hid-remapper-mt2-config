// HID Remapper config protocol over WebHID (feature report 100, 32 bytes, CRC-32), the
// same format as hid-remapper/config-tool-web/code.js and tools/remapctl.py.
//
// Only the config and the mappings are written. Macros, expressions and quirks are left
// as they are on the device (they stay in its RAM and are persisted again unchanged).

import { crc32 } from './crc32.js?v=8e2965990b';

export const CONFIG_VERSION = 18;
export const REPORT_ID_CONFIG = 100;
export const REPORT_ID_MONITOR = 101;
const CONFIG_SIZE = 32;

export const CMD = {
    RESET_INTO_BOOTSEL: 1,
    SET_CONFIG: 2,
    GET_CONFIG: 3,
    CLEAR_MAPPING: 4,
    ADD_MAPPING: 5,
    GET_MAPPING: 6,
    PERSIST_CONFIG: 7,
    GET_THEIR_USAGES: 9,
    SUSPEND: 10,
    RESUME: 11,
    SET_MONITOR_ENABLED: 22,
    // hid-remapper-mt2 additions (firmware/src/types.h)
    GET_HOST_STATUS: 101,
    GET_MT2_PARAMS: 102,
    SET_MT2_PARAMS: 103,
    REBOOT: 104,
    GET_HIDPP_STATUS: 105,
};

// firmware/src/hidpp.h: the DPI button of a Logitech mouse shows up as button 32
export const HIDPP_DPI_USAGE = 0x00090020;

const SIZES = { u8: 1, u16: 2, u32: 4, i32: 4 };

// mt2_params_t (firmware/src/mt2.h), packed little endian
export const MT2_PARAM_FIELDS = [
    ['version', 'u8'], ['held_momentum', 'u8'], ['flick_min_speed', 'u16'],
    ['flick_drop_pct', 'u8'], ['stop_frames', 'u8'], ['coast_quiet_ms', 'u16'],
    ['coast_max_ms', 'u16'], ['coast_check_ms', 'u16'], ['coast_slowing_pct', 'u8'],
    ['coast_speedup_pct', 'u8'], ['coast_speedup_min', 'u8'], ['coast_reverse_travel', 'u8'],
    ['suppress_quiet_ms', 'u16'], ['suppress_max_ms', 'u16'],
    ['wheel_flick_notches', 'u8'], ['wheel_flick_gap_ms', 'u8'],
];

const HOST_STATUS_FIELDS = [
    ['line_states_seen', 'u8'], ['port_flags', 'u8'], ['devices', 'u8'], ['hid_interfaces', 'u8'],
    ['connects', 'u16'], ['disconnects', 'u16'], ['mounts', 'u16'], ['hid_mounts', 'u16'],
    ['vid', 'u16'], ['pid', 'u16'], ['desc_len', 'u16'], ['reports', 'u32'],
];

function write(dv, pos, type, value) {
    switch (type) {
        case 'u8': dv.setUint8(pos, value); break;
        case 'u16': dv.setUint16(pos, value, true); break;
        case 'u32': dv.setUint32(pos, value >>> 0, true); break;
        case 'i32': dv.setInt32(pos, value, true); break;
        default: throw new Error('bad type ' + type);
    }
}

function read(dv, pos, type) {
    switch (type) {
        case 'u8': return dv.getUint8(pos);
        case 'u16': return dv.getUint16(pos, true);
        case 'u32': return dv.getUint32(pos, true);
        case 'i32': return dv.getInt32(pos, true);
        default: throw new Error('bad type ' + type);
    }
}

// fields: [[type, value], ...]
export function packCommand(command, fields = []) {
    const bytes = new Uint8Array(CONFIG_SIZE);
    const dv = new DataView(bytes.buffer);
    dv.setUint8(0, CONFIG_VERSION);
    dv.setUint8(1, command);
    let pos = 2;
    for (const [type, value] of fields) {
        write(dv, pos, type, value);
        pos += SIZES[type];
    }
    dv.setUint32(CONFIG_SIZE - 4, crc32(bytes.subarray(0, CONFIG_SIZE - 4)), true);
    return bytes;
}

export function unpack(dv, types) {
    const out = [];
    let pos = 0;
    for (const type of types) {
        out.push(read(dv, pos, type));
        pos += SIZES[type];
    }
    return out;
}

function unpackNamed(dv, fields) {
    const vals = unpack(dv, fields.map(([, t]) => t));
    return Object.fromEntries(fields.map(([n], i) => [n, vals[i]]));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Remapper {
    // hid: a HIDDevice (WebHID) or anything with the same sendFeatureReport /
    // receiveFeatureReport / addEventListener (see demo-device.js)
    constructor(hid) {
        this.hid = hid;
        this.queue = Promise.resolve();
    }

    // Runs fn with the device to itself: commands and their replies never interleave.
    exclusive(fn) {
        const result = this.queue.then(fn);
        this.queue = result.catch(() => {});
        return result;
    }

    async send(command, fields = []) {
        await this.hid.sendFeatureReport(REPORT_ID_CONFIG, packCommand(command, fields));
    }

    // The reply may not be ready yet (e.g. while the config is being written to
    // flash); the device then answers with an empty report.
    async recv(types) {
        let delay = 2;
        for (let attempt = 0; attempt < 11; attempt++) {
            const raw = await this.hid.receiveFeatureReport(REPORT_ID_CONFIG);
            const data = new DataView(raw.buffer, raw.byteOffset + 1, raw.byteLength - 1);
            if (data.byteLength >= CONFIG_SIZE) {
                const body = new Uint8Array(data.buffer, data.byteOffset, CONFIG_SIZE - 4);
                if (data.getUint32(CONFIG_SIZE - 4, true) !== crc32(body)) {
                    throw new Error('受信データの CRC が一致しません');
                }
                return unpack(data, types);
            }
            await sleep(delay);
            delay *= 2;
        }
        throw new Error('デバイスから応答がありません');
    }

    async getConfig() {
        await this.send(CMD.GET_CONFIG);
        const [version, flags, passthru, pst, mappingCount, ourUsageCount, theirUsageCount,
            interval, thold, debounce, desc, macroDur, quirkCount] =
            await this.recv(['u8', 'u8', 'u8', 'u32', 'u16', 'u32', 'u32', 'u8', 'u32', 'u8', 'u8', 'u8', 'u16']);
        if (version !== CONFIG_VERSION) {
            throw new Error(`ファームウェアの設定形式 (${version}) に対応していません（${CONFIG_VERSION} が必要）`);
        }
        return { flags, passthru, pst, mappingCount, ourUsageCount, theirUsageCount,
            interval, thold, debounce, desc, macroDur, quirkCount };
    }

    async getMappings(count) {
        const out = [];
        for (let i = 0; i < count; i++) {
            await this.send(CMD.GET_MAPPING, [['u32', i]]);
            const [target, source, scaling, layers, flags, hubPorts] =
                await this.recv(['u32', 'u32', 'i32', 'u8', 'u8', 'u8']);
            out.push({ source, target, scaling, layers, flags, hubPorts });
        }
        return out;
    }

    // input usages of the connected devices as runs: [{usage, count}]
    async getTheirUsages(count) {
        const out = [];
        for (let i = 0; i < count; i += 3) {
            await this.send(CMD.GET_THEIR_USAGES, [['u32', i]]);
            const r = await this.recv(['u32', 'u32', 'u32', 'u32', 'u32', 'u32']);
            for (let j = 0; j < 3 && i + j < count; j++) {
                out.push({ usage: r[2 * j], count: r[2 * j + 1] });
            }
        }
        return out;
    }

    // null if the firmware doesn't know the command (it then answers with 0xFF bytes)
    async getHostStatus() {
        await this.send(CMD.GET_HOST_STATUS);
        const s = unpackNamed(new DataView(new Uint8Array(await this.recvRaw()).buffer), HOST_STATUS_FIELDS);
        return (s.line_states_seen === 0xFF && s.port_flags === 0xFF) ? null : s;
    }

    async getParams() {
        await this.send(CMD.GET_MT2_PARAMS);
        const p = unpackNamed(new DataView(new Uint8Array(await this.recvRaw()).buffer), MT2_PARAM_FIELDS);
        return (p.version === 0 || p.version === 0xFF) ? null : p;
    }

    // Logitech HID++ (DPI button): null if the firmware doesn't know the command
    async getHidppStatus() {
        await this.send(CMD.GET_HIDPP_STATUS, [['u32', 0]]);
        const raw = await this.recvRaw();
        if (raw.slice(0, 4).every((b) => b === 0xFF)) {
            return null;
        }
        const dv = new DataView(new Uint8Array(raw).buffer);
        return {
            state: dv.getUint8(0), deviceIndex: dv.getUint8(1), featureIndex: dv.getUint8(2),
            controlCount: dv.getUint8(3), dpiCid: dv.getUint16(4, true), diverted: !!dv.getUint8(6),
            pressed: !!dv.getUint8(7),
        };
    }

    async recvRaw() {
        return this.recv(Array(28).fill('u8'));
    }

    async readAll() {
        const config = await this.getConfig();
        const mappings = await this.getMappings(config.mappingCount);
        const theirUsages = await this.getTheirUsages(config.theirUsageCount);
        const params = await this.getParams();
        const host = await this.getHostStatus();
        const hidpp = await this.getHidppStatus();
        return { config, mappings, theirUsages, params, host, hidpp };
    }

    // Writes config + mappings (+ MT2 parameters). Without persist the change only lives
    // in the device's RAM until the next restart.
    async apply(config, mappings, params, persist) {
        await this.send(CMD.SUSPEND);
        let rc = 1;
        try {
            await this.send(CMD.SET_CONFIG, [
                ['u8', config.flags], ['u8', config.passthru], ['u32', config.pst], ['u8', config.interval],
                ['u32', config.thold], ['u8', config.debounce], ['u8', config.desc], ['u8', config.macroDur],
            ]);
            await this.send(CMD.CLEAR_MAPPING);
            for (const m of mappings) {
                await this.send(CMD.ADD_MAPPING, [
                    ['u32', m.target], ['u32', m.source], ['i32', m.scaling],
                    ['u8', m.layers], ['u8', m.flags], ['u8', m.hubPorts || 0],
                ]);
            }
            if (params) {
                await this.send(CMD.SET_MT2_PARAMS, MT2_PARAM_FIELDS.map(([n, t]) => [t, params[n]]));
            }
            if (persist) {
                await this.send(CMD.PERSIST_CONFIG);
                [rc] = await this.recv(['u8']);
            }
        } finally {
            await this.send(CMD.RESUME);
        }
        if (rc !== 1) {
            throw new Error(rc === 2 ? '設定が大きすぎて保存できません' : `保存に失敗しました（コード ${rc}）`);
        }
    }

    async setMonitor(enabled) {
        await this.send(CMD.SET_MONITOR_ENABLED, [['u8', enabled ? 1 : 0]]);
    }

    async reboot() {
        await this.send(CMD.REBOOT);
    }
}

// Monitor report (ID 101): up to 7 × {usage u32, value i32, hub_port u8}
export function parseMonitorReport(dv) {
    const items = [];
    for (let i = 0; i < 7 && (i + 1) * 9 <= dv.byteLength; i++) {
        const usage = dv.getUint32(i * 9, true);
        if (usage !== 0) {
            items.push({ usage, value: dv.getInt32(i * 9 + 4, true), hubPort: dv.getUint8(i * 9 + 8) });
        }
    }
    return items;
}

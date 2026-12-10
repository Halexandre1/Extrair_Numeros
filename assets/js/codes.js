/* =====================================================================
   Extrator e Editor PRO · motor de códigos (sem interface)
   ---------------------------------------------------------------------
   Reconhece, valida, converte e decodifica:
     • Boleto bancário: linha digitável (47) e código de barras (44)
     • Boleto de convênio/arrecadação: linha (48) e código de barras (44, começa com 8)
     • Chave de acesso de NF-e, NFC-e, CT-e, MDF-e etc. (44)
     • Pix "copia e cola" (BR Code / EMV), CNPJ (inclusive alfanumérico) e CPF
   Regras: FEBRABAN (boletos), Manual de Orientação do Contribuinte (chave de
   acesso) e Receita Federal (CNPJ alfanumérico).
   ===================================================================== */
(function (root) {
    'use strict';

    const digits = (s) => String(s || '').replace(/\D/g, '');

    // ---------------- Dígitos verificadores ----------------
    function mod10(num) {
        let sum = 0, w = 2;
        for (let i = num.length - 1; i >= 0; i--) {
            let r = Number(num[i]) * w;
            sum += r > 9 ? Math.floor(r / 10) + (r % 10) : r;
            w = w === 2 ? 1 : 2;
        }
        const r = sum % 10;
        return r === 0 ? 0 : 10 - r;
    }
    function mod11Sum(num) {
        let sum = 0, w = 2;
        for (let i = num.length - 1; i >= 0; i--) {
            sum += Number(num[i]) * w;
            w = w === 9 ? 2 : w + 1;
        }
        return sum;
    }
    /** DV geral do boleto bancário: resultado 0, 10 ou 11 vira 1. */
    function mod11Bank(num) {
        const dv = 11 - (mod11Sum(num) % 11);
        return dv === 0 || dv === 10 || dv === 11 ? 1 : dv;
    }
    /** DV de convênio e de chave de acesso: resto 0 ou 1 vira 0. */
    function mod11Zero(num) {
        const r = mod11Sum(num) % 11;
        return r < 2 ? 0 : 11 - r;
    }

    // ---------------- Boleto bancário ----------------
    const Bank = {
        lineToBarcode(l) {
            return l.slice(0, 4) + l[32] + l.slice(33, 47) + l.slice(4, 9) + l.slice(10, 20) + l.slice(21, 31);
        },
        barcodeToLine(b) {
            const f1 = b.slice(0, 4) + b.slice(19, 24);
            const f2 = b.slice(24, 34);
            const f3 = b.slice(34, 44);
            return f1 + mod10(f1) + f2 + mod10(f2) + f3 + mod10(f3) + b[4] + b.slice(5, 19);
        },
        validBarcode(b) {
            return b.length === 44 && Number(b[4]) === mod11Bank(b.slice(0, 4) + b.slice(5));
        },
        lineProblems(l) {
            const p = [];
            if (mod10(l.slice(0, 9)) !== Number(l[9])) p.push('campo 1');
            if (mod10(l.slice(10, 20)) !== Number(l[20])) p.push('campo 2');
            if (mod10(l.slice(21, 31)) !== Number(l[31])) p.push('campo 3');
            if (!this.validBarcode(this.lineToBarcode(l))) p.push('dígito geral');
            return p;
        },
    };

    // ---------------- Convênio / arrecadação ----------------
    const Conv = {
        dvFn: (b) => (b[2] === '6' || b[2] === '7') ? mod10 : mod11Zero,
        lineToBarcode(l) { return l.slice(0, 11) + l.slice(12, 23) + l.slice(24, 35) + l.slice(36, 47); },
        barcodeToLine(b) {
            const fn = this.dvFn(b);
            let out = '';
            for (let i = 0; i < 4; i++) { const blk = b.slice(i * 11, i * 11 + 11); out += blk + fn(blk); }
            return out;
        },
        validBarcode(b) {
            if (b.length !== 44 || b[0] !== '8' || !/[6-9]/.test(b[2])) return false;
            return Number(b[3]) === this.dvFn(b)(b.slice(0, 3) + b.slice(4));
        },
        lineProblems(l) {
            const b = this.lineToBarcode(l);
            const fn = this.dvFn(b);
            const p = [];
            for (let i = 0; i < 4; i++) {
                const blk = l.slice(i * 12, i * 12 + 11);
                if (fn(blk) !== Number(l[i * 12 + 11])) p.push(`bloco ${i + 1}`);
            }
            if (!this.validBarcode(b)) p.push('dígito geral');
            return p;
        },
        SEGMENTOS: {
            '1': 'Prefeitura', '2': 'Saneamento', '3': 'Energia elétrica e gás', '4': 'Telecomunicações',
            '5': 'Órgão governamental', '6': 'Carnê / empresa (identificada por CNPJ)', '7': 'Multa de trânsito', '9': 'Uso exclusivo do banco',
        },
    };

    // ---------------- Chave de acesso (NF-e e outros DF-e) ----------------
    const UFS = {
        11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN',
        25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC',
        43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF',
    };
    const MODELOS = { '55': 'NF-e', '65': 'NFC-e', '57': 'CT-e', '67': 'CT-e OS', '58': 'MDF-e', '59': 'CF-e SAT', '62': 'NFCom', '66': 'NF3e' };
    const Key = {
        valid(k) {
            return k.length === 44 && Number(k[43]) === mod11Zero(k.slice(0, 43));
        },
        looksLikeKey(k) {
            return k.length === 44 && !!UFS[Number(k.slice(0, 2))] && !!MODELOS[k.slice(20, 22)];
        },
    };

    // ---------------- CNPJ e CPF ----------------
    function cnpjValid(c) {
        c = String(c).toUpperCase().replace(/[^0-9A-Z]/g, '');
        if (!/^[0-9A-Z]{12}\d{2}$/.test(c) || /^(.)\1{13}$/.test(c)) return false;
        const dv = (base) => {
            const w = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
            let s = 0;
            for (let i = 0; i < base.length; i++) s += (base.charCodeAt(i) - 48) * w[i];
            const r = s % 11;
            return r < 2 ? 0 : 11 - r;
        };
        const d1 = dv(c.slice(0, 12));
        return Number(c[12]) === d1 && Number(c[13]) === dv(c.slice(0, 12) + d1);
    }
    function cpfValid(c) {
        if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
        const dv = (n) => {
            let s = 0;
            for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i);
            const r = (s * 10) % 11;
            return r === 10 ? 0 : r;
        };
        return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
    }

    // ---------------- Pix (BR Code) ----------------
    function crc16(str) {
        let crc = 0xFFFF;
        for (let i = 0; i < str.length; i++) {
            crc ^= str.charCodeAt(i) << 8;
            for (let j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
        }
        return crc.toString(16).toUpperCase().padStart(4, '0');
    }
    function parseTlv(s) {
        const out = {};
        let i = 0;
        while (i + 4 <= s.length) {
            const id = s.slice(i, i + 2);
            const len = Number(s.slice(i + 2, i + 4));
            if (!isFinite(len)) break;
            out[id] = s.slice(i + 4, i + 4 + len);
            i += 4 + len;
        }
        return out;
    }
    function parsePix(s) {
        const t = parseTlv(s);
        const acc = t['26'] ? parseTlv(t['26']) : {};
        const add = t['62'] ? parseTlv(t['62']) : {};
        const crcOk = s.length > 8 && s.slice(-8, -4) === '6304' && crc16(s.slice(0, -4)) === s.slice(-4).toUpperCase();
        return {
            nome: t['59'] || '', cidade: t['60'] || '', valor: t['54'] ? Number(t['54']) : null,
            chave: acc['01'] || '', url: acc['25'] || '', txid: add['05'] || '', crcOk,
        };
    }

    // ---------------- Datas ----------------
    const DAY = 86400000;
    const BASE_OLD = Date.UTC(1997, 9, 7);
    const BASE_NEW = Date.UTC(2025, 1, 22); // fator 1000 = 22/02/2025 (FEBRABAN)
    /** O fator recomeçou em 1000 em 22/02/2025: escolhe a interpretação mais próxima de hoje. */
    function dueFromFactor(f, now = Date.now()) {
        if (!f) return null;
        const a = BASE_OLD + f * DAY;
        const b = f >= 1000 ? BASE_NEW + (f - 1000) * DAY : null;
        if (b === null) return new Date(a);
        return new Date(Math.abs(b - now) <= Math.abs(a - now) ? b : a);
    }

    // ---------------- Decodificação ----------------
    const BANCOS = {
        '001': 'Banco do Brasil', '033': 'Santander', '041': 'Banrisul', '070': 'BRB', '077': 'Inter', '085': 'Ailos',
        '099': 'Uniprime', '104': 'Caixa Econômica Federal', '133': 'Cresol', '136': 'Unicred', '197': 'Stone',
        '208': 'BTG Pactual', '212': 'Banco Original', '218': 'BS2', '237': 'Bradesco', '260': 'Nubank', '290': 'PagBank',
        '301': 'PJBank', '318': 'BMG', '323': 'Mercado Pago', '336': 'C6 Bank', '341': 'Itaú', '364': 'Efí',
        '380': 'PicPay', '389': 'Mercantil do Brasil', '422': 'Safra', '623': 'Banco PAN', '633': 'Rendimento',
        '655': 'Votorantim', '707': 'Daycoval', '748': 'Sicredi', '756': 'Sicoob',
    };

    /**
     * Identifica um código. Recebe dígitos (ou o texto de um Pix) e devolve um objeto descritivo.
     */
    function analyze(input) {
        const s = String(input || '').trim();
        if (/^000201/.test(s) && s.length > 30) {
            const p = parsePix(s);
            return { kind: 'pix', raw: s, valid: p.crcOk, label: 'Pix copia e cola', pix: p, value: p.valor };
        }
        const c = digits(s);
        const L = c.length;

        if (L === 47) {
            const problems = Bank.lineProblems(c);
            const bc = Bank.lineToBarcode(c);
            return bank({ raw: c, line: c, barcode: bc, valid: !problems.length, problems, format: 'Linha digitável' });
        }
        if (L === 48 && c[0] === '8') {
            const problems = Conv.lineProblems(c);
            return conv({ raw: c, line: c, barcode: Conv.lineToBarcode(c), valid: !problems.length, problems, format: 'Linha digitável' });
        }
        if (L === 44) {
            if (c[0] === '8' && /[6-9]/.test(c[2])) {
                return conv({ raw: c, line: Conv.barcodeToLine(c), barcode: c, valid: Conv.validBarcode(c), problems: Conv.validBarcode(c) ? [] : ['dígito geral'], format: 'Código de barras' });
            }
            if (Key.looksLikeKey(c) && (Key.valid(c) || !Bank.validBarcode(c))) return key(c);
            return bank({ raw: c, line: Bank.barcodeToLine(c), barcode: c, valid: Bank.validBarcode(c), problems: Bank.validBarcode(c) ? [] : ['dígito geral'], format: 'Código de barras' });
        }
        if (L === 14 || /^[0-9A-Z]{12}\d{2}$/i.test(s.replace(/[.\-/\s]/g, ''))) {
            const v = s.replace(/[.\-/\s]/g, '').toUpperCase();
            const cnpj = /[A-Z]/.test(v) ? v : c;
            return { kind: 'cnpj', raw: cnpj, valid: cnpjValid(cnpj), label: 'CNPJ' };
        }
        if (L === 11) return { kind: 'cpf', raw: c, valid: cpfValid(c), label: 'CPF' };
        return { kind: 'other', raw: c, valid: null, label: 'Número' };
    }

    function bank(o) {
        const b = o.barcode;
        const fator = Number(b.slice(5, 9));
        const valor = Number(b.slice(9, 19)) / 100;
        const code = b.slice(0, 3);
        return Object.assign(o, {
            kind: 'boleto', label: 'Boleto bancário',
            banco: code, bancoNome: BANCOS[code] || '',
            moeda: b[3] === '9' ? 'Real' : `Código ${b[3]}`,
            fator, vencimento: dueFromFactor(fator), value: valor || null,
        });
    }

    function conv(o) {
        const b = o.barcode;
        const id = b[2];
        const emReais = id === '6' || id === '8';
        const valor = Number(b.slice(4, 15)) / 100;
        const seg = b[1];
        return Object.assign(o, {
            kind: 'convenio', label: 'Convênio / arrecadação',
            segmento: Conv.SEGMENTOS[seg] || `Segmento ${seg}`,
            tipoValor: emReais ? 'Valor em reais' : 'Valor de referência (quantidade de moeda)',
            value: emReais && valor ? valor : null,
            empresa: seg === '6' ? b.slice(15, 23) : b.slice(15, 19),
        });
    }

    function key(c) {
        const uf = UFS[Number(c.slice(0, 2))] || c.slice(0, 2);
        const emit = c.slice(6, 20);
        const isCpf = emit.startsWith('000') && cpfValid(emit.slice(3)) && !cnpjValid(emit);
        return {
            kind: 'chave', raw: c, valid: Key.valid(c), problems: Key.valid(c) ? [] : ['dígito verificador'],
            label: `Chave de ${MODELOS[c.slice(20, 22)] || 'documento fiscal'}`,
            modelo: c.slice(20, 22), modeloNome: MODELOS[c.slice(20, 22)] || '',
            uf, ano: 2000 + Number(c.slice(2, 4)), mes: Number(c.slice(4, 6)),
            emitente: isCpf ? emit.slice(3) : emit, emitenteTipo: isCpf ? 'CPF' : 'CNPJ',
            serie: Number(c.slice(22, 25)), numero: Number(c.slice(25, 34)), tpEmis: c[34], cNF: c.slice(35, 43),
        };
    }

    // ---------------- Busca em texto livre ----------------
    /**
     * Procura códigos em um texto qualquer (PDF, OCR, texto colado).
     * loose=true também devolve números soltos (≥ 6 dígitos) quando nada estruturado é encontrado.
     */
    function findInText(text, { loose = false } = {}) {
        const found = [];
        const add = (v) => { if (v && !found.includes(v)) found.push(v); };
        const src = String(text || '');

        // Pix: começa em 000201 e termina no CRC (6304XXXX)
        (src.match(/000201[\s\S]*?6304[0-9A-Fa-f]{4}/g) || []).forEach(m => add(m.replace(/[\r\n]/g, '')));

        const t = src.replace(/[Oo](?=\d)|(?<=\d)[Oo]/g, '0'); // OCR: letra O entre números
        // Linha digitável bancária com separadores
        (t.match(/\d{5}[.\s]?\d{5}\s*\d{5}[.\s]?\d{6}\s*\d{5}[.\s]?\d{6}\s*\d\s*\d{14}/g) || []).forEach(m => add(digits(m)));
        // Linha de convênio: 4 blocos de 11 + DV
        (t.match(/8\d{10}[-\s]?\d\s*\d{11}[-\s]?\d\s*\d{11}[-\s]?\d\s*\d{11}[-\s]?\d/g) || []).forEach(m => add(digits(m)));
        // Chave de acesso em grupos de 4 ou contínua
        (t.match(/(?:\d{4}[\s.]?){10}\d{4}/g) || []).forEach(m => { const d = digits(m); if (d.length === 44) add(d); });
        // Sequências contínuas
        (t.match(/\d{44,48}/g) || []).forEach(m => { if ([44, 47, 48].includes(m.length)) add(m); });
        // CNPJ (com ou sem máscara, inclusive alfanumérico) e CPF formatado
        (t.toUpperCase().match(/\b[0-9A-Z]{2}\.[0-9A-Z]{3}\.[0-9A-Z]{3}\/[0-9A-Z]{4}-\d{2}\b/g) || []).forEach(m => add(m.replace(/[.\-/]/g, '')));
        (t.match(/(?<!\d)\d{14}(?!\d)/g) || []).forEach(m => { if (cnpjValid(m)) add(m); });
        (t.match(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g) || []).forEach(m => add(digits(m)));

        if (!found.length) {
            const all = digits(t);
            if ([44, 47, 48].includes(all.length)) add(all);
            else if (loose) (t.match(/\d{6,}/g) || []).forEach(add);
        }
        // Remove códigos que são pedaços de outros (ex.: CNPJ dentro da chave)
        return found.filter(v => !found.some(o => o !== v && o.length > v.length && digits(o).includes(v) && analyze(o).kind !== 'other'));
    }

    // ---------------- Formatação ----------------
    const Fmt = {
        line(l) {
            if (l.length === 47) return `${l.slice(0, 5)}.${l.slice(5, 10)} ${l.slice(10, 15)}.${l.slice(15, 21)} ${l.slice(21, 26)}.${l.slice(26, 32)} ${l[32]} ${l.slice(33)}`;
            if (l.length === 48) return [0, 12, 24, 36].map(i => `${l.slice(i, i + 11)}-${l[i + 11]}`).join(' ');
            return l;
        },
        key: (k) => k.replace(/(\d{4})(?=\d)/g, '$1 '),
        cnpj: (c) => c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : c,
        cpf: (c) => c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : c,
    };

    root.Codes = { analyze, findInText, Fmt, mod10, mod11Bank, mod11Zero, Bank, Conv, Key, cnpjValid, cpfValid, parsePix, crc16, dueFromFactor, digits, BANCOS };
    if (typeof module !== 'undefined') module.exports = root.Codes;
})(typeof window !== 'undefined' ? window : globalThis);

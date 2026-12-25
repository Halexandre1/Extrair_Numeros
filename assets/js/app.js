/* =====================================================================
   Extrator e Editor PRO · HAlexandre · interface
   ---------------------------------------------------------------------
   Fontes de leitura, da mais exata para a menos exata:
     1. Texto colado ou digitado
     2. Texto embutido em PDFs (PDF.js, incluído no projeto)
     3. Código de barras / QR Code em imagens (ZXing, incluído no projeto)
     4. OCR em imagens e PDFs escaneados (Tesseract, incluído no projeto)
   Toda a leitura acontece no navegador.
   ===================================================================== */
(() => {
    'use strict';

    const APP_VERSION = '2.2.0';
    const HISTORY_KEY = 'ocrHistory';
    // Tudo vem do próprio app: nenhum código é baixado de outros sites.
    const ZXING_URL = 'vendor/zxing/zxing.min.js';
    const TESS_BASE = new URL('vendor/tesseract/', location.href).href;
    const LINKS = {
        cnpj: (c) => `https://halexandre1.github.io/ConsultaCNPJ/?cnpj=${encodeURIComponent(c)}`,
        simples: 'https://consopt.www8.receita.fazenda.gov.br/consultaoptantes',
        nfe: 'https://www.nfe.fazenda.gov.br/portal/consultaRecaptcha.aspx?tipoConsulta=resumo&tipoConteudo=7PhJ%2BgAVw2g%3D',
    };

    const { analyze, findInText, Fmt, digits } = window.Codes;
    const $ = (id) => document.getElementById(id);
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const icon = (n) => `<svg class="ic"><use href="#i-${n}"/></svg>`;
    // Ícones usados dinamicamente (lidos por tools/build-icons.py):
    // #i-copy #i-pen-to-square #i-xmark #i-magnifying-glass-plus #i-trash-can #i-rotate #i-circle-check #i-triangle-exclamation #i-circle-info #i-spinner #i-image
    // #i-file-pdf #i-arrow-up-right-from-square #i-building #i-barcode #i-file-invoice #i-qrcode #i-id-card #i-hashtag
    const money = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const dateBR = (d) => d.toLocaleDateString('pt-BR', { timeZone: 'UTC' });

    // ------------------------------------------------------------------
    // Estado
    // ------------------------------------------------------------------
    const S = { items: [], seq: 0, editing: null, showImg: new Set() };

    // ------------------------------------------------------------------
    // Avisos e área de transferência
    // ------------------------------------------------------------------
    function toast(text, type = 'ok') {
        const el = document.createElement('div');
        el.className = 'toast' + (type === 'warn' ? ' warn' : '');
        el.innerHTML = `${icon(type === 'warn' ? 'triangle-exclamation' : 'circle-check')}<span></span>`;
        el.querySelector('span').textContent = text;
        $('toasts').appendChild(el);
        setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, 2600);
    }
    async function copyText(text, label = 'Copiado') {
        try { await navigator.clipboard.writeText(text); }
        catch (e) {
            const ta = document.createElement('textarea');
            ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
            document.body.appendChild(ta); ta.select();
            const ok = document.execCommand('copy'); ta.remove();
            if (!ok) { toast('Não foi possível copiar', 'warn'); return false; }
        }
        toast(label);
        return true;
    }
    function status(text, type = '') {
        const el = $('status');
        el.hidden = !text;
        el.textContent = text || '';
        el.className = 'status' + (type ? ' ' + type : '');
    }

    // ------------------------------------------------------------------
    // Bibliotecas sob demanda
    // ------------------------------------------------------------------
    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = src; s.async = true;
            s.onload = resolve;
            s.onerror = () => { s.remove(); reject(new Error('Falha ao carregar ' + src)); };
            document.head.appendChild(s);
        });
    }
    let zxingReady = null;
    function ensureZXing() {
        if (!zxingReady) {
            zxingReady = (async () => {
                if (!window.ZXing) await loadScript(ZXING_URL);
                if (!window.ZXing) throw new Error('Leitor de código de barras indisponível (sem internet?)');
                return window.ZXing;
            })();
            zxingReady.catch(() => { zxingReady = null; });
        }
        return zxingReady;
    }
    /** Processadores mais novos (SIMD) usam a versão rápida do leitor. */
    function temSimd() {
        try {
            return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
        } catch (e) { return false; }
    }
    let tessReady = null;
    let ocrProgress = null;
    function ensureOcr() {
        if (!tessReady) {
            tessReady = (async () => {
                if (location.protocol === 'file:') throw new Error('Para ler fotos, abra o app pelo endereço na internet.');
                if (!window.Tesseract) await loadScript('vendor/tesseract/tesseract.min.js');
                const worker = await window.Tesseract.createWorker({
                    workerPath: TESS_BASE + 'worker.min.js',
                    corePath: TESS_BASE + (temSimd() ? 'tesseract-core-simd.wasm.js' : 'tesseract-core.wasm.js'),
                    langPath: TESS_BASE + 'por',
                    workerBlobURL: false,
                    logger: (m) => { if (ocrProgress) ocrProgress(m); },
                });
                await worker.loadLanguage('por');
                await worker.initialize('por');
                await worker.setParameters({ tessedit_char_whitelist: '0123456789.-/ ' });
                return worker;
            })();
            tessReady.catch(() => { tessReady = null; });
        }
        return tessReady;
    }

    // PDF.js (incluído no projeto)
    const PDFJS_BASE = new URL('vendor/pdfjs/', location.href).href;
    let pdfWorkerReady = null;
    function ensurePdfWorker() {
        if (pdfWorkerReady) return pdfWorkerReady;
        if (location.protocol === 'file:') pdfWorkerReady = loadScript('vendor/pdfjs/pdf.worker.min.js');
        else { pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_BASE + 'pdf.worker.min.js'; pdfWorkerReady = Promise.resolve(); }
        return pdfWorkerReady;
    }

    // ------------------------------------------------------------------
    // Leitura de imagens
    // ------------------------------------------------------------------
    function loadImage(src) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Imagem inválida'));
            img.src = src;
        });
    }

    /** Desenha a imagem girada em um canvas, com tons de cinza e contraste para ajudar a leitura. */
    function prepareCanvas(img, angle = 0, enhance = true) {
        const rad = angle * Math.PI / 180;
        const sin = Math.abs(Math.sin(rad)), cos = Math.abs(Math.cos(rad));
        const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        // Imagens pequenas são ampliadas (o OCR erra menos com dígitos maiores)
        const scale = Math.min(3, Math.max(1, 1600 / Math.max(w, h)));
        const c = document.createElement('canvas');
        c.width = Math.round((w * cos + h * sin) * scale);
        c.height = Math.round((w * sin + h * cos) * scale);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        if (enhance) ctx.filter = 'grayscale(1) contrast(1.5)';
        ctx.translate(c.width / 2, c.height / 2);
        ctx.rotate(rad);
        ctx.drawImage(img, -w * scale / 2, -h * scale / 2, w * scale, h * scale);
        return c;
    }

    async function readBarcode(canvas) {
        try {
            const ZX = await ensureZXing();
            const hints = new Map();
            if (ZX.DecodeHintType) hints.set(ZX.DecodeHintType.TRY_HARDER, true);
            const reader = new ZX.BrowserMultiFormatReader(hints);
            const res = await reader.decodeFromImageUrl(canvas.toDataURL('image/png'));
            const text = res && (res.getText ? res.getText() : res.text);
            return text || '';
        } catch (e) {
            return '';
        }
    }

    async function readOcr(canvas, onProgress) {
        const worker = await ensureOcr();
        ocrProgress = onProgress;
        try {
            const { data } = await worker.recognize(canvas);
            return data.text || '';
        } finally {
            ocrProgress = null;
        }
    }

    /** Lê um canvas: primeiro procura código de barras/QR; se não achar, usa OCR. */
    async function readCanvas(canvas, q) {
        q.set('Procurando código de barras…', 'busy');
        const bar = await readBarcode(canvas);
        if (bar) {
            const codes = /^000201/.test(bar) ? [bar] : findInText(bar, { loose: true });
            if (codes.length) return { codes, how: 'código de barras' };
        }
        q.set('Lendo os números (OCR)…', 'busy');
        const text = await readOcr(canvas, (m) => {
            if (m.status === 'recognizing text') q.set(`Lendo os números… ${Math.round(m.progress * 100)}%`, 'busy');
            else if (/load|download|initializ/i.test(m.status)) q.set('Preparando o leitor (1ª vez pode demorar)…', 'busy');
        });
        return { codes: findInText(text, { loose: true }), how: 'OCR' };
    }

    // ------------------------------------------------------------------
    // Fila de arquivos
    // ------------------------------------------------------------------
    let chain = Promise.resolve();

    function queueItem(file) {
        const el = document.createElement('div');
        el.className = 'qitem';
        el.innerHTML = `<div class="qthumb">${icon(file.type === 'application/pdf' ? 'file-pdf' : 'image')}</div>
            <div class="qinfo"><span class="qname"></span><span class="qstate">${icon('spinner')} Na fila</span></div>`;
        el.querySelector('.qname').textContent = file.name || 'Imagem colada';
        el.title = file.name || 'Imagem colada';
        $('queue').hidden = false;
        $('queue').prepend(el);
        return {
            el,
            set(text, kind = '') {
                const st = el.querySelector('.qstate');
                st.className = 'qstate' + (kind && kind !== 'busy' ? ' ' + kind : '');
                const ic = kind === 'busy' ? `<span class="spin">${icon('spinner')}</span>` : icon(kind === 'ok' ? 'circle-check' : kind === 'warn' || kind === 'bad' ? 'triangle-exclamation' : 'circle-info');
                st.innerHTML = `${ic} <span></span>`;
                st.querySelector('span').textContent = text;
            },
            thumb(url) {
                const t = el.querySelector('.qthumb');
                t.style.backgroundImage = `url("${url}")`; t.innerHTML = '';
                t.title = 'Ver imagem grande';
                t.onclick = () => showPreview(this.previewUrl || this.url || url, file.name || 'Imagem colada');
            },
        };
    }

    function handleFiles(fileList) {
        const files = Array.from(fileList || []).filter(f => /^image\//.test(f.type) || f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
        if (!files.length) { status('Formato não suportado. Use imagens (PNG, JPG, WEBP) ou PDF.', 'bad'); return; }
        status('');
        for (const f of files) {
            const q = queueItem(f);
            chain = chain.then(() => (f.type === 'application/pdf' || /\.pdf$/i.test(f.name) ? processPdf(f, q) : processImage(f, q)))
                .catch((e) => { console.error(e); q.set(e.message || 'Erro ao ler', 'bad'); });
        }
    }

    async function processImage(file, q, angle = 0) {
        const url = q.url || (q.url = URL.createObjectURL(file));
        q.thumb(url);
        const img = await loadImage(url);
        let result = await readCanvas(prepareCanvas(img, angle), q);
        // Se nada foi encontrado e a imagem está "em pé", tenta deitada (prints de boleto no celular)
        if (!result.codes.length && angle === 0 && img.naturalHeight > img.naturalWidth * 1.3) {
            q.set('Tentando com a imagem girada…', 'busy');
            result = await readCanvas(prepareCanvas(img, 90), q);
        }
        showPreview(url, file.name || 'Imagem colada');
        finish(q, result, file.name || 'Imagem colada', () => openRotate(file, q, img), () => url);
    }

    async function processPdf(file, q) {
        await ensurePdfWorker();
        q.set('Lendo o PDF…', 'busy');
        const data = new Uint8Array(await file.arrayBuffer());
        let doc;
        try {
            doc = await pdfjsLib.getDocument({ data, cMapUrl: PDFJS_BASE + 'cmaps/', cMapPacked: true, standardFontDataUrl: PDFJS_BASE + 'standard_fonts/', wasmUrl: PDFJS_BASE + 'wasm/', isEvalSupported: false }).promise;
        } catch (e) {
            throw new Error(e && e.name === 'PasswordException' ? 'PDF protegido por senha' : 'PDF inválido');
        }
        const codes = [];
        const pageImg = new Map();
        let how = 'texto do PDF';
        const pages = Math.min(doc.numPages, 30);
        for (let i = 1; i <= pages; i++) {
            const page = await doc.getPage(i);
            if (i === 1) {
                const vp = page.getViewport({ scale: 0.4 });
                const c = document.createElement('canvas');
                c.width = vp.width; c.height = vp.height;
                await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: vp }).promise;
                q.thumb(c.toDataURL('image/jpeg', 0.7));
            }
            q.set(`Lendo página ${i} de ${pages}…`, 'busy');
            const tc = await page.getTextContent();
            const text = tc.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('');
            let found = findInText(text);
            // Página sem texto (escaneada) ou sem códigos: procura código de barras e usa OCR
            if (!found.length && i <= 10) {
                const vp = page.getViewport({ scale: 2 });
                const c = document.createElement('canvas');
                c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
                await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: vp }).promise;
                if (text.replace(/\s/g, '').length < 30) {
                    const r = await readCanvas(c, q);
                    found = r.codes; how = 'imagem do PDF (' + r.how + ')';
                } else {
                    const bar = await readBarcode(c);
                    if (bar) { found = /^000201/.test(bar) ? [bar] : findInText(bar); how = 'código de barras do PDF'; }
                }
            }
            if (found.length) {
                const vp = page.getViewport({ scale: 1.5 });
                const c = document.createElement('canvas');
                c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
                await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: vp }).promise;
                const url = c.toDataURL('image/jpeg', 0.85);
                found.forEach(f => { if (!pageImg.has(f)) pageImg.set(f, { url, page: i }); });
                if (!q.previewUrl) { q.previewUrl = url; showPreview(url, `${file.name} · página ${i}`); }
            }
            found.forEach(f => { if (!codes.includes(f)) codes.push(f); });
            page.cleanup();
        }
        try { doc.loadingTask.destroy(); } catch (e) { /* ignora */ }
        finish(q, { codes, how }, file.name, null, (code) => pageImg.get(code)?.url);
    }

    function finish(q, result, srcName, onRotate, imgFor) {
        const added = addCodes(result.codes, srcName, { imgFor });
        const structured = result.codes.map(analyze).filter(a => a.kind !== 'other').length;
        if (!result.codes.length) {
            q.set('Nada encontrado', 'warn');
            status(`Nenhum código encontrado em "${srcName}". ${onRotate ? 'Tente girar a imagem (botão no canto da miniatura) ou recortar só a linha digitável.' : ''}`, 'bad');
        } else {
            q.set(`${result.codes.length} código${result.codes.length > 1 ? 's' : ''} · ${result.how}`, structured ? 'ok' : 'warn');
            status(added ? '' : 'Os códigos desta leitura já estavam na lista.');
        }
        if (onRotate && !q.el.querySelector('.qrot')) {
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'qrot'; b.title = 'Girar e ler de novo'; b.setAttribute('aria-label', 'Girar e ler de novo');
            b.innerHTML = icon('rotate');
            b.onclick = onRotate;
            q.el.appendChild(b);
        }
    }

    // ------------------------------------------------------------------
    // Imagem em destaque (para comparar com os números lidos)
    // ------------------------------------------------------------------
    function showPreview(url, caption) {
        if (!url) return;
        $('previewImg').src = url;
        $('previewCaption').textContent = caption || '';
        $('preview').hidden = false;
        $('preview').classList.remove('zoom');
    }

    // ------------------------------------------------------------------
    // Girar e ler de novo
    // ------------------------------------------------------------------
    let rotating = null;
    function openRotate(file, q, img) {
        rotating = { file, q, img, angle: 0 };
        $('rotateImg').src = q.url;
        setAngle(0);
        const dlg = $('rotateDialog');
        dlg.returnValue = '';
        dlg.showModal();
    }
    function setAngle(a) {
        if (!rotating) return;
        rotating.angle = Math.max(-180, Math.min(180, Math.round(a * 2) / 2));
        $('rotateRange').value = rotating.angle;
        $('rotateValue').textContent = `${rotating.angle}°`;
        $('rotateImg').style.transform = `rotate(${rotating.angle}deg)`;
    }

    // ------------------------------------------------------------------
    // Lista de códigos
    // ------------------------------------------------------------------
    function addCodes(list, src, { manual = false, imgFor = null } = {}) {
        let added = 0;
        for (const raw of list) {
            const a = analyze(raw);
            if (!a.raw) continue;
            // Linha digitável e código de barras do mesmo boleto contam como um só
            if (S.items.some(it => primary(it) === primary(a))) continue;
            S.items.push(Object.assign(a, { id: ++S.seq, src, selected: true, manual, img: imgFor ? imgFor(raw) : null }));
            added++;
        }
        if (added) { render(); saveHistory(); }
        return added;
    }

    /** Código principal de cada item (o que é copiado): sempre sem pontuação. */
    function primary(it) {
        if (it.kind === 'boleto' || it.kind === 'convenio') return it.line;
        return it.raw;
    }

    function dueInfo(d) {
        if (!d) return { text: 'Sem vencimento no código', cls: '' };
        const today = new Date();
        const t = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
        const diff = Math.round((d.getTime() - t) / 86400000);
        if (diff === 0) return { text: 'vence hoje', cls: 'warn' };
        if (diff < 0) return { text: `vencido há ${-diff} dia${diff === -1 ? '' : 's'}`, cls: 'bad' };
        return { text: `vence em ${diff} dia${diff === 1 ? '' : 's'}`, cls: diff <= 3 ? 'warn' : 'ok' };
    }

    const fact = (dt, dd, opts = {}) => `<div class="fact${opts.big ? ' big' : ''}"><dt>${dt}</dt><dd>${dd}</dd></div>`;
    const codeRow = (label, shown, value, copyLabel) => `
        <p class="code-label">${label}</p>
        <div class="code-row">
            <div class="code" data-copy="${esc(value)}" data-label="${esc(copyLabel)}" title="Clique para copiar (sem pontuação)">${esc(shown)}</div>
            <button type="button" class="code-copy" data-copy="${esc(value)}" data-label="${esc(copyLabel)}">${icon('copy')} Copiar</button>
        </div>`;
    const validBadge = (it) => it.valid === true ? `<span class="badge ok">${icon('circle-check')} ${it.kind === 'pix' ? 'Código íntegro' : 'Dígitos conferem'}</span>`
        : it.valid === false ? `<span class="badge bad">${icon('triangle-exclamation')} ${it.kind === 'pix' ? 'Código alterado ou incompleto' : 'Dígito não confere'}${it.kind !== 'pix' && it.problems && it.problems.length ? ` (${esc(it.problems.join(', '))})` : ''}</span>` : '';

    function cardBody(it) {
        switch (it.kind) {
            case 'boleto': {
                const due = dueInfo(it.vencimento);
                return codeRow('Linha digitável', Fmt.line(it.line), it.line, 'Linha digitável')
                    + codeRow('Código de barras', it.barcode, it.barcode, 'Código de barras')
                    + `<dl class="facts">
                        ${fact('Valor', it.value ? money(it.value) : 'Não informado no código', { big: true })}
                        ${fact('Vencimento', it.vencimento ? `${dateBR(it.vencimento)}<small class="due-${due.cls}">${esc(due.text)}</small>` : esc(due.text), { big: true })}
                        ${fact('Banco', esc(it.bancoNome ? `${it.banco} · ${it.bancoNome}` : `Código ${it.banco}`))}
                        ${fact('Lido como', esc(it.format))}
                    </dl>
                    <p class="card-note">O vencimento é calculado pelo fator do código (regra FEBRABAN, reiniciada em 22/02/2025). Confira sempre com a data impressa no boleto.</p>`;
            }
            case 'convenio':
                return codeRow('Linha digitável', Fmt.line(it.line), it.line, 'Linha digitável')
                    + codeRow('Código de barras', it.barcode, it.barcode, 'Código de barras')
                    + `<dl class="facts">
                        ${fact('Valor', it.value ? money(it.value) : esc(it.tipoValor), { big: true })}
                        ${fact('Segmento', esc(it.segmento))}
                        ${fact(it.segmento.startsWith('Carnê') ? 'Raiz do CNPJ da empresa' : 'Código da empresa/órgão', esc(it.empresa))}
                        ${fact('Lido como', esc(it.format))}
                    </dl>
                    <p class="card-note">Contas de consumo e tributos não trazem o vencimento de forma padronizada no código. Confira no documento.</p>`;
            case 'chave': {
                const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
                const emit = it.emitenteTipo === 'CPF' ? Fmt.cpf(it.emitente) : Fmt.cnpj(it.emitente);
                return codeRow('Chave de acesso', Fmt.key(it.raw), it.raw, 'Chave de acesso')
                    + `<dl class="facts">
                        ${fact('Documento', esc(it.modeloNome || 'Modelo ' + it.modelo))}
                        ${fact('Estado', esc(it.uf))}
                        ${fact('Emissão', esc(`${meses[it.mes - 1] || it.mes} de ${it.ano}`))}
                        ${fact('Emitente (' + it.emitenteTipo + ')', esc(emit))}
                        ${fact('Série', esc(it.serie))}
                        ${fact('Número', esc(it.numero.toLocaleString('pt-BR')))}
                    </dl>
                    <div class="card-links">
                        <a href="${LINKS.nfe}" target="_blank" rel="noopener" data-prefill="${esc(it.raw)}">${icon('arrow-up-right-from-square')} Consultar no Portal da NF-e</a>
                        ${it.emitenteTipo === 'CNPJ' ? `<a href="${LINKS.cnpj(it.emitente)}" target="_blank" rel="noopener">${icon('building')} Ver emitente no Consulta CNPJ</a>` : ''}
                    </div>`;
            }
            case 'pix': {
                const p = it.pix;
                return codeRow('Pix copia e cola', it.raw, it.raw, 'Pix copia e cola')
                    + `<dl class="facts">
                        ${fact('Valor', p.valor ? money(p.valor) : 'Definido na hora do pagamento', { big: true })}
                        ${fact('Recebedor', esc(p.nome || '—'))}
                        ${fact('Cidade', esc(p.cidade || '—'))}
                        ${p.chave ? fact('Chave Pix', esc(p.chave)) : p.url ? fact('Pix dinâmico', esc(p.url)) : ''}
                    </dl>
                    <p class="card-note">Confira o nome do recebedor no app do banco antes de confirmar o pagamento.</p>`;
            }
            case 'cnpj':
                return codeRow('CNPJ', Fmt.cnpj(it.raw), it.raw, 'CNPJ')
                    + `<div class="card-links">
                        <a href="${LINKS.cnpj(it.raw)}" target="_blank" rel="noopener">${icon('building')} Consultar no Consulta CNPJ</a>
                        <a href="${LINKS.simples}" target="_blank" rel="noopener" data-prefill="${esc(it.raw)}">${icon('arrow-up-right-from-square')} Simples Nacional</a>
                    </div>`;
            case 'cpf':
                return codeRow('CPF', Fmt.cpf(it.raw), it.raw, 'CPF');
            default:
                return codeRow(`Número (${it.raw.length} dígitos)`, it.raw, it.raw, 'Número')
                    + `<p class="card-note">Não foi reconhecido como boleto, NF-e, Pix, CNPJ ou CPF. Se for um boleto, confira se a leitura pegou todos os dígitos (linha digitável tem 47 ou 48).</p>`;
        }
    }

    function editRow(it) {
        const value = it.kind === 'boleto' || it.kind === 'convenio' ? Fmt.line(it.line)
            : it.kind === 'chave' ? Fmt.key(it.raw) : it.kind === 'cnpj' ? Fmt.cnpj(it.raw) : it.kind === 'cpf' ? Fmt.cpf(it.raw) : it.raw;
        return `<div class="edit-box">
            ${it.img ? `<img class="card-img" src="${esc(it.img)}" alt="Imagem de origem">` : ''}
            <p class="code-label">Corrija os números comparando com a imagem</p>
            <input type="text" class="edit-input" data-edit="${it.id}" value="${esc(value)}" spellcheck="false" autocomplete="off" aria-label="Editar código">
            <p class="edit-live" id="live-${it.id}"></p>
            <div class="edit-actions">
                <button type="button" class="btn btn-primary btn-sm" data-save="${it.id}">${icon('circle-check')} Salvar</button>
                <button type="button" class="btn btn-secondary btn-sm" data-cancel="${it.id}">Cancelar</button>
                <span class="muted small">Enter salva · Esc cancela</span>
            </div>
        </div>`;
    }

    function liveCheck(input) {
        const a = analyze(input.value);
        const n = a.kind === 'pix' ? '' : `${digits(input.value).length} dígitos · `;
        const ok = a.valid === true ? '<b class="due-ok">dígitos conferem</b>' : a.valid === false ? `<b class="due-bad">dígito não confere${a.problems && a.problems.length ? ' (' + esc(a.problems.join(', ')) + ')' : ''}</b>` : '<b class="due-warn">não reconhecido</b>';
        $('live-' + input.dataset.edit).innerHTML = `${n}${esc(a.label)} · ${ok}${a.value ? ' · ' + money(a.value) : ''}`;
    }

    function saveEdit(id) {
        const input = document.querySelector(`[data-edit="${id}"]`);
        const idx = S.items.findIndex(i => i.id === id);
        if (!input || idx < 0) return;
        const a = analyze(input.value);
        const old = S.items[idx];
        S.editing = null;
        if (!a.raw) { S.items.splice(idx, 1); render(); return; }
        S.items[idx] = Object.assign(a, { id: old.id, src: old.src, selected: old.selected, manual: old.manual, img: old.img, edited: true });
        render();
        saveHistory();
        toast(a.valid === false ? 'Salvo, mas o dígito ainda não confere' : 'Código atualizado', a.valid === false ? 'warn' : 'ok');
    }

    const KIND_ICON = { boleto: 'barcode', convenio: 'barcode', chave: 'file-invoice', pix: 'qrcode', cnpj: 'building', cpf: 'id-card', other: 'hashtag' };

    function render() {
        const has = S.items.length > 0;
        document.body.classList.toggle('has-results', has);
        $('results').hidden = !has;
        $('cards').innerHTML = S.items.map((it, i) => `
            <article class="card${it.selected ? '' : ' off'}" data-id="${it.id}">
                <div class="card-head">
                    <input type="checkbox" class="card-check" data-id="${it.id}" ${it.selected ? 'checked' : ''} aria-label="Selecionar código ${i + 1}">
                    <span class="card-num">${i + 1}</span>
                    <span class="card-type">${icon(KIND_ICON[it.kind] || 'hashtag')} ${esc(it.label)}</span>
                    ${validBadge(it)}
                    <span class="card-src">${esc(it.src || '')}${it.edited ? ' · editado' : ''}</span>
                    <span class="card-tools">
                        ${it.img ? `<button type="button" class="icon-sm${S.showImg.has(it.id) ? ' on' : ''}" data-img="${it.id}" title="Ver a imagem de onde foi lido" aria-label="Ver imagem">${icon('image')}</button>` : ''}
                        <button type="button" class="icon-sm${S.editing === it.id ? ' on' : ''}" data-editbtn="${it.id}" title="Editar o código" aria-label="Editar">${icon('pen-to-square')}</button>
                        <button type="button" class="icon-sm danger" data-remove="${it.id}" title="Remover" aria-label="Remover">${icon('trash-can')}</button>
                    </span>
                </div>
                ${S.editing === it.id ? editRow(it) : (S.showImg.has(it.id) && it.img ? `<img class="card-img" src="${esc(it.img)}" alt="Imagem de origem">` : '') + cardBody(it)}
            </article>`).join('');
        updateBar();
        const ed = document.querySelector('.edit-input');
        if (ed) { ed.focus(); ed.setSelectionRange(ed.value.length, ed.value.length); liveCheck(ed); }
    }

    function updateBar() {
        const sel = S.items.filter(i => i.selected);
        $('resultCount').textContent = `${S.items.length} código${S.items.length !== 1 ? 's' : ''}${sel.length !== S.items.length ? ` · ${sel.length} selecionado${sel.length !== 1 ? 's' : ''}` : ''}`;
        const withValue = sel.filter(i => i.value);
        const total = withValue.reduce((s, i) => s + i.value, 0);
        $('totalValue').hidden = withValue.length < 2;
        $('totalValue').textContent = `Total: ${money(total)} (${withValue.length} com valor)`;
        $('selectAll').checked = sel.length === S.items.length;
        $('selectAll').indeterminate = sel.length > 0 && sel.length < S.items.length;
        $('copySelected').disabled = !sel.length;
        $('copySelected').querySelector('span').textContent = sel.length > 1 ? `Copiar ${sel.length} selecionados` : 'Copiar selecionado';
    }

    function exportCsv() {
        const head = ['Tipo', 'Código (sem pontuação)', 'Linha digitável', 'Código de barras', 'Dígitos conferem', 'Valor', 'Vencimento', 'Banco/Segmento', 'Emitente', 'Origem'];
        const rows = S.items.filter(i => i.selected).map(i => [
            i.label, primary(i), i.line || '', i.barcode || '', i.valid === true ? 'Sim' : i.valid === false ? 'Não' : '',
            i.value ? i.value.toFixed(2).replace('.', ',') : '',
            i.vencimento ? dateBR(i.vencimento) : '',
            i.bancoNome ? `${i.banco} ${i.bancoNome}` : (i.segmento || ''),
            i.emitente || (i.pix && i.pix.nome) || '', i.src || '',
        ]);
        // Códigos longos entram com ="..." para o Excel não converter em notação científica
        const cell = (v, idx) => (idx >= 1 && idx <= 3 && /^\d{6,}$/.test(v)) ? `="${v}"` : `"${String(v).replace(/"/g, '""')}"`;
        const csv = [head, ...rows].map(r => r.map(cell).join(';')).join('\r\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
        a.download = `extracao_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        toast('CSV baixado');
    }

    // ------------------------------------------------------------------
    // Histórico (mesma chave do app antigo)
    // ------------------------------------------------------------------
    function getHistory() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch (e) { return []; } }
    function saveHistory() {
        const content = S.items.filter(i => !i.manual).map(primary).join('\n');
        if (!content) return;
        const h = getHistory();
        if (h[0] && h[0].content === content) return;
        // Atualiza o registro da sessão atual em vez de criar vários
        if (h[0] && h[0].session === sessionId) h.shift();
        h.unshift({ date: new Date().toLocaleString('pt-BR'), content, lines: content.split('\n').length, session: sessionId });
        try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(0, 15))); } catch (e) { /* ignora */ }
        renderHistory();
    }
    const sessionId = Date.now().toString(36);
    function renderHistory() {
        const h = getHistory();
        $('historyCount').textContent = h.length ? `(${h.length})` : '';
        $('historyList').innerHTML = h.length ? h.map((x, i) => `<button type="button" class="hitem" data-h="${i}"><time>${esc(x.date)}</time><span>${esc(String(x.content).replace(/\s*\|[^\n]*/g, '').replace(/\n/g, '  ·  '))}</span></button>`).join('')
            : '<p class="muted small">Nenhuma leitura ainda.</p>';
    }

    // ------------------------------------------------------------------
    // Eventos
    // ------------------------------------------------------------------
    function bind() {
        const dz = $('dropZone');
        $('pickBtn').addEventListener('click', (e) => { e.stopPropagation(); $('fileInput').click(); });
        dz.addEventListener('click', () => $('fileInput').click());
        dz.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('fileInput').click(); } });
        $('fileInput').addEventListener('change', (e) => { handleFiles(e.target.files); e.target.value = ''; });

        let depth = 0;
        const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
        window.addEventListener('dragenter', (e) => { if (hasFiles(e)) { depth++; dz.classList.add('over'); } });
        window.addEventListener('dragleave', (e) => { if (hasFiles(e) && --depth <= 0) { depth = 0; dz.classList.remove('over'); } });
        window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
        window.addEventListener('drop', (e) => {
            if (!hasFiles(e)) return;
            e.preventDefault(); depth = 0; dz.classList.remove('over');
            handleFiles(e.dataTransfer.files);
        });

        // Colar em qualquer lugar da página (imagem ou texto)
        document.addEventListener('paste', (e) => {
            if ($('rotateDialog').open) return;
            const t = e.target;
            if (t && (t.id === 'rawText' || /^(INPUT|TEXTAREA)$/.test(t.tagName))) return;
            const files = Array.from(e.clipboardData?.items || []).map(i => i.kind === 'file' ? i.getAsFile() : null).filter(Boolean);
            if (files.length) { e.preventDefault(); handleFiles(files); return; }
            const text = e.clipboardData?.getData('text') || '';
            if (!text.trim()) return;
            e.preventDefault();
            const codes = findInText(text, { loose: true });
            if (!codes.length) { status('Nenhum número encontrado no texto colado.', 'bad'); return; }
            const added = addCodes(codes, 'Texto colado');
            status(added ? '' : 'Esses códigos já estavam na lista.');
            if (added) toast(`${added} código${added > 1 ? 's' : ''} encontrado${added > 1 ? 's' : ''} no texto`);
        });

        // Digitar/editar manualmente
        let typingTimer;
        $('rawText').addEventListener('input', () => {
            clearTimeout(typingTimer);
            typingTimer = setTimeout(() => {
                S.items = S.items.filter(i => !i.manual);
                const codes = $('rawText').value.split('\n').flatMap(line => {
                    const f = findInText(line);
                    if (f.length) return f;
                    const d = digits(line);
                    return d.length >= 6 ? [d] : [];
                });
                addCodes(codes, 'Digitado', { manual: true });
                render();
            }, 350);
        });

        // Cartões
        $('cards').addEventListener('click', (e) => {
            const pre = e.target.closest('[data-prefill]');
            if (pre) { navigator.clipboard?.writeText(pre.dataset.prefill).then(() => toast('Chave copiada. No site, cole com Ctrl+V'), () => {}); return; }
            const cp = e.target.closest('[data-copy]');
            if (cp) {
                copyText(cp.dataset.copy, `Copiado sem pontuação: ${cp.dataset.label}`);
                const btn = cp.classList.contains('code-copy') ? cp : cp.parentElement.querySelector('.code-copy');
                if (btn) { btn.classList.add('done'); setTimeout(() => btn.classList.remove('done'), 1200); }
                return;
            }
            const eb = e.target.closest('[data-editbtn]');
            if (eb) { const id = Number(eb.dataset.editbtn); S.editing = S.editing === id ? null : id; render(); return; }
            const sv = e.target.closest('[data-save]');
            if (sv) { saveEdit(Number(sv.dataset.save)); return; }
            if (e.target.closest('[data-cancel]')) { S.editing = null; render(); return; }
            const im = e.target.closest('[data-img]');
            if (im) { const id = Number(im.dataset.img); S.showImg.has(id) ? S.showImg.delete(id) : S.showImg.add(id); render(); return; }
            const ci = e.target.closest('.card-img');
            if (ci) { ci.classList.toggle('zoom'); return; }
            const rm = e.target.closest('[data-remove]');
            if (rm) {
                S.items = S.items.filter(i => i.id !== Number(rm.dataset.remove));
                render();
            }
        });
        $('cards').addEventListener('input', (e) => { if (e.target.classList.contains('edit-input')) liveCheck(e.target); });
        $('cards').addEventListener('keydown', (e) => {
            if (!e.target.classList.contains('edit-input')) return;
            if (e.key === 'Enter') { e.preventDefault(); saveEdit(Number(e.target.dataset.edit)); }
            if (e.key === 'Escape') { e.preventDefault(); S.editing = null; render(); }
        });
        $('previewClose').addEventListener('click', () => { $('preview').hidden = true; });
        $('previewImg').addEventListener('click', () => $('preview').classList.toggle('zoom'));
        $('cards').addEventListener('change', (e) => {
            if (!e.target.classList.contains('card-check')) return;
            const it = S.items.find(i => i.id === Number(e.target.dataset.id));
            if (it) { it.selected = e.target.checked; e.target.closest('.card').classList.toggle('off', !it.selected); updateBar(); }
        });
        $('selectAll').addEventListener('change', (e) => { S.items.forEach(i => { i.selected = e.target.checked; }); render(); });
        $('copySelected').addEventListener('click', () => {
            const sel = S.items.filter(i => i.selected).map(primary);
            if (sel.length) copyText(sel.join('\n'), `${sel.length} código${sel.length > 1 ? 's' : ''} copiado${sel.length > 1 ? 's' : ''} (um por linha, sem pontuação)`);
        });
        $('exportCsv').addEventListener('click', exportCsv);
        $('clearAll').addEventListener('click', () => {
            S.items = []; $('queue').innerHTML = ''; $('queue').hidden = true; $('rawText').value = ''; $('preview').hidden = true; S.editing = null; S.showImg.clear();
            status(''); render();
        });

        // Histórico
        $('historyList').addEventListener('click', (e) => {
            const b = e.target.closest('[data-h]');
            if (!b) return;
            const h = getHistory()[Number(b.dataset.h)];
            if (!h) return;
            const codes = String(h.content).split('\n').map(l => l.replace(/\s*\|.*$/, '').trim()).filter(Boolean)
                .flatMap(l => { const f = findInText(l); return f.length ? f : [digits(l)].filter(d => d.length >= 6); });
            const added = addCodes(codes, 'Histórico');
            toast(added ? `${added} código${added > 1 ? 's' : ''} restaurado${added > 1 ? 's' : ''}` : 'Esses códigos já estão na lista');
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });

        // Girar
        document.querySelectorAll('[data-rot]').forEach(b => b.addEventListener('click', () => setAngle(rotating.angle + Number(b.dataset.rot))));
        $('rotateRange').addEventListener('input', (e) => setAngle(Number(e.target.value)));
        $('rotateDialog').addEventListener('close', () => {
            if ($('rotateDialog').returnValue === 'ok' && rotating) {
                const { file, q, angle } = rotating;
                q.set('Lendo de novo…', 'busy');
                chain = chain.then(() => processImage(file, q, angle || 0.0001)).catch((e) => q.set(e.message || 'Erro', 'bad'));
            }
            rotating = null;
        });

        $('themeToggle').addEventListener('click', () => {
            const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
            document.documentElement.dataset.theme = next;
            try { localStorage.setItem('extrator-theme', next); } catch (e) { /* ignora */ }
        });

        const setFooterH = () => document.body.style.setProperty('--footer-h', $('footer').offsetHeight + 'px');
        setFooterH();
        new ResizeObserver(setFooterH).observe($('footer'));
        $('appVersion').textContent = APP_VERSION;
        $('year').textContent = new Date().getFullYear();
    }

    bind();
    renderHistory();
    render();
    // Compartilhado de outro app (instalado como aplicativo) ou link com ?texto=
    const shared = new URLSearchParams(location.search);
    const sharedText = [shared.get('text'), shared.get('texto'), shared.get('title')].filter(Boolean).join(' ');
    if (sharedText) addCodes(findInText(sharedText, { loose: true }), 'Compartilhado');
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !new URLSearchParams(location.search).has('nosw')) {
        navigator.serviceWorker.register('sw.js').catch(() => {});
    }
    // Exposto para testes automatizados
    window.Extrator = { version: APP_VERSION, addCodes, state: S, handleFiles };
})();

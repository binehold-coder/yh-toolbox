import { el, fmtMB } from '../lib/util.js';

export default {
  id: 'audio', group: 'media', icon: '🎧', title: 'M4B → MP3',
  mount(root, ctx) {
    const native = ctx.host.native, server = ctx.host.audio;
    let file = null;
    const kbps = el('select', {}, [48, 64, 96, 128].map((v) => el('option', { value: v, selected: v === 64 }, v + ' кбит/с')));
    const mono = el('select', {}, el('option', { value: '1', selected: true }, 'Моно'), el('option', { value: '0' }, 'Стерео'));
    const split = el('input', { type: 'checkbox' }), splitLbl = el('label', { class: 'hint', hidden: !native }, split, ' Разбить на файлы по главам');
    const input = el('input', { type: 'file', accept: '.m4b,.m4a,.aac,.mp4,audio/*', hidden: true });
    const info = el('p', { class: 'hint' }), barW = el('div', { class: 'bar', hidden: true }), bar = el('i'); barW.append(bar);
    const go = el('button', { class: 'btn', disabled: true }, 'Конвертировать'), dl = el('button', { class: 'btn', hidden: true });
    const chapList = el('div', { class: 'list chap', hidden: true });
    const mmss = (t) => { t = Math.round(t); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
    async function showChapters() {   // Mac app: read the chapter list with ffprobe before converting
      chapList.hidden = true; if (!native || blocked || !file) return;
      const src = ctx.pathOf(file); if (!src) return;
      try {
        const r = await native.run('m4b-info', { path: src }); if (!r.chapters.length) { info.textContent += ` · ${mmss(r.duration)} · глав нет`; return; }
        info.textContent += ` · ${mmss(r.duration)} · глав: ${r.chapters.length}`;
        chapList.replaceChildren(...r.chapters.map((c, i) => el('div', { class: 'item' }, el('span', {}, `${i + 1}. ${c.title || 'Глава ' + (i + 1)}`), el('small', { class: 'hint' }, mmss(c.end - c.start)))));
        chapList.hidden = false;
      } catch (e) { /* list is optional */ }
    }
    const progress = (p) => { barW.hidden = false; bar.style.width = p + '%'; };
    // No engine: Mac app without ffmpeg, or a plain browser without the family server.
    let blocked = !native && !server;
    const NO_ENGINE = native ? 'На этом Маке нет ffmpeg. Поставь его в Терминале: brew install ffmpeg, потом перезапусти приложение. Или конвертируй во вкладке «Конвертер» в Telegram.' : 'Здесь нет движка для конвертации: открой этот инструмент в Telegram-вкладке или в приложении для Мака.';
    const block = () => { blocked = true; go.disabled = true; info.textContent = NO_ENGINE; };
    if (native) native.has('ffmpeg').then((ok) => { if (!ok) block(); });
    input.onchange = () => { file = input.files[0] || null; input.value = ''; if (blocked) return block(); info.textContent = file ? `${file.name} · ${fmtMB(file.size)}` : ''; go.disabled = !file; dl.hidden = true; showChapters(); };

    async function viaNative() {
      const src = ctx.pathOf(file); if (!src) throw new Error('Не вижу путь к файлу. Выбери файл кнопкой или перетащи из Finder.');
      info.textContent = 'Конвертирую на этом компьютере…'; progress(0);
      const r = await native.run('m4b-to-mp3', { path: src, kbps: +kbps.value, mono: mono.value === '1', split: split.checked }, (e) => { if (e.progress != null) { progress(e.progress); info.textContent = `Конвертация… ${e.progress}%${e.part ? ` (глава ${e.part} из ${e.parts})` : ''}`; } });
      progress(100); info.textContent = r.files > 1 ? `Готово: ${r.files} файлов в папке рядом с оригиналом.` : `Готово · ${fmtMB(r.size)}. Рядом с оригиналом.`;
      dl.hidden = false; dl.textContent = 'Показать в Finder'; dl.onclick = () => native.reveal(r.path);
    }

    function viaServer() {
      return new Promise((resolve, reject) => {
        const q = `name=${encodeURIComponent(file.name)}&kbps=${kbps.value}&mono=${mono.value}`, x = new XMLHttpRequest();
        x.open('POST', server.apiBase + '/audio?' + q); Object.entries(server.headers()).forEach(([k, v]) => x.setRequestHeader(k, v));
        x.setRequestHeader('Content-Type', 'application/octet-stream'); progress(0);
        x.upload.onprogress = (e) => { if (e.lengthComputable) { info.textContent = `Загрузка на сервер… ${Math.round(e.loaded / e.total * 100)}%`; progress(e.loaded / e.total * 30); } };
        x.onerror = () => reject(new Error('Нет связи с сервером'));
        x.onload = () => {
          if (x.status !== 200) { let m = 'Сервер ответил ' + x.status; try { const d = JSON.parse(x.responseText).detail; if (typeof d === 'string') m = d; } catch (e) { /* not json */ } return reject(new Error(m)); }
          const id = JSON.parse(x.responseText).id;
          (async function poll() {
            try {
              const r = await fetch(server.apiBase + '/audio/' + id, { headers: server.headers() });
              if (r.status === 404) return reject(new Error('Задача пропала (сервер перезапускался). Запусти заново.'));
              const j = await r.json();
              if (j.state === 'error') return reject(new Error('Ошибка конвертации: ' + j.error));
              if (j.state === 'done') { progress(100); info.textContent = `Готово · ${fmtMB(j.size)}`; dl.hidden = false; dl.textContent = 'Скачать MP3'; dl.onclick = () => ctx.openExternal(location.origin + j.url); return resolve(); }
              info.textContent = j.state === 'queued' ? 'В очереди…' : `Конвертация… ${j.progress}%`; progress(30 + j.progress * 0.7);
            } catch (e) { /* transient */ }
            setTimeout(poll, 2000);
          })();
        };
        x.send(file);
      });
    }

    go.onclick = async () => {
      go.disabled = true; dl.hidden = true;
      try { await (native ? viaNative() : viaServer()); } catch (e) { info.textContent = ''; ctx.fail(e.message || e); }
      go.disabled = false;
    };
    root.append(el('h3', {}, 'M4B → MP3'),
      el('p', { class: 'hint' }, native ? 'Конвертация идёт на этом компьютере, файл никуда не уходит. Для аудиокниг лучше 64 кбит/с моно: голос чистый, файл втрое меньше.' : 'Файл уходит на твой сервер, конвертируется там и удаляется через 2 часа. Для аудиокниг лучше 64 кбит/с моно.'),
      el('div', { class: 'row' }, kbps, mono), splitLbl, el('button', { class: 'btn sec', onclick: () => input.click() }, 'Выбрать M4B / M4A / AAC'), input, info, chapList, barW, go, dl);
    if (blocked) block();
  },
};

/* 类型字典编辑器：层级 / 兵种符号 / 军种 / 阵营 / 战备状态，均可增删改。
 * 字典属于当前项目（project.types），首次编辑时从全局默认字典复制一份。
 */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const D = (WB.dict = {});

  const KIND_LABEL = { shape: '图形库', text: '文字', image: '图片', draw: '手绘' };
  const FRAME_LABEL = { rect: '矩形（友军）', diamond: '菱形（敌军）', square: '方形（中立）', quatrefoil: '四叶（不明）' };

  /* ---------------- 基础 ---------------- */
  D.ensure = function () {
    const p = WB.state.project;
    const gt = WB.state.globalTypes || {};
    if (!p.types || typeof p.types !== 'object') p.types = WB.clone(gt);
    /* 手改或旧版本的 project.types 可能缺字段，用全局默认补齐，避免白屏 */
    ['branches', 'sides', 'levels', 'symbols', 'readiness'].forEach(function (k) {
      if (!Array.isArray(p.types[k])) p.types[k] = WB.clone(Array.isArray(gt[k]) ? gt[k] : []);
    });
    WB.state.types = p.types;
    return p.types;
  };

  D.usage = function (field, id) {
    let n = 0;
    WB.tree.walk(WB.state.order.forces, function (u) { if (u[field] === id) n++; });
    if (field === 'side') {
      WB.state.order.forces.forEach(function (f) { if (f.side === id) n++; });
    }
    return n;
  };

  /** 把来源字典里本项目缺失的条目补进来（导入模板时用，避免出现「未知层级」） */
  D.mergeMissing = function (src) {
    const t = D.ensure();
    ['levels', 'symbols', 'branches', 'sides'].forEach(function (key) {
      const have = {};
      (t[key] || []).forEach(function (x) { have[x.id] = true; });
      (src[key] || []).forEach(function (x) {
        if (!have[x.id]) { t[key].push(WB.clone(x)); have[x.id] = true; }
      });
    });
    const rd = t.readiness || (t.readiness = []);
    (src.readiness || []).forEach(function (r) { if (rd.indexOf(r) < 0) rd.push(r); });
    return t;
  };

  function commit() {
    WB.commit();
    WB.emit('panel:refresh');
  }
  function hint(text) {
    return WB.el('div', { class: 'muted tiny', style: { marginBottom: '10px', lineHeight: '1.6' }, text: text });
  }
  function th(t, w) {
    return WB.el('th', { text: t, style: w ? { width: w } : null });
  }
  function cell(children, cls) {
    return WB.el('td', { class: cls || '' }, children);
  }
  function onChange(el, fn) {
    el.addEventListener('change', function () { fn(el.value); commit(); });
    return el;
  }

  /* ---------------- 删除确认（有用到时先让用户选择替代项） ---------------- */
  function confirmDelete(title, field, id, list, onDone) {
    const n = D.usage(field, id);
    if (!n) { onDone(); return; }
    const alts = (list || []).filter(function (x) { return x.id !== id; });
    const sel = WB.el('select');
    alts.forEach(function (a) { sel.appendChild(WB.el('option', { value: a.id, text: a.label })); });
    sel.appendChild(WB.el('option', { value: '__keep__', text: '不替换（单位保留原标识，显示为未知）' }));
    WB.modal({
      title: '删除「' + title + '」',
      body: WB.el('div', null, [
        WB.el('div', { style: { marginBottom: '10px', lineHeight: '1.6' }, text: '当前有 ' + n + ' 个单位/部队在使用它。删除后这些单位改为：' }),
        sel,
      ]),
      buttons: [
        { label: '取消' },
        {
          label: '删除并替换', kind: 'danger',
          onClick: function () {
            const to = sel.value;
            if (to !== '__keep__') {
              WB.tree.walk(WB.state.order.forces, function (u) { if (u[field] === id) u[field] = to; });
              if (field === 'side') {
                WB.state.order.forces.forEach(function (f) { if (f.side === id) f.side = to; });
              }
            }
            onDone();
          },
        },
      ],
    });
  }

  /* ---------------- 层级 ---------------- */
  function renderLevels(t, refresh) {
    const box = WB.el('div');
    box.appendChild(hint('层级决定卡片上的「师 · XX」标记，以及新增下属单位时的默认层级。「高层」勾选后，在自由摆放=仅高层时该层级可自由拖动。'));
    const table = WB.el('table', { class: 'dict-table' });
    table.appendChild(WB.el('thead', null, WB.el('tr', null, [
      th('名称'), th('梯次标记', '110px'), th('排序', '70px'), th('军种', '130px'), th('高层', '50px'), th('', '40px'),
    ])));
    const tb = WB.el('tbody');
    t.levels.slice().sort(function (a, b) { return (a.order || 99) - (b.order || 99); }).forEach(function (lv) {
      const name = onChange(WB.el('input', { type: 'text', value: lv.label || '' }), function (v) { lv.label = v; });
      const ech = onChange(WB.el('input', { type: 'text', value: lv.echelon || '', placeholder: '如 XX / X / III' }), function (v) { lv.echelon = v; });
      const ord = onChange(WB.el('input', { type: 'number', value: lv.order == null ? 99 : lv.order }), function (v) { lv.order = Number(v) || 0; });
      const br = WB.el('select');
      br.appendChild(WB.el('option', { value: '', text: '（不限）' }));
      t.branches.forEach(function (b) {
        const o = WB.el('option', { value: b.id, text: b.label });
        if (b.id === lv.branch) o.selected = true;
        br.appendChild(o);
      });
      onChange(br, function (v) { lv.branch = v; });
      const senior = WB.el('input', { type: 'checkbox', checked: !!lv.senior });
      senior.addEventListener('change', function () { lv.senior = senior.checked; commit(); });
      const del = WB.el('button', {
        class: 'mini-btn', text: '✕', title: '删除层级',
        onclick: function () {
          confirmDelete(lv.label, 'type', lv.id, t.levels, function () {
            t.levels = t.levels.filter(function (x) { return x !== lv; });
            commit(); refresh();
          });
        },
      });
      tb.appendChild(WB.el('tr', null, [cell(name), cell(ech), cell(ord), cell(br), cell(senior, 'center'), cell(del, 'center')]));
    });
    table.appendChild(tb);
    box.appendChild(table);
    box.appendChild(WB.el('button', {
      class: 'btn sm', text: '+ 新增层级',
      onclick: function () {
        const maxOrder = t.levels.reduce(function (m, l) { return Math.max(m, l.order || 0); }, 0);
        t.levels.push({ id: WB.uid('lv'), label: '新层级', echelon: '', order: maxOrder + 1, branch: '', senior: false });
        commit(); refresh();
      },
    }));
    return box;
  }

  /* ---------------- 军种 ---------------- */
  function renderBranches(t, refresh) {
    const box = WB.el('div');
    box.appendChild(hint('军种用于分类与统计（如陆军/海军/空军），也用于「新增下属」时推断默认层级。'));
    const table = WB.el('table', { class: 'dict-table' });
    table.appendChild(WB.el('thead', null, WB.el('tr', null, [th('名称'), th('简称', '120px'), th('', '40px')])));
    const tb = WB.el('tbody');
    t.branches.forEach(function (b) {
      const name = onChange(WB.el('input', { type: 'text', value: b.label || '' }), function (v) { b.label = v; });
      const short = onChange(WB.el('input', { type: 'text', value: b.short || '', maxlength: '2' }), function (v) { b.short = v; });
      const del = WB.el('button', {
        class: 'mini-btn', text: '✕', title: '删除军种',
        onclick: function () {
          confirmDelete(b.label, 'branch', b.id, t.branches, function () {
            t.branches = t.branches.filter(function (x) { return x !== b; });
            t.levels.forEach(function (l) { if (l.branch === b.id) l.branch = ''; });
            commit(); refresh();
          });
        },
      });
      tb.appendChild(WB.el('tr', null, [cell(name), cell(short), cell(del, 'center')]));
    });
    table.appendChild(tb);
    box.appendChild(table);
    box.appendChild(WB.el('button', {
      class: 'btn sm', text: '+ 新增军种',
      onclick: function () {
        t.branches.push({ id: WB.uid('br'), label: '新军种', short: '新' });
        commit(); refresh();
      },
    }));
    return box;
  }

  /* ---------------- 阵营 ---------------- */
  function renderSides(t, refresh) {
    const box = WB.el('div');
    box.appendChild(hint('阵营决定军标外框形状与颜色。内置四色（友军蓝/敌军红/中立绿/不明黄）可改色；自创阵营可自选外框与颜色。'));
    const table = WB.el('table', { class: 'dict-table' });
    table.appendChild(WB.el('thead', null, WB.el('tr', null, [
      th('名称'), th('标识', '110px'), th('外框', '150px'), th('颜色', '60px'), th('', '40px'),
    ])));
    const tb = WB.el('tbody');
    t.sides.forEach(function (s) {
      const name = onChange(WB.el('input', { type: 'text', value: s.label || '' }), function (v) { s.label = v; });
      const idCell = WB.el('span', { class: 'muted tiny', text: s.id });
      const frame = WB.el('select');
      Object.keys(FRAME_LABEL).forEach(function (k) {
        const o = WB.el('option', { value: k, text: FRAME_LABEL[k] });
        const cur = s.frame || { red: 'diamond', neutral: 'square', unknown: 'quatrefoil' }[s.id] || 'rect';
        if (k === cur) o.selected = true;
        frame.appendChild(o);
      });
      onChange(frame, function (v) { s.frame = v; });
      const color = WB.el('input', { type: 'color', value: /^#[0-9a-fA-F]{6}$/.test(s.color || '') ? s.color : defaultColor(s.id) });
      color.addEventListener('change', function () { s.color = color.value; commit(); });
      const del = WB.el('button', {
        class: 'mini-btn', text: '✕', title: '删除阵营',
        onclick: function () {
          if (t.sides.length <= 1) { WB.toast('至少保留一个阵营', 'err'); return; }
          confirmDelete(s.label, 'side', s.id, t.sides, function () {
            t.sides = t.sides.filter(function (x) { return x !== s; });
            commit(); refresh();
          });
        },
      });
      tb.appendChild(WB.el('tr', null, [cell(name), cell(idCell), cell(frame), cell(color, 'center'), cell(del, 'center')]));
    });
    table.appendChild(tb);
    box.appendChild(table);
    box.appendChild(WB.el('button', {
      class: 'btn sm', text: '+ 新增阵营',
      onclick: function () {
        t.sides.push({ id: WB.uid('side'), label: '新阵营', frame: 'rect', color: '#8b5cf6' });
        commit(); refresh();
      },
    }));
    return box;
  }
  function defaultColor(id) {
    return { blue: '#2563eb', red: '#dc2626', neutral: '#16a34a', unknown: '#d97706' }[id] || '#2563eb';
  }

  /* ---------------- 战备状态 ---------------- */
  function renderReadiness(t, refresh) {
    const box = WB.el('div');
    box.appendChild(hint('战备状态是单位属性里的下拉选项，可自由增删。'));
    const list = WB.el('div', { class: 'dict-list' });
    (t.readiness || []).forEach(function (r, i) {
      const inp = onChange(WB.el('input', { type: 'text', value: r }), function (v) { t.readiness[i] = v; });
      list.appendChild(WB.el('div', { class: 'field-row', style: { marginBottom: '6px' } }, [
        inp,
        WB.el('button', {
          class: 'mini-btn', text: '✕', title: '删除',
          onclick: function () { t.readiness.splice(i, 1); commit(); refresh(); },
        }),
      ]));
    });
    box.appendChild(list);
    box.appendChild(WB.el('button', {
      class: 'btn sm', text: '+ 新增状态',
      onclick: function () { (t.readiness = t.readiness || []).push('新状态'); commit(); refresh(); },
    }));
    return box;
  }

  /* ---------------- 兵种符号 ---------------- */
  function renderSymbols(t, refresh) {
    const box = WB.el('div');
    box.appendChild(hint('兵种符号显示在军标框内。可以用内置图形库，也可以用文字、上传图片，或在画板上手绘——自创编制（如小说设定）就靠它。'));
    const table = WB.el('table', { class: 'dict-table' });
    table.appendChild(WB.el('thead', null, WB.el('tr', null, [
      th('预览', '70px'), th('名称'), th('军种', '130px'), th('形态', '90px'), th('', '110px'),
    ])));
    const tb = WB.el('tbody');
    t.symbols.forEach(function (s) {
      const name = onChange(WB.el('input', { type: 'text', value: s.label || '' }), function (v) { s.label = v; });
      const br = WB.el('select');
      br.appendChild(WB.el('option', { value: '', text: '（不限）' }));
      t.branches.forEach(function (b) {
        const o = WB.el('option', { value: b.id, text: b.label });
        if (b.id === s.branch) o.selected = true;
        br.appendChild(o);
      });
      onChange(br, function (v) { s.branch = v; });
      const kind = KIND_LABEL[s.kind || 'shape'] || '图形库';
      const preview = WB.el('div', { class: 'sym-preview', html: WB.symbols.preview(s, 'blue', 44, 40) });
      tb.appendChild(WB.el('tr', null, [
        cell(preview, 'center'),
        cell(name),
        cell(br),
        cell(WB.el('span', { class: 'muted tiny', text: kind })),
        cell(WB.el('div', { class: 'field-row' }, [
          WB.el('button', { class: 'btn sm', text: '编辑', onclick: function () { openSymbolEditor(s, function () { commit(); refresh(); }); } }),
          WB.el('button', {
            class: 'mini-btn', text: '✕', title: '删除符号',
            onclick: function () {
              confirmDelete(s.label, 'symbol', s.id, t.symbols, function () {
                t.symbols = t.symbols.filter(function (x) { return x !== s; });
                commit(); refresh();
              });
            },
          }),
        ]), 'center'),
      ]));
    });
    table.appendChild(tb);
    box.appendChild(table);
    box.appendChild(WB.el('button', {
      class: 'btn sm', text: '+ 新增符号',
      onclick: function () {
        const def = { id: WB.uid('sym'), label: '新符号', branch: '', kind: 'shape', shape: 'star' };
        /* 点「确定」才写入字典，取消/关闭遮罩都不会留下残留 */
        openSymbolEditor(def, function () {
          t.symbols.push(def);
          commit(); refresh();
        });
      },
    }));
    return box;
  }

  /* ---------------- 符号编辑器 ---------------- */
  function openSymbolEditor(def, onDone, onCancel) {
    const work = WB.clone(def);
    const preview = WB.el('div', { class: 'sym-preview big' });
    function refreshPreview() {
      preview.innerHTML = WB.symbols.preview(work, 'blue', 96, 88) + WB.symbols.preview(work, 'red', 96, 88);
    }

    const nameIn = WB.el('input', { type: 'text', value: work.label || '' });
    nameIn.addEventListener('input', function () { work.label = nameIn.value; refreshPreview(); });

    const tabs = WB.el('div', { class: 'dict-tabs' });
    const pane = WB.el('div', { class: 'dict-pane' });
    const KINDS = [
      { id: 'shape', label: '图形库', render: paneShape },
      { id: 'text', label: '文字', render: paneText },
      { id: 'image', label: '上传图片', render: paneImage },
      { id: 'draw', label: '画板手绘', render: paneDraw },
    ];
    let cur = work.kind || 'shape';
    function show(id) {
      cur = id;
      work.kind = id;
      tabs.innerHTML = '';
      KINDS.forEach(function (k) {
        tabs.appendChild(WB.el('button', {
          class: 'btn sm' + (k.id === id ? ' active' : ''), text: k.label,
          onclick: function () { show(k.id); },
        }));
      });
      pane.innerHTML = '';
      pane.appendChild(KINDS.find(function (k) { return k.id === id; }).render());
      refreshPreview();
    }

    function paneShape() {
      const box = WB.el('div');
      box.appendChild(hint('点击选择图形，共 ' + WB.symbols.shapeList().length + ' 种。'));
      const grid = WB.el('div', { class: 'shape-grid' });
      WB.symbols.shapeList().forEach(function (sh) {
        const on = (work.shape || work.id) === sh.id;
        const b = WB.el('button', {
          class: 'shape-btn' + (on ? ' on' : ''), title: sh.label,
          html: WB.symbols.preview({ id: sh.id, kind: 'shape', shape: sh.id }, 'blue', 46, 42) +
            '<span>' + WB.esc(sh.label) + '</span>',
          onclick: function () {
            work.shape = sh.id;
            work.kind = 'shape';
            Array.prototype.forEach.call(grid.children, function (c) { c.classList.remove('on'); });
            b.classList.add('on');
            refreshPreview();
          },
        });
        grid.appendChild(b);
      });
      box.appendChild(grid);
      return box;
    }

    function paneText() {
      const box = WB.el('div');
      box.appendChild(hint('用 1~6 个字当符号，例如「骑」「砦」「铁甲」。'));
      const inp = WB.el('input', { type: 'text', value: work.text || '', maxlength: '6', placeholder: '如：骑' });
      inp.addEventListener('input', function () { work.text = inp.value; refreshPreview(); });
      box.appendChild(WB.el('label', { class: 'field' }, [WB.el('span', { text: '符号文字' }), inp]));
      return box;
    }

    function paneImage() {
      const box = WB.el('div');
      box.appendChild(hint('上传一张小图（PNG/SVG/JPG，建议不超过 200KB），会显示在军标框内。'));
      const file = WB.el('input', { type: 'file', accept: 'image/*' });
      const clear = WB.el('button', { class: 'btn sm', text: '清除图片', onclick: function () { delete work.dataUrl; refreshPreview(); } });
      file.addEventListener('change', function () {
        const f = file.files && file.files[0];
        if (!f) return;
        if (f.size > 400 * 1024) { WB.toast('图片过大，请控制在 400KB 以内', 'err'); return; }
        const fr = new FileReader();
        fr.onload = function () { work.dataUrl = fr.result; work.kind = 'image'; refreshPreview(); };
        fr.readAsDataURL(f);
      });
      box.appendChild(WB.el('div', { class: 'field-row' }, [file, clear]));
      if (work.dataUrl) box.appendChild(WB.el('div', { class: 'muted tiny', text: '已载入图片。' }));
      return box;
    }

    function paneDraw() {
      const box = WB.el('div');
      box.appendChild(hint('在画板上按住鼠标绘制，画完点「确定」即可。线条会按军标配色自动着色。'));
      const pad = drawPad(work.paths || [], function (paths) { work.paths = paths; work.kind = 'draw'; refreshPreview(); });
      box.appendChild(pad.el);
      return box;
    }

    const body = WB.el('div', null, [
      WB.el('div', { class: 'field-row', style: { marginBottom: '10px' } }, [
        WB.el('div', { style: { flex: '1' } }, WB.el('label', { class: 'field' }, [WB.el('span', { text: '符号名称' }), nameIn])),
        preview,
      ]),
      tabs, pane,
    ]);

    const m = WB.modal({
      title: '编辑符号 — ' + (def.label || ''),
      wide: true,
      body: body,
      buttons: [
        { label: '取消', onClick: function () { if (onCancel) onCancel(); } },
        {
          label: '确定', kind: 'primary',
          onClick: function () {
            if (!work.label) { WB.toast('请填写符号名称', 'err'); return false; }
            if (work.kind === 'shape' && !work.shape) work.shape = 'star';
            Object.keys(def).forEach(function (k) { delete def[k]; });
            Object.keys(work).forEach(function (k) { def[k] = work[k]; });
            onDone();
            return true;
          },
        },
      ],
    });
    show(cur);
    return m;
  }

  /* ---------------- 画板 ---------------- */
  function drawPad(initialPaths, onChange) {
    const SIZE = 100;
    const DISPLAY = 260;
    const cv = WB.el('canvas', { width: SIZE, height: SIZE, class: 'draw-pad' });
    cv.style.width = DISPLAY + 'px';
    cv.style.height = DISPLAY + 'px';
    const ctx = cv.getContext('2d');
    let strokes = (initialPaths || []).map(function (p) { return { w: p.w || 5, pts: parsePath(p.d) }; })
      .filter(function (s) { return s.pts.length > 0; });
    let cur = null;
    let brush = 5;

    function parsePath(d) {
      return String(d || '').replace(/[ML]/g, ' ').trim().split(/\s+/).filter(Boolean).map(function (pair) {
        const xy = pair.split(',');
        return [Number(xy[0]) || 0, Number(xy[1]) || 0];
      });
    }
    function serialize() {
      return strokes.map(function (s) {
        return { w: s.w, d: 'M' + s.pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' L') };
      });
    }
    function redraw() {
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#1c2430';
      strokes.forEach(function (s) {
        if (!s.pts.length) return;
        ctx.lineWidth = s.w;
        ctx.beginPath();
        ctx.moveTo(s.pts[0][0], s.pts[0][1]);
        for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i][0], s.pts[i][1]);
        if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] + 0.1, s.pts[0][1] + 0.1);
        ctx.stroke();
      });
    }
    function pos(e) {
      const r = cv.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE];
    }
    cv.addEventListener('pointerdown', function (e) {
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      cur = { w: brush, pts: [pos(e)] };
      strokes.push(cur);
      redraw();
    });
    cv.addEventListener('pointermove', function (e) {
      if (!cur) return;
      const p = pos(e);
      const last = cur.pts[cur.pts.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.2) return;
      cur.pts.push(p);
      redraw();
    });
    function end() {
      if (!cur) return;
      cur = null;
      onChange(serialize());
    }
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);

    const brushBtns = [3, 5, 9].map(function (w) {
      return WB.el('button', {
        class: 'btn sm' + (w === brush ? ' active' : ''), text: w === 3 ? '细' : w === 5 ? '中' : '粗',
        onclick: function (e) {
          brush = w;
          Array.prototype.forEach.call(e.target.parentNode.children, function (c) { c.classList.remove('active'); });
          e.target.classList.add('active');
        },
      });
    });
    const tools = WB.el('div', { class: 'field-row', style: { margin: '8px 0' } }, brushBtns.concat([
      WB.el('button', {
        class: 'btn sm', text: '撤销一笔',
        onclick: function () { strokes.pop(); redraw(); onChange(serialize()); },
      }),
      WB.el('button', {
        class: 'btn sm', text: '清空',
        onclick: function () { strokes = []; redraw(); onChange(serialize()); },
      }),
    ]));
    const el = WB.el('div', null, [cv, tools]);
    redraw();
    return { el: el };
  }

  /* ---------------- 主面板 ---------------- */
  D.open = function () {
    const t = D.ensure();
    const body = WB.el('div');
    const tabs = WB.el('div', { class: 'dict-tabs' });
    const pane = WB.el('div', { class: 'dict-pane' });
    body.appendChild(tabs);
    body.appendChild(pane);

    const TABS = [
      { id: 'levels', label: '层级', render: renderLevels },
      { id: 'symbols', label: '兵种符号', render: renderSymbols },
      { id: 'branches', label: '军种', render: renderBranches },
      { id: 'sides', label: '阵营', render: renderSides },
      { id: 'readiness', label: '战备状态', render: renderReadiness },
    ];
    let cur = 'levels';
    function refresh() { show(cur); }
    function show(id) {
      cur = id;
      tabs.innerHTML = '';
      TABS.forEach(function (tb) {
        tabs.appendChild(WB.el('button', {
          class: 'btn sm' + (tb.id === id ? ' active' : ''), text: tb.label,
          onclick: function () { show(tb.id); },
        }));
      });
      pane.innerHTML = '';
      pane.appendChild(TABS.find(function (x) { return x.id === id; }).render(t, refresh));
    }
    show('levels');

    const m = WB.modal({
      title: '类型字典（本项目专属）',
      wide: true,
      body: body,
      buttons: [
        {
          label: '恢复默认',
          onClick: function () {
            WB.confirm('将本项目的层级/兵种/军种/阵营恢复为系统默认？自定义条目会丢失（单位上已用的自定义标识将显示为未知）。', '恢复默认').then(function (ok) {
              if (!ok) return;
              WB.state.project.types = WB.clone(WB.state.globalTypes);
              WB.state.types = WB.state.project.types;
              commit();
              m.close();
              D.open();
            });
            return false;
          },
        },
        {
          label: '存为新项目默认',
          onClick: function () {
            WB.api.saveTypes(WB.state.types).then(function () {
              WB.state.globalTypes = WB.clone(WB.state.types);
              WB.toast('已保存为默认字典，之后新建的项目会使用它', 'ok');
            }).catch(function (e) { WB.toast('保存失败：' + e.message, 'err'); });
            return false;
          },
        },
        { label: '完成', kind: 'primary' },
      ],
    });
    return m;
  };
})();

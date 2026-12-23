/* 右侧属性面板：单位 / 部队 / 项目概览 三种形态 */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});

  function Panel(host) {
    this.host = host;
    this.root = WB.el('div', { class: 'panel' });
    host.appendChild(this.root);
  }

  /* ---------- 小工具 ---------- */
  function field(label, input) {
    return WB.el('label', { class: 'field' }, [WB.el('span', { text: label }), input]);
  }
  /** 创建面板区块：data-sec 显式标识与 .sec-title 标题由同一处生成，避免两处维护 */
  function section(title, extra) {
    const sec = WB.el('div', { class: 'sec', 'data-sec': title });
    const head = WB.el('div', { class: 'sec-title' });
    head.appendChild(WB.el('span', { text: title }));
    (extra || []).forEach(function (n) { head.appendChild(n); });
    sec.appendChild(head);
    return sec;
  }
  function textInput(value, onInput, placeholder) {
    const inp = WB.el('input', { type: 'text', value: value || '', placeholder: placeholder || '' });
    bind(inp, onInput);
    return inp;
  }
  function numInput(value, onInput) {
    const inp = WB.el('input', { type: 'number', value: value == null ? '' : value, min: '0' });
    bind(inp, function (v) { onInput(Number(v) || 0); });
    return inp;
  }
  function bind(inp, apply) {
    inp.addEventListener('input', function () { apply(inp.value); WB.commitSoon(); });
    inp.addEventListener('change', function () {
      WB.history.push();
      WB.flushOrder();
      /* 只刷新顶部统计数字，不重建面板：重建会销毁当前 input，导致 Tab 断档、数字框微调失效 */
      WB.emit('stat:refresh');
    });
  }
  /** 计算下拉框应有的选项：当前值不在列表里时补「（字典中已无此项）」，构造与运行时同步共用 */
  function selectList(options, value) {
    options = Array.isArray(options) ? options : [];
    const known = options.some(function (o) { return String(o.value) === String(value); });
    if (known || value == null || value === '') return options;
    return [{ value: value, label: '（字典中已无此项）' + value }].concat(options);
  }
  /** 写入下拉选项并选中指定值；选项与当前 DOM 完全一致时只改选中值，不重建节点（避免键盘连续切换时闪烁/列表收起） */
  function fillSelect(sel, options, value) {
    if (!sel) return;
    const list = selectList(options, value);
    const cur = sel.options;
    let same = cur.length === list.length;
    if (same) {
      for (let i = 0; i < list.length; i++) {
        const label = list[i].label == null ? '' : String(list[i].label);
        if (cur[i].value !== String(list[i].value) || cur[i].textContent !== label) {
          same = false; break;
        }
      }
    }
    if (!same) {
      sel.textContent = '';
      list.forEach(function (o) {
        const opt = WB.el('option', { value: o.value, text: o.label });
        if (String(o.value) === String(value)) opt.selected = true;
        sel.appendChild(opt);
      });
      return;
    }
    const want = value == null ? '' : String(value);
    if (want === '' && !Array.prototype.some.call(sel.options, function (o) { return o.value === ''; })) {
      sel.selectedIndex = sel.options.length ? 0 : -1;
    } else {
      sel.value = want;
    }
  }
  function select(options, value, onChange, field) {
    const sel = WB.el('select', field ? { 'data-field': field } : null);
    fillSelect(sel, options, value);
    sel.addEventListener('change', function () {
      onChange(sel.value);
      WB.commit();
      /* 不重建面板：保住焦点与 Tab 序列，只同步联动控件和标题军标预览 */
      WB.emit('panel:sync');
    });
    return sel;
  }
  function levelOptions() {
    return WB.state.types.levels.slice().sort(function (a, b) { return (a.order || 99) - (b.order || 99); })
      .map(function (l) { return { value: l.id, label: l.label + (l.echelon ? '  ' + l.echelon : '') }; });
  }
  function symbolOptions() {
    return WB.state.types.symbols.map(function (s) { return { value: s.id, label: s.label }; });
  }
  function branchOptions() {
    return WB.state.types.branches.map(function (b) { return { value: b.id, label: b.label }; });
  }
  function sideOptions() {
    return WB.state.types.sides.map(function (s) { return { value: s.id, label: s.label }; });
  }
  function readinessOptions(cur) {
    const list = (WB.state.types.readiness || []).slice();
    if (cur && list.indexOf(cur) < 0) list.unshift(cur);
    return list.map(function (r) { return { value: r, label: r }; });
  }
  function childLevelOf(parentType) {
    const lv = WB.levelOf(parentType);
    if (!lv) return 'battalion';
    const cands = WB.state.types.levels.filter(function (l) { return (l.order || 99) > (lv.order || 99); })
      .sort(function (a, b) { return a.order - b.order; });
    const same = cands.filter(function (l) { return l.branch === lv.branch; });
    return (same[0] || cands[0] || { id: 'battalion' }).id;
  }

  /* ---------- 新建单位 ---------- */
  WB.newUnit = function (parent, force) {
    const base = parent || null;
    const u = WB.normalizeUnit({
      name: base ? base.name + ' 下属单位' : '新建单位',
      type: base ? childLevelOf(base.type) : 'battalion',
      symbol: base ? base.symbol : 'infantry',
      branch: base ? base.branch : 'army',
      side: base ? base.side : (force ? force.side : 'blue'),
      country: base ? base.country : (force ? force.country : ''),
      readiness: '现役',
    });
    return u;
  };

  /* ---------- 焦点保持：面板重建后把焦点还给原控件 ----------
   * 撤销/重做、上移/下移、增删装备等都会全量重建面板，重建会销毁旧 DOM 导致焦点掉到 body。
   * 这里在重建前记录当前控件的“语义键 + 同类序号”，重建后找回同一个控件并恢复光标/选区。
   */
  function controlKey(el) {
    if (!el || !el.tagName) return '';
    let sec = '';
    const secEl = el.closest ? el.closest('.sec') : null;
    if (secEl) {
      sec = secEl.getAttribute('data-sec') || '';
      /* 兜底：若将来有人绕开 section() 漏标 data-sec，用区块在父容器中的序号保证身份仍唯一 */
      if (!sec && secEl.parentNode) {
        sec = '@' + Array.prototype.indexOf.call(secEl.parentNode.children, secEl);
      }
    }
    if (el.tagName === 'BUTTON') {
      return 'BUTTON|' + (el.textContent || '').trim() + '|' + (el.getAttribute('title') || '') + '|' + sec;
    }
    const type = el.getAttribute('type') || '';
    const field = el.getAttribute('data-field') || '';
    const ph = el.getAttribute('placeholder') || '';
    let label = '';
    const wrap = el.closest ? el.closest('.field') : null;
    if (wrap && wrap.firstElementChild && wrap.firstElementChild !== el) {
      label = (wrap.firstElementChild.textContent || '').trim();
    }
    return [el.tagName, type, field, ph, label, sec].join('|');
  }
  function panelControls(root) {
    return Array.prototype.slice.call(root.querySelectorAll('input, textarea, select, button'));
  }
  function captureFocus(root) {
    const active = document.activeElement;
    if (!active || active === document.body || !root.contains(active)) return null;
    const key = controlKey(active);
    if (!key) return null;
    const peers = panelControls(root).filter(function (el) { return controlKey(el) === key; });
    const ordinal = peers.indexOf(active);
    if (ordinal < 0) return null;
    let selStart = null, selEnd = null;
    const tag = active.tagName;
    const textLike = tag === 'TEXTAREA' ||
      (tag === 'INPUT' && /^(text|search|tel|url|email|password)$/i.test(active.type || 'text'));
    if (textLike) {
      try { selStart = active.selectionStart; selEnd = active.selectionEnd; } catch (e) { selStart = selEnd = null; }
    }
    return { key: key, ordinal: ordinal, selStart: selStart, selEnd: selEnd };
  }
  function restoreFocus(root, snap) {
    if (!snap) return;
    const cands = panelControls(root).filter(function (el) { return controlKey(el) === snap.key; });
    const el = cands[snap.ordinal] || (cands.length === 1 ? cands[0] : null);
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} }
    if (snap.selStart != null && typeof el.setSelectionRange === 'function') {
      try { el.setSelectionRange(snap.selStart, snap.selEnd); } catch (e) {}
    }
  }

  /* ---------- 渲染入口 ---------- */
  Panel.prototype.render = function () {
    const focusSnap = captureFocus(this.root);
    const id = WB.state.selectedId;
    this.root.innerHTML = '';
    let out;
    if (!id) out = this.renderProject();
    else if (id.indexOf('force:') === 0) {
      const f = WB.tree.findForce(id.slice(6));
      out = f ? this.renderForce(f) : this.renderProject();
    } else {
      const hit = WB.tree.find(id);
      out = hit ? this.renderUnit(hit) : this.renderProject();
    }
    restoreFocus(this.root, focusSnap);
    return out;
  };

  /** 局部刷新顶部统计行（不重建面板，输入框保持焦点；供输入框 change 后调用） */
  Panel.prototype.renderStats = function () {
    const row = this.root.querySelector('.panel-stats');
    if (!row) return;
    const id = WB.state.selectedId;
    let items = null;
    if (!id) {
      const t = WB.tree.totals();
      items = [stat(t.forces, '部队'), stat(t.units, '单位'), stat(WB.fmtNum(t.people), '总人数'), stat(WB.fmtNum(t.equip), '装备编制数')];
    } else if (id.indexOf('force:') === 0) {
      const f = WB.tree.findForce(id.slice(6));
      if (!f) return;
      let people = 0, units = 0;
      WB.tree.walk([f], function (u) { units++; people += Number(u.personnel) || 0; });
      items = [stat(units, '单位'), stat(WB.fmtNum(people), '人数')];
    } else if (id) {
      const hit = WB.tree.find(id);
      if (!hit) return;
      const u = hit.unit;
      const s = WB.tree.stats(u);
      items = [
        stat(WB.fmtNum(u.personnel), '本级人数'),
        stat(WB.fmtNum(s.p), s.n ? '含下属总人数' : '总人数'),
        stat(WB.fmtNum(s.a) + '/' + WB.fmtNum(s.h), '装备 编制/实有'),
        stat(s.n, '下属单位'),
      ];
    }
    if (!items) return;
    row.textContent = '';
    items.forEach(function (el) { row.appendChild(el); });
  };

  /** 下拉框变更后的局部同步：更新联动控件（兵种符号→军种）与标题军标预览，不重建面板（保持焦点） */
  Panel.prototype.syncControls = function () {
    const id = WB.state.selectedId;
    if (!id || id.indexOf('force:') === 0) return;   // 部队面板没有联动控件
    const hit = WB.tree.find(id);
    if (!hit) return;
    const u = hit.unit;
    /* 按当前字典同步选项（不只检查 DOM 里的旧 option）；选项未变时只改值，不重建节点 */
    fillSelect(this.root.querySelector('select[data-field="branch"]'), branchOptions(), u.branch);
    /* 战备状态是“字典 + 当前值”的动态选项：选项有变化时重建，移除当前值已失效的临时项 */
    fillSelect(this.root.querySelector('select[data-field="readiness"]'), readinessOptions(u.readiness), u.readiness);
    const sym = this.root.querySelector('.panel-sym');
    if (sym) sym.innerHTML = WB.symbols.svg(u, { width: 34, height: 26 });
    /* 目前下拉变更不影响统计口径；顺手刷新一次，防止以后某个 onChange 改动人数/装备时统计静默过期 */
    this.renderStats();
  };

  /* ---------- 项目概览 ---------- */
  Panel.prototype.renderProject = function () {
    const t = WB.tree.totals();
    const box = this.root;
    box.appendChild(WB.el('h3', { text: '项目概览' }));
    box.appendChild(WB.el('div', { class: 'stat-row panel-stats' }, [
      stat(t.forces, '部队'), stat(t.units, '单位'), stat(WB.fmtNum(t.people), '总人数'), stat(WB.fmtNum(t.equip), '装备编制数'),
    ]));
    const quick = section('快速操作');
    quick.appendChild(WB.el('div', { class: 'action-grid' }, [
      btn('导入模板', function () { WB.emit('action:templates'); }),
      btn('新建部队', function () { WB.emit('action:newForce'); }),
      btn('保存项目', function () { WB.emit('action:save'); }, 'primary'),
      btn('类型字典', function () { WB.dict.open(); }),
      btn('一键规整', function () { if (WB.chartInstance) WB.chartInstance.tidy(null); }),
      btn('导出', function () { WB.openExportDialog(); }),
    ]));
    box.appendChild(quick);
    const tips = section('提示');
    tips.appendChild(WB.el('div', { class: 'muted tiny', html:
      '· 左侧大纲：拖动行可调整隶属与顺序；双击定位到架构图。<br>' +
      '· 架构图：拖卡片到另一张卡片上 = 改变隶属。<br>' +
      '· 地图：点「放置」后在底图上单击即可标绘所选单位。<br>' +
      '· 快捷键：<span class="kbd">Ctrl+S</span> 保存、<span class="kbd">Ctrl+Z</span> 撤销、<span class="kbd">Ctrl+Y</span> 重做。' }));
    box.appendChild(tips);
  };

  function stat(v, label) {
    return WB.el('div', { class: 'stat' }, [WB.el('b', { text: v }), WB.el('span', { text: label })]);
  }
  function btn(label, fn, kind) {
    return WB.el('button', { class: 'btn ' + (kind || ''), text: label, onclick: fn });
  }

  /* ---------- 部队 ---------- */
  Panel.prototype.renderForce = function (f) {
    const box = this.root;
    box.appendChild(WB.el('h3', { text: '部队设置' }));
    const sec = section('部队信息');
    sec.appendChild(field('部队名称', textInput(f.name, function (v) { f.name = v; })));
    sec.appendChild(WB.el('div', { class: 'grid2' }, [
      field('国家/地区', textInput(f.country, function (v) { f.country = v; }, '如 USA / RUS / NATO')),
      field('阵营', select(sideOptions(), f.side, function (v) { f.side = v; })),
    ]));
    const notes = WB.el('textarea', { placeholder: '部队说明、编制沿革等' });
    notes.value = f.notes || '';
    bind(notes, function (v) { f.notes = v; });
    sec.appendChild(field('备注', notes));
    box.appendChild(sec);

    let people = 0, units = 0;
    WB.tree.walk([f], function (u) { units++; people += Number(u.personnel) || 0; });
    box.appendChild(WB.el('div', { class: 'stat-row panel-stats' }, [stat(units, '单位'), stat(WB.fmtNum(people), '人数')]));

    const ops = section('操作');
    ops.appendChild(WB.el('div', { class: 'action-grid' }, [
      btn('新增单位', function () {
          const u = WB.newUnit(null, f);
          f.units.push(u);
          WB.state.selectedId = u.id;
          WB.commit(); WB.emit('select', u.id);
        }, 'primary'),
        btn('上移', function () { moveForce(f, -1); }),
        btn('下移', function () { moveForce(f, 1); }),
        btn('统一全队阵营', function () {
          WB.confirm('把「' + f.name + '」下属全部单位统一设为该部队的阵营？', '统一').then(function (ok) {
            if (!ok) return;
            WB.tree.walk([f], function (u) { u.side = f.side; });
            WB.commit();
            WB.toast('已统一为' + (WB.sideOf(f.side) ? WB.sideOf(f.side).label : f.side), 'ok');
          });
        }),
        btn('另存为模板', function () { saveAsTemplate(f); }),
        btn('删除部队', function () {
          WB.confirm('确定删除部队「' + f.name + '」及其全部单位？', '删除').then(function (ok) {
            if (!ok) return;
            WB.state.order.forces = WB.state.order.forces.filter(function (x) { return x !== f; });
            WB.state.selectedId = null;
            WB.commit(); WB.emit('select', null);
          });
        }, 'danger'),
    ]));
    box.appendChild(ops);
  };

  function moveForce(f, d) {
    const list = WB.state.order.forces;
    const i = list.indexOf(f);
    const j = i + d;
    if (i < 0 || j < 0 || j >= list.length) { WB.toast('已经是边界位置', 'err'); return; }
    list.splice(i, 1);
    list.splice(j, 0, f);
    WB.commit();
  }

  function saveAsTemplate(f) {
    WB.prompt('另存为模板', '模板名称', f.name).then(function (name) {
      if (!name) return;
      const units = WB.clone(f.units);
      (function strip(list) {
        list.forEach(function (n) {
          delete n.canvas;
          delete n.placement;
          strip(n.children || []);
        });
      })(units);
      WB.api.saveTemplate({
        label: name, country: f.country, side: f.side, description: f.notes || '',
        units: units,
      }).then(function (r) {
        WB.toast('模板已保存：' + r.label + '（可在 data/templates/ 下直接编辑）', 'ok');
      }).catch(function (e) { WB.toast(e.message, 'err'); });
    });
  }

  /* ---------- 单位 ---------- */
  Panel.prototype.renderUnit = function (hit) {
    const self = this;
    const u = hit.unit;
    const box = this.root;
    const s = WB.tree.stats(u);

    box.appendChild(WB.el('h3', null, [
      WB.el('span', { class: 'panel-sym', html: WB.symbols.svg(u, { width: 34, height: 26 }) }),
      WB.el('span', { text: '单位属性' }),
    ]));
    box.appendChild(WB.el('div', { class: 'stat-row panel-stats' }, [
      stat(WB.fmtNum(u.personnel), '本级人数'),
      stat(WB.fmtNum(s.p), s.n ? '含下属总人数' : '总人数'),
      stat(WB.fmtNum(s.a) + '/' + WB.fmtNum(s.h), '装备 编制/实有'),
      stat(s.n, '下属单位'),
    ]));

    /* 基础信息 */
    const base = section('基础信息');
    base.appendChild(field('番号/名称', textInput(u.name, function (v) { u.name = v; })));
    base.appendChild(WB.el('div', { class: 'grid2' }, [
      field('层级', select(levelOptions(), u.type, function (v) { u.type = v; }, 'type')),
      field('兵种符号', select(symbolOptions(), u.symbol, function (v) {
        u.symbol = v;
        const sym = WB.symbolOf(v);
        u.branch = (sym && sym.branch) || u.branch;   // 符号缺 branch 时保留原军种，避免写成 undefined
      }, 'symbol')),
    ]));
    base.appendChild(WB.el('div', { class: 'grid2' }, [
      field('军种', select(branchOptions(), u.branch, function (v) { u.branch = v; }, 'branch')),
      field('阵营', select(sideOptions(), u.side, function (v) { u.side = v; }, 'side')),
    ]));
    base.appendChild(WB.el('div', { class: 'grid2' }, [
      field('编制人数', numInput(u.personnel, function (v) { u.personnel = v; })),
      field('国家/地区', textInput(u.country, function (v) { u.country = v; })),
    ]));
    base.appendChild(WB.el('div', { class: 'grid2' }, [
      field('指挥官', textInput(u.commander, function (v) { u.commander = v; })),
      field('驻地', textInput(u.garrison, function (v) { u.garrison = v; })),
    ]));
    base.appendChild(field('战备状态', select(readinessOptions(u.readiness), u.readiness, function (v) { u.readiness = v; }, 'readiness')));
    box.appendChild(base);

    /* 装备清单 */
    const eq = section('装备清单', [
      WB.el('span', { class: 'spacer', style: { flex: '1' } }),
      btn('+ 添加', function () {
        u.equipment.push({ name: '', authorized: 0, onHand: 0 });
        WB.commit(); WB.emit('panel:refresh');
      }, 'sm'),
    ]);
    const table = WB.el('table', { class: 'equip-table' });
    table.appendChild(WB.el('thead', null, WB.el('tr', null, [
      WB.el('th', { text: '装备名称' }), WB.el('th', { text: '编制' }), WB.el('th', { text: '实有' }), WB.el('th', { text: '' }),
    ])));
    const tb = WB.el('tbody');
    u.equipment.forEach(function (e, i) {
      tb.appendChild(WB.el('tr', null, [
        WB.el('td', null, textInput(e.name, function (v) { e.name = v; }, '装备名称')),
        WB.el('td', { class: 'num' }, numInput(e.authorized, function (v) { e.authorized = v; })),
        WB.el('td', { class: 'num' }, numInput(e.onHand, function (v) { e.onHand = v; })),
        WB.el('td', { class: 'del' }, WB.el('button', {
          class: 'mini-btn', text: '✕', title: '删除',
          onclick: function () { u.equipment.splice(i, 1); WB.commit(); WB.emit('panel:refresh'); },
        })),
      ]));
    });
    table.appendChild(tb);
    eq.appendChild(table);
    if (!u.equipment.length) eq.appendChild(WB.el('div', { class: 'muted tiny', text: '暂无装备，点「+ 添加」录入。' }));
    box.appendChild(eq);

    /* 自定义字段 */
    const cs = section('自定义字段', [
      WB.el('span', { class: 'spacer', style: { flex: '1' } }),
      btn('+ 添加', function () {
        u.custom.push({ label: '', value: '' });
        WB.commit(); WB.emit('panel:refresh');
      }, 'sm'),
    ]);
    u.custom.forEach(function (c, i) {
      cs.appendChild(WB.el('div', { class: 'field-row', style: { marginBottom: '6px' } }, [
        WB.el('div', { style: { width: '38%' } }, textInput(c.label, function (v) { c.label = v; }, '字段名')),
        WB.el('div', { style: { flex: '1' } }, textInput(c.value, function (v) { c.value = v; }, '值')),
        WB.el('button', {
          class: 'mini-btn', text: '✕', title: '删除',
          onclick: function () { u.custom.splice(i, 1); WB.commit(); WB.emit('panel:refresh'); },
        }),
      ]));
    });
    if (!u.custom.length) cs.appendChild(WB.el('div', { class: 'muted tiny', text: '可添加「训练水平」「燃料储备」等任意字段。' }));
    box.appendChild(cs);

    /* 备注 */
    const ns = section('备注');
    const notes = WB.el('textarea', { placeholder: '编制说明、沿革、任务等自由文本' });
    notes.value = u.notes || '';
    bind(notes, function (v) { u.notes = v; });
    ns.appendChild(field('备注', notes));
    box.appendChild(ns);

    /* 地图位置 */
    box.appendChild(self.placementSection(u));

    /* 操作 */
    const act = section('操作');
    act.appendChild(WB.el('div', { class: 'action-grid' }, [
      btn('新增下属', function () {
        const c = WB.newUnit(u, hit.force);
        u.children.push(c);
        u.collapsed = false;
        WB.state.selectedId = c.id;
        WB.commit(); WB.emit('select', c.id);
      }, 'primary'),
      btn('复制单位', function () {
        const copy = WB.clone(u);
        (function stamp(n) {
          n.id = WB.uid('u');
          delete n.canvas;        // 自由摆放偏移不复制，否则副本会叠在原位
          n.placement = {};       // 地图标绘不复制，但保留空对象（下游按 u.placement[...] 访问）
          (n.children || []).forEach(stamp);
        })(copy);
        copy.name = u.name + '（副本）';
        hit.list.splice(hit.index + 1, 0, copy);
        WB.state.selectedId = copy.id;
        WB.commit(); WB.emit('select', copy.id);
      }),
      btn('删除', function () {
        WB.confirm('确定删除「' + u.name + '」及其 ' + s.n + ' 个下属单位？', '删除').then(function (ok) {
          if (!ok) return;
          WB.tree.remove(u.id);
          WB.state.selectedId = null;
          WB.commit(); WB.emit('select', null);
        });
      }, 'danger'),
      btn('上移', function () { shift(hit, -1); }),
      btn('下移', function () { shift(hit, 1); }),
      btn('升级', function () { promote(hit); }),
      btn('降级', function () { demote(hit); }),
      btn('在图中定位', function () { if (WB.chartInstance) { WB.emit('view', 'chart'); WB.chartInstance.focus(u.id); } }),
      btn('规整本级', function () { if (WB.chartInstance) WB.chartInstance.tidy(u.id); }),
      btn('导出图片', function () { WB.emit('action:exportPng'); }),
    ]));
    box.appendChild(act);
  };

  function shift(hit, d) {
    const i = hit.index + d;
    if (i < 0 || i >= hit.list.length) { WB.toast('已经是边界位置', 'err'); return; }
    const item = hit.list.splice(hit.index, 1)[0];
    hit.list.splice(i, 0, item);
    WB.commit(); WB.emit('panel:refresh');
  }
  function promote(hit) {
    if (!hit.parent) { WB.toast('已经是顶层单位', 'err'); return; }
    const p = WB.tree.find(hit.parent.id);
    if (!p) return;
    hit.list.splice(hit.index, 1);
    p.list.splice(p.index + 1, 0, hit.unit);
    WB.commit(); WB.emit('panel:refresh');
  }
  function demote(hit) {
    if (hit.index === 0) { WB.toast('前面没有可归属的同级单位', 'err'); return; }
    const prev = hit.list[hit.index - 1];
    hit.list.splice(hit.index, 1);
    prev.children = prev.children || [];
    prev.children.push(hit.unit);
    prev.collapsed = false;
    WB.commit(); WB.emit('panel:refresh');
  }

  /* ---------- 地图位置 ---------- */
  Panel.prototype.placementSection = function (u) {
    const sec = section('地图位置');
    const maps = (WB.state.project && WB.state.project.maps) || [];
    if (!maps.length) {
      sec.appendChild(WB.el('div', { class: 'muted tiny', text: '尚未导入地图。切到「地图」页签可导入底图。' }));
      return sec;
    }
    const activeId = WB.state.project.activeMapId || maps[0].id;
    const map = maps.find(function (m) { return m.id === activeId; }) || maps[0];
    const pm = (u.placement = u.placement || {});
    const p = pm[map.id] || null;

    const num = (v, digits) => (typeof v === 'number' && isFinite(v) ? (digits ? v.toFixed(digits) : v) : '');
    const xIn = WB.el('input', { type: 'number', step: '0.0001', value: num(p && p.x, 4) });
    const yIn = WB.el('input', { type: 'number', step: '0.0001', value: num(p && p.y, 4) });
    const latIn = WB.el('input', { type: 'number', step: '0.0001', value: num(p && p.lat) });
    const lonIn = WB.el('input', { type: 'number', step: '0.0001', value: num(p && p.lon) });

    function setFromXY() {
      const x = Number(xIn.value), y = Number(yIn.value);
      if (isNaN(x) || isNaN(y)) return;
      const pl = pm[map.id] || (pm[map.id] = { x: 0, y: 0 });
      pl.x = Math.min(1, Math.max(0, x));
      pl.y = Math.min(1, Math.max(0, y));
      const ll = WB.geo.toLatLon(map, pl.x, pl.y);
      if (ll) { pl.lat = ll.lat; pl.lon = ll.lon; latIn.value = ll.lat.toFixed(4); lonIn.value = ll.lon.toFixed(4); }
      WB.commit(true);
    }
    function setFromLL() {
      const lat = Number(latIn.value), lon = Number(lonIn.value);
      if (isNaN(lat) || isNaN(lon)) return;
      const xy = WB.geo.toXY(map, lat, lon);
      if (!xy) { WB.toast('该地图尚未标定经纬度，请先在地图页做标定', 'err'); return; }
      const pl = pm[map.id] || (pm[map.id] = {});
      pl.x = xy.x; pl.y = xy.y; pl.lat = lat; pl.lon = lon;
      xIn.value = pl.x.toFixed(4); yIn.value = pl.y.toFixed(4);
      WB.commit(true);
    }
    [xIn, yIn].forEach(function (i) { i.addEventListener('change', setFromXY); });
    [latIn, lonIn].forEach(function (i) { i.addEventListener('change', setFromLL); });

    sec.appendChild(WB.el('div', { class: 'muted tiny', text: '底图：' + map.name }));
    sec.appendChild(WB.el('div', { class: 'grid2' }, [
      field('底图 X（0~1）', xIn), field('底图 Y（0~1）', yIn),
    ]));
    sec.appendChild(WB.el('div', { class: 'grid2' }, [
      field('纬度 Lat', latIn), field('经度 Lon', lonIn),
    ]));
    sec.appendChild(WB.el('div', { class: 'action-grid' }, [
      btn('在地图上放置', function () {
        WB.emit('view', 'map');
        WB.emit('map:placing', u.id);
      }, 'primary'),
      btn('清除位置', function () {
        delete pm[map.id];
        WB.commit(); WB.emit('panel:refresh');
      }),
      btn('地图居中', function () { WB.emit('map:focus', u.id); }),
    ]));
    return sec;
  };

  WB.panel = { create: function (host) { return new Panel(host); } };
})();

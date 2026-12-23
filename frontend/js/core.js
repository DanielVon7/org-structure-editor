/* 核心工具：命名空间、DOM/SVG 构造、事件总线、编制树操作 */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});

  /* ---------- 基础 ---------- */
  WB.uid = (p) => (p || 'u') + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  WB.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  WB.clone = (o) => JSON.parse(JSON.stringify(o));
  WB.fmtNum = (n) => {
    n = Number(n) || 0;
    return n.toLocaleString('zh-CN');
  };
  WB.debounce = (fn, ms) => {
    let t;
    return function () {
      clearTimeout(t);
      const a = arguments;
      t = setTimeout(() => fn.apply(this, a), ms || 200);
    };
  };

  /* ---------- DOM / SVG ---------- */
  WB.el = function (tag, attrs, children) {
    const e = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'html') e.innerHTML = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else if (k === 'value') e.value = v;
        else if (k === 'checked') e.checked = !!v;
        else e.setAttribute(k, v);
      }
    }
    (Array.isArray(children) ? children : children != null ? [children] : []).forEach((c) => {
      if (c == null || c === false) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  };

  const SVGNS = 'http://www.w3.org/2000/svg';
  WB.svgEl = function (tag, attrs, children) {
    const e = document.createElementNS(SVGNS, tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'text') e.textContent = v;
        else if (k === 'html') e.innerHTML = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v);
      }
    }
    (Array.isArray(children) ? children : children != null ? [children] : []).forEach((c) => {
      if (c == null || c === false) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  };

  /* ---------- 文本测量（用于 SVG 卡片换行） ---------- */
  let mctx = null;
  WB.measure = function (text, font) {
    if (!mctx) mctx = document.createElement('canvas').getContext('2d');
    mctx.font = font || '13px "Microsoft YaHei", sans-serif';
    return mctx.measureText(text || '').width;
  };
  WB.wrapText = function (text, maxWidth, font, maxLines) {
    text = String(text || '');
    if (!text) return [''];
    const lines = [];
    let cur = '';
    let truncated = false;
    for (const ch of text) {
      if (ch === '\n') {
        lines.push(cur);
        cur = '';
        if (maxLines && lines.length >= maxLines) { truncated = true; break; }
        continue;
      }
      if (WB.measure(cur + ch, font) > maxWidth && cur) {
        lines.push(cur);
        cur = ch;
        if (maxLines && lines.length >= maxLines) { truncated = true; break; }
      } else {
        cur += ch;
      }
    }
    if (!truncated && cur) lines.push(cur);
    if (truncated) {
      let last = lines[lines.length - 1] || '';
      while (last.length > 1 && WB.measure(last + '…', font) > maxWidth) last = last.slice(0, -1);
      lines[lines.length - 1] = last + '…';
    }
    return lines;
  };

  /* ---------- 事件总线 ---------- */
  const subs = {};
  WB.on = (evt, fn) => { (subs[evt] = subs[evt] || []).push(fn); };
  WB.emit = (evt, data) => { (subs[evt] || []).forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } }); };

  /* ---------- 全局状态 ---------- */
  WB.state = {
    types: { branches: [], sides: [], levels: [], symbols: [], readiness: [] },
    project: null,
    order: { version: 1, forces: [] },
    selectedId: null,      // 单位 id；'force:<id>' 表示选中部队
    layout: 'down',        // down | right | mind
    view: 'chart',         // chart | map
    showSymbol: true,      // 架构图卡片是否显示军标
    dirty: false,
    folder: '',
    history: [], future: [],
  };

  /* ---------- 类型字典查询 ---------- */
  WB.levelOf = (id) => WB.state.types.levels.find((l) => l.id === id) || null;
  WB.symbolOf = (id) => WB.state.types.symbols.find((s) => s.id === id) || null;
  WB.branchOf = (id) => WB.state.types.branches.find((b) => b.id === id) || null;
  WB.sideOf = (id) => WB.state.types.sides.find((s) => s.id === id) || null;
  WB.levelLabel = (id) => { const l = WB.levelOf(id); return l ? l.label : (id || '未定级'); };
  WB.echelonOf = (id) => { const l = WB.levelOf(id); return l ? l.echelon || '' : ''; };
  WB.symbolLabel = (id) => { const s = WB.symbolOf(id); return s ? s.label : (id || ''); };
  WB.branchLabel = (id) => { const b = WB.branchOf(id); return b ? b.label : (id || ''); };

  /* ---------- 单位规范化 ---------- */
  WB.normalizeUnit = function (u, inheritSide) {
    if (!u || typeof u !== 'object') u = {};
    if (!u.id) u.id = WB.uid('u');
    if (!u.name) u.name = '新建单位';
    if (!u.type) u.type = 'battalion';
    if (!u.symbol) u.symbol = 'infantry';
    if (!u.branch) {
      const s = WB.symbolOf(u.symbol);
      u.branch = s ? s.branch : 'army';
    }
    if (!u.side) u.side = inheritSide || 'blue';
    u.personnel = Number(u.personnel) || 0;
    u.commander = u.commander || '';
    u.garrison = u.garrison || '';
    u.readiness = u.readiness || '现役';
    u.country = u.country || '';
    if (!Array.isArray(u.equipment)) u.equipment = [];
    u.equipment.forEach((e) => {
      e.name = e.name || '';
      e.authorized = Number(e.authorized) || 0;
      e.onHand = Number(e.onHand) || 0;
    });
    if (!Array.isArray(u.custom)) u.custom = [];
    if (typeof u.notes !== 'string') u.notes = '';
    if (!u.placement || typeof u.placement !== 'object') u.placement = {};
    u.collapsed = !!u.collapsed;
    if (!Array.isArray(u.children)) u.children = [];
    u.children.forEach((c) => WB.normalizeUnit(c, u.side));
    return u;
  };

  WB.normalizeOrder = function (order) {
    order = order || {};
    if (!Array.isArray(order.forces)) order.forces = [];
    order.forces.forEach((f) => {
      if (!f.id) f.id = WB.uid('f');
      f.name = f.name || '未命名部队';
      f.country = f.country || '';
      f.side = f.side || 'blue';
      f.notes = f.notes || '';
      f.collapsed = !!f.collapsed;
      if (!Array.isArray(f.units)) f.units = [];
      f.units.forEach((u) => WB.normalizeUnit(u, f.side));
    });
    return order;
  };

  /* ---------- 编制树操作 ---------- */
  WB.tree = {
    /** 深度优先遍历：fn(unit, parent, force, depth, path) */
    walk(forces, fn) {
      forces.forEach((f) => {
        (function rec(list, parent, depth, path) {
          list.forEach((u) => {
            const p = path ? path + ' / ' + u.name : u.name;
            fn(u, parent, f, depth, p);
            rec(u.children || [], u, depth + 1, p);
          });
        })(f.units || [], null, 0, '');
      });
    },
    /** 查找单位，返回 {unit, parent, force, list, index} */
    find(id) {
      let hit = null;
      WB.state.order.forces.forEach((f) => {
        (function rec(list, parent) {
          for (let i = 0; i < list.length; i++) {
            const u = list[i];
            if (u.id === id) {
              hit = { unit: u, parent: parent, force: f, list: list, index: i };
              return;
            }
            if (u.children && u.children.length) {
              rec(u.children, u);
              if (hit) return;
            }
          }
        })(f.units || [], null);
      });
      return hit;
    },
    findForce(id) {
      return WB.state.order.forces.find((f) => f.id === id) || null;
    },
    isDescendant(parent, maybeChild) {
      if (!parent || !parent.children) return false;
      for (const c of parent.children) {
        if (c === maybeChild || WB.tree.isDescendant(c, maybeChild)) return true;
      }
      return false;
    },
    remove(id) {
      const hit = WB.tree.find(id);
      if (!hit) return null;
      hit.list.splice(hit.index, 1);
      return hit;
    },
    /** 移动到目标单位之下（targetId 为 null 时移到部队根） */
    move(id, targetId, forceId, index) {
      const hit = WB.tree.find(id);
      if (!hit) return false;
      if (targetId === id) return false;
      const target = targetId ? WB.tree.find(targetId) : null;
      if (target && WB.tree.isDescendant(hit.unit, target.unit)) return false;
      hit.list.splice(hit.index, 1);
      if (target) {
        target.unit.children = target.unit.children || [];
        const arr = target.unit.children;
        if (index == null || index >= arr.length) arr.push(hit.unit);
        else arr.splice(index, 0, hit.unit);
        target.unit.collapsed = false;
        hit.unit.side = hit.unit.side || target.unit.side;
      } else {
        const f = WB.tree.findForce(forceId) || hit.force;
        if (index == null || index >= f.units.length) f.units.push(hit.unit);
        else f.units.splice(index, 0, hit.unit);
      }
      return true;
    },
    /** 相对目标移动：mode = inside（收为下属）/ before（插到前面）/ after（插到后面） */
    moveRelative(srcId, targetId, mode) {
      const src = WB.tree.find(srcId);
      const tgt = WB.tree.find(targetId);
      if (!src || !tgt || srcId === targetId) return false;
      if (WB.tree.isDescendant(src.unit, tgt.unit)) return false;
      WB.tree.remove(srcId);
      const t2 = WB.tree.find(targetId);
      if (!t2) return false;
      if (mode === 'inside') {
        t2.unit.children = t2.unit.children || [];
        t2.unit.children.push(src.unit);
        t2.unit.collapsed = false;
      } else {
        const idx = t2.index + (mode === 'after' ? 1 : 0);
        t2.list.splice(idx, 0, src.unit);
      }
      return true;
    },
    /** 统计：本级与含下属合计 */
    stats(unit) {
      let p = Number(unit.personnel) || 0;
      let a = 0, h = 0, n = 0;
      (unit.equipment || []).forEach((e) => {
        a += Number(e.authorized) || 0;
        h += Number(e.onHand) || 0;
      });
      (unit.children || []).forEach((c) => {
        const s = WB.tree.stats(c);
        p += s.p; a += s.a; h += s.h; n += 1 + s.n;
      });
      return { p: p, a: a, h: h, n: n };
    },
    /** 汇总所有部队 */
    totals() {
      let units = 0, people = 0, equip = 0;
      WB.state.order.forces.forEach((f) => {
        WB.tree.walk([f], (u) => {
          units++;
          people += Number(u.personnel) || 0;
          (u.equipment || []).forEach((e) => { equip += Number(e.authorized) || 0; });
        });
      });
      return { units: units, people: people, equip: equip, forces: WB.state.order.forces.length };
    },
    depthOf(id) {
      const hit = WB.tree.find(id);
      if (!hit) return 0;
      let d = 0, cur = hit.parent;
      while (cur) { d++; cur = (WB.tree.find(cur.id) || {}).parent; }
      return d;
    },
  };

  /* ---------- 撤销 / 重做 ----------
   * 约定：所有修改都先改数据再调用 WB.commit()。
   * 这里用 baseline 记录「上一次提交时的状态」，提交时把 baseline 压入撤销栈，
   * 这样撤销点永远是「变更之前」的状态。
   */
  WB.history = {
    baseline: null,
    init() {
      this.baseline = JSON.stringify(WB.state.order);
      WB.state.history.length = 0;
      WB.state.future.length = 0;
    },
    push() {
      const cur = JSON.stringify(WB.state.order);
      if (this.baseline === null) { this.baseline = cur; return; }
      if (cur === this.baseline) return;
      const h = WB.state.history;
      h.push(this.baseline);
      if (h.length > 60) h.shift();
      WB.state.future.length = 0;
      this.baseline = cur;
    },
    undo() {
      const h = WB.state.history;
      if (!h.length) return false;
      WB.state.future.push(JSON.stringify(WB.state.order));
      const prev = h.pop();
      WB.state.order = JSON.parse(prev);
      this.baseline = prev;
      WB.markDirty();
      WB.emit('order:changed');
      WB.emit('panel:refresh');
      return true;
    },
    redo() {
      const fu = WB.state.future;
      if (!fu.length) return false;
      const next = fu.pop();
      WB.state.history.push(JSON.stringify(WB.state.order));
      WB.state.order = JSON.parse(next);
      this.baseline = next;
      WB.markDirty();
      WB.emit('order:changed');
      WB.emit('panel:refresh');
      return true;
    },
  };

  WB.markDirty = function (v) {
    WB.state.dirty = v !== false;
    WB.emit('dirty', WB.state.dirty);
  };

  let refreshTimer = null;
  /** 连续输入时用：立即标脏，但把整图重绘推迟到停手后，避免每敲一个字就重建全部 SVG */
  WB.commitSoon = function () {
    WB.markDirty();
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () { refreshTimer = null; WB.emit('order:changed'); }, 160);
  };
  /** 输入框失焦/提交时调用：若还有待触发的延迟重绘就立即执行，避免漏刷或重复刷 */
  WB.flushOrder = function () {
    if (!refreshTimer) return;
    clearTimeout(refreshTimer);
    refreshTimer = null;
    WB.emit('order:changed');
  };

  /** 数据变更统一入口：记录撤销点 + 标记未保存 + 广播 */
  WB.commit = function (silent) {
    if (!silent) WB.history.push();
    WB.markDirty();
    WB.emit('order:changed');
  };

  /* ---------- 提示 / 弹窗 ---------- */
  WB.toast = function (msg, kind) {
    let host = document.querySelector('.toast-host');
    if (!host) {
      host = WB.el('div', { class: 'toast-host' });
      document.body.appendChild(host);
    }
    const t = WB.el('div', { class: 'toast ' + (kind || ''), text: msg });
    host.appendChild(t);
    setTimeout(() => {
      t.style.transition = 'opacity .25s';
      t.style.opacity = '0';
      setTimeout(() => t.remove(), 260);
    }, 2600);
  };

  WB.modal = function (opts) {
    const body = WB.el('div', { class: 'modal-body' });
    if (typeof opts.body === 'string') body.innerHTML = opts.body;
    else if (opts.body) body.appendChild(opts.body);
    const foot = WB.el('div', { class: 'modal-foot' });
    const box = WB.el('div', { class: 'modal' + (opts.wide ? ' wide' : '') }, [
      WB.el('div', { class: 'modal-head' }, [
        WB.el('span', { text: opts.title || '' }),
        WB.el('span', { class: 'x', text: '✕', onclick: () => api.close() }),
      ]),
      body, foot,
    ]);
    const backdrop = WB.el('div', { class: 'modal-backdrop', onclick: (e) => { if (e.target === backdrop) api.close(); } }, box);
    (opts.buttons || [{ label: '关闭' }]).forEach((b) => {
      foot.appendChild(WB.el('button', {
        class: 'btn ' + (b.kind || ''),
        text: b.label,
        onclick: () => { if (b.onClick) { if (b.onClick(api) === false) return; } if (b.close !== false) api.close(); },
      }));
    });
    document.body.appendChild(backdrop);
    const api = { el: box, body: body, foot: foot, close() { backdrop.remove(); if (opts.onClose) opts.onClose(); } };
    return api;
  };

  WB.confirm = function (msg, okLabel) {
    return new Promise((resolve) => {
      WB.modal({
        title: '请确认',
        body: WB.el('div', { text: msg, style: { lineHeight: '1.6' } }),
        buttons: [
          { label: '取消', onClick: () => resolve(false) },
          { label: okLabel || '确定', kind: 'primary', onClick: () => resolve(true) },
        ],
        onClose: () => resolve(false),
      });
    });
  };

  WB.prompt = function (title, label, value) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (v) => { if (!settled) { settled = true; resolve(v); } };
      const input = WB.el('input', { type: 'text', value: value || '' });
      const m = WB.modal({
        title: title,
        body: WB.el('div', { class: 'field' }, [WB.el('span', { text: label || '' }), input]),
        buttons: [
          { label: '取消', onClick: () => done(null) },
          { label: '确定', kind: 'primary', onClick: () => done(input.value.trim() || null) },
        ],
        onClose: () => done(null),
      });
      setTimeout(() => { input.focus(); input.select(); }, 30);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { done(input.value.trim() || null); m.close(); }
        if (e.key === 'Escape') { done(null); m.close(); }
      });
    });
  };
})();

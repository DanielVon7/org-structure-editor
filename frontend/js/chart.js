/* 架构图渲染与交互：平移缩放、点选、展开折叠、拖拽改隶属、自由摆放 */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const SVGNS = 'http://www.w3.org/2000/svg';
  const PAD = WB.card.pad, HEAD_H = WB.card.headH, NAME_LH = WB.card.nameLH;
  const DRAG_THRESHOLD = 3;

  function Chart(host) {
    this.wrap = WB.el('div', { class: 'chart-wrap' });
    host.appendChild(this.wrap);
    this.svg = WB.svgEl('svg', { xmlns: SVGNS });
    this.vp = WB.svgEl('g', { class: 'viewport' });
    this.gEdges = WB.svgEl('g', { class: 'edges' });
    this.gNodes = WB.svgEl('g', { class: 'nodes' });
    this.gOverlay = WB.svgEl('g', { class: 'overlay' });
    this.vp.appendChild(this.gEdges);
    this.vp.appendChild(this.gNodes);
    this.vp.appendChild(this.gOverlay);
    this.svg.appendChild(this.vp);
    this.wrap.appendChild(this.svg);
    this.hint = WB.el('div', { class: 'chart-hint' });
    this.wrap.appendChild(this.hint);
    this.ghost = WB.el('div', { class: 'drag-ghost' });
    this.wrap.appendChild(this.ghost);
    this.scale = 1; this.tx = 0; this.ty = 0;
    this.layout = null;
    this.nodeEls = {};
    this.edgeEls = {};
    this.dropEl = null;
    this.indicator = null;
    this.autoPan = { vx: 0, vy: 0, raf: 0 };
    this.userMoved = false;
    this.bind();
    this.updateHint();
  }

  Chart.prototype.updateHint = function () {
    const m = WB.state.freeMode || 'off';
    const mode = (this.layout && this.layout.mode) || WB.state.layout || 'down';
    const axis = mode === 'down' ? '左/右沿' : '上/下沿';
    this.hint.textContent = m === 'off'
      ? '滚轮缩放 · 拖空白平移 · 单击选中 · 点 +/− 折叠 · 拖卡片改隶属（' + axis + '=插到前/后，中间=收为下属）'
      : '自由摆放：拖卡片即可移动（下属跟随，按住 Alt 只动这一个）；按住 Shift 拖动 = 改隶属';
  };

  /* ================= 指针交互 ================= */
  Chart.prototype.bind = function () {
    const self = this;
    const svg = this.svg;
    let st = null;

    svg.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      const twist = e.target.closest ? e.target.closest('.twist-btn') : null;
      if (twist) { self.toggle(twist.getAttribute('data-id')); return; }
      const card = e.target.closest ? e.target.closest('.node-card') : null;
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (card) {
        const id = card.getAttribute('data-id');
        const node = self.layout ? self.layout.byId[id] : null;
        const free = WB.layout.canMoveFree(node) && !e.shiftKey;
        st = {
          type: free ? 'move' : 'reparent', id: id, node: node, el: card,
          x0: e.clientX, y0: e.clientY, moved: false, alt: e.altKey,
        };
      } else {
        st = { type: 'pan', x0: e.clientX, y0: e.clientY, tx: self.tx, ty: self.ty };
        self.wrap.classList.add('panning');
      }
    });

    svg.addEventListener('pointermove', function (e) {
      if (!st) return;
      const dx = e.clientX - st.x0, dy = e.clientY - st.y0;

      if (st.type === 'pan') {
        self.tx = st.tx + dx; self.ty = st.ty + dy; self.applyTransform();
        if (Math.abs(dx) + Math.abs(dy) > 2) self.userMoved = true;
        return;
      }

      if (!st.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
        if (st.type === 'reparent' && (st.id === '__root__' || st.id.indexOf('force:') === 0)) return;
        st.moved = true;
        st.el.classList.add('dragging');
        if (st.type === 'reparent') self.showGhost(st.node || { name: st.id, side: 'blue' }, e);
      }
      if (!st.moved) return;

      if (st.type === 'move') {
        const base = (st.node && st.node.canvasRef) || { dx: 0, dy: 0 };
        const ov = {};
        ov[st.id] = {
          dx: (base.dx || 0) + dx / self.scale,
          dy: (base.dy || 0) + dy / self.scale,
          self: !!e.altKey,
        };
        self.paintPositions(ov);
        return;
      }

      /* 改隶属：更新幽灵卡片、落点与指示线 */
      self.moveGhost(e);
      self.updateAutoPan(e);
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const t = under && under.closest ? under.closest('.node-card') : null;
      const tid = t ? t.getAttribute('data-id') : null;
      if (self.dropEl && self.dropEl !== t) self.dropEl.classList.remove('drop-target');
      self.dropEl = null;
      self.hideIndicator();
      if (t && tid !== st.id && tid !== '__root__') {
        const zone = self.zoneOf(t, tid, e);
        if (zone === 'inside') {
          self.dropEl = t;
          t.classList.add('drop-target');
        } else {
          self.showIndicator(self.layout.byId[tid], zone);
        }
        st.targetId = tid;
        st.zone = zone;
      } else {
        st.targetId = null;
      }
    });

    function end(e) {
      if (!st) return;
      const s = st; st = null;
      self.wrap.classList.remove('panning');
      self.stopAutoPan();
      if (s.type === 'pan') return;
      s.el.classList.remove('dragging');
      if (s.type === 'move') {
        if (s.moved) self.commitMove(s, e);
        else self.select(s.id);
        return;
      }
      self.hideGhost();
      if (self.dropEl) { self.dropEl.classList.remove('drop-target'); self.dropEl = null; }
      self.hideIndicator();
      if (s.moved && s.targetId) self.applyDrop(s.id, s.targetId, s.zone);
      else if (!s.moved) self.select(s.id);
    }
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', function () {
      st = null;
      self.wrap.classList.remove('panning');
      self.stopAutoPan();
      self.hideGhost();
      self.hideIndicator();
      if (self.dropEl) { self.dropEl.classList.remove('drop-target'); self.dropEl = null; }
    });

    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.12 : 1 / 1.12);
    }, { passive: false });

    svg.addEventListener('dblclick', function (e) {
      if (e.target.closest && e.target.closest('.twist-btn')) return;   // 折叠钮由单击处理
      const card = e.target.closest ? e.target.closest('.node-card') : null;
      if (card) self.toggle(card.getAttribute('data-id'));
    });
  };

  /* ---------- 幽灵卡片 ---------- */
  Chart.prototype.showGhost = function (node, e) {
    const unit = node.unit || { symbol: node.symbol || 'hq', side: node.side, type: '', name: node.name };
    this.ghost.innerHTML = WB.symbols.svg(unit, { width: 30, height: 22, showEchelon: false }) +
      '<span>' + WB.esc(node.name || '') + '</span>';
    this.ghost.style.display = 'flex';
    this.moveGhost(e);
  };
  Chart.prototype.moveGhost = function (e) {
    const r = this.wrap.getBoundingClientRect();
    this.ghost.style.transform = 'translate(' + (e.clientX - r.left + 14) + 'px,' + (e.clientY - r.top + 12) + 'px)';
  };
  Chart.prototype.hideGhost = function () { this.ghost.style.display = 'none'; };

  /* ---------- 落点区域与指示线 ---------- */
  Chart.prototype.zoneOf = function (targetEl, tid, e) {
    if (tid.indexOf('force:') === 0) return 'inside';
    const r = targetEl.getBoundingClientRect();
    const ratio = this.layout.mode === 'down'
      ? (e.clientX - r.left) / r.width
      : (e.clientY - r.top) / r.height;
    return ratio < 0.28 ? 'before' : ratio > 0.72 ? 'after' : 'inside';
  };

  Chart.prototype.showIndicator = function (node, zone) {
    if (!node) return;
    this.hideIndicator();
    let x1, y1, x2, y2;
    if (this.layout.mode === 'down') {
      const x = zone === 'before' ? node.x - 9 : node.x + node.w + 9;
      x1 = x2 = x; y1 = node.y - 4; y2 = node.y + node.h + 4;
    } else {
      const y = zone === 'before' ? node.y - 9 : node.y + node.h + 9;
      y1 = y2 = y; x1 = node.x - 4; x2 = node.x + node.w + 4;
    }
    this.indicator = WB.svgEl('line', { class: 'drop-line', x1: x1, y1: y1, x2: x2, y2: y2 });
    this.gOverlay.appendChild(this.indicator);
  };
  Chart.prototype.hideIndicator = function () {
    if (this.indicator) { this.indicator.remove(); this.indicator = null; }
  };

  /* ---------- 拖到边缘自动平移 ---------- */
  Chart.prototype.updateAutoPan = function (e) {
    const r = this.wrap.getBoundingClientRect();
    const m = 70;
    let vx = 0, vy = 0;
    if (e.clientX - r.left < m) vx = -Math.min(1, 1 - (e.clientX - r.left) / m) * 16;
    else if (r.right - e.clientX < m) vx = Math.min(1, 1 - (r.right - e.clientX) / m) * 16;
    if (e.clientY - r.top < m) vy = -Math.min(1, 1 - (e.clientY - r.top) / m) * 16;
    else if (r.bottom - e.clientY < m) vy = Math.min(1, 1 - (r.bottom - e.clientY) / m) * 16;
    this.autoPan.vx = vx; this.autoPan.vy = vy;
    if ((vx || vy) && !this.autoPan.raf) {
      const step = () => {
        if (!this.autoPan.vx && !this.autoPan.vy) { this.autoPan.raf = 0; return; }
        this.tx += this.autoPan.vx; this.ty += this.autoPan.vy;
        this.applyTransform();
        this.autoPan.raf = requestAnimationFrame(step);
      };
      this.autoPan.raf = requestAnimationFrame(step);
    }
  };
  Chart.prototype.stopAutoPan = function () {
    this.autoPan.vx = 0; this.autoPan.vy = 0;
    if (this.autoPan.raf) { cancelAnimationFrame(this.autoPan.raf); this.autoPan.raf = 0; }
  };

  /* ================= 数据操作 ================= */
  Chart.prototype.select = function (id) {
    WB.state.selectedId = id;
    WB.emit('select', id);
  };

  Chart.prototype.toggle = function (id) {
    if (id === '__root__') return;
    if (id.indexOf('force:') === 0) {
      const f = WB.tree.findForce(id.slice(6));
      if (f) f.collapsed = !f.collapsed;
    } else {
      const hit = WB.tree.find(id);
      if (hit) hit.unit.collapsed = !hit.unit.collapsed;
    }
    WB.commit();
  };

  Chart.prototype.applyDrop = function (srcId, targetId, zone) {
    if (WB.state.readonly) { WB.toast('离线查看模式不能修改编制', 'err'); return; }
    let ok = false;
    if (targetId.indexOf('force:') === 0) {
      ok = WB.tree.move(srcId, null, targetId.slice(6));
    } else {
      ok = WB.tree.moveRelative(srcId, targetId, zone || 'inside');
    }
    if (ok) {
      WB.commit();
      WB.state.selectedId = srcId;
      WB.emit('select', srcId);
      WB.toast(zone === 'inside' ? '已改为该单位的下属' : (zone === 'before' ? '已插到前面' : '已插到后面'), 'ok');
    } else {
      WB.toast('不能移动到自己或自己的下属单位中', 'err');
    }
  };

  /** 自由摆放结束：把偏移写回数据 */
  Chart.prototype.commitMove = function (st, e) {
    if (WB.state.readonly) { this.render(true); return; }
    const node = st.node;
    if (!node) return;
    const target = node.isForce ? node.force : node.unit;
    if (!target) return;
    const base = target.canvas || { dx: 0, dy: 0 };
    const dx = Math.round(((base.dx || 0) + (e.clientX - st.x0) / this.scale) * 10) / 10;
    const dy = Math.round(((base.dy || 0) + (e.clientY - st.y0) / this.scale) * 10) / 10;
    if (!dx && !dy) {
      delete target.canvas;
    } else {
      target.canvas = { dx: dx, dy: dy };
      if (e.altKey) target.canvas.self = true;
    }
    WB.commit();
    this.render(true);
  };

  /** 一键规整：清掉自由偏移，恢复自动布局。scopeId 为空表示全部 */
  Chart.prototype.tidy = function (scopeId) {
    let changed = false;
    const clear = function (o) { if (o && o.canvas) { delete o.canvas; changed = true; } };
    if (scopeId && scopeId.indexOf('force:') !== 0) {
      const hit = WB.tree.find(scopeId);
      if (hit) {
        (function rec(u) { clear(u); (u.children || []).forEach(rec); })(hit.unit);
      }
    } else {
      const f = scopeId ? WB.tree.findForce(scopeId.slice(6)) : null;
      (f ? [f] : WB.state.order.forces).forEach(function (force) {
        clear(force);
        WB.tree.walk([force], function (u) { clear(u); });
      });
    }
    if (changed) {
      WB.commit();
      WB.toast('已规整为自动布局', 'ok');
    } else {
      WB.toast('没有需要规整的单位');
    }
  };

  /* ================= 视图 ================= */
  Chart.prototype.applyTransform = function () {
    this.vp.setAttribute('transform', 'translate(' + this.tx + ',' + this.ty + ') scale(' + this.scale + ')');
  };

  Chart.prototype.zoomAt = function (cx, cy, f) {
    const r = this.svg.getBoundingClientRect();
    const px = cx - r.left, py = cy - r.top;
    const ns = Math.min(3, Math.max(0.1, this.scale * f));
    const k = ns / this.scale;
    this.tx = px - (px - this.tx) * k;
    this.ty = py - (py - this.ty) * k;
    this.scale = ns;
    this.userMoved = true;
    this.applyTransform();
  };

  Chart.prototype.zoomBy = function (f) {
    const r = this.svg.getBoundingClientRect();
    this.zoomAt(r.left + r.width / 2, r.top + r.height / 2, f);
  };

  Chart.prototype.fit = function (readable) {
    if (!this.layout) return;
    this.userMoved = false;
    const b = this.layout.bounds;
    const r = this.wrap.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const pad = 56;
    const s = Math.min((r.width - pad * 2) / Math.max(1, b.w), (r.height - pad * 2) / Math.max(1, b.h), 1.5);
    this.scale = Math.max(0.1, s);
    if (readable && this.scale < 0.8) {
      /* 编制太宽时，优先保证卡片可读：放大到可读比例并定位到焦点单位，其余靠拖动查看 */
      this.scale = 0.8;
      const sel = WB.state.selectedId && this.layout.byId[WB.state.selectedId];
      const focus = sel || this.layout.nodes.filter(function (n) { return !n.parentId; })[0] || this.layout.nodes[0];
      this.tx = r.width / 2 - (focus.x + focus.w / 2) * this.scale;
      this.ty = Math.min(60, r.height / 2 - (focus.y + focus.h / 2) * this.scale);
    } else {
      this.tx = (r.width - b.w * this.scale) / 2 - b.minX * this.scale;
      this.ty = (r.height - b.h * this.scale) / 2 - b.minY * this.scale;
    }
    this.applyTransform();
  };

  /* ================= 渲染 ================= */
  Chart.prototype.nodeEl = function (n) {
    const c = n.card;
    const sel = WB.state.selectedId === n.id;
    const g = WB.svgEl('g', {
      class: 'node-card' + (sel ? ' selected' : '') + (n.free ? ' free' : ''),
      'data-id': n.id,
      transform: 'translate(' + n.x + ',' + n.y + ')',
    });
    g.appendChild(WB.svgEl('rect', { class: 'card-bg', width: c.w, height: c.h, rx: 8 }));
    g.appendChild(WB.svgEl('rect', {
      class: 'side-strip', x: 0, y: 0, width: 5, height: c.h, rx: 2.5,
      fill: WB.symbols.sideColorVar(n.side),
    }));
    let tx = PAD + 2;
    if (WB.state.showSymbol) {
      const symUnit = n.unit || { symbol: n.symbol || 'hq', side: n.side, type: '', name: n.name };
      g.appendChild(WB.svgEl('g', {
        transform: 'translate(26,' + (PAD + HEAD_H / 2 + 2) + ') scale(0.42)',
        html: WB.symbols.group(symUnit, { showEchelon: false, showName: false }),
      }));
      tx = 50;
    }
    g.appendChild(WB.svgEl('text', {
      class: 't-type', x: tx, y: PAD + 14,
      text: c.typeText + (c.echelon ? ' · ' + c.echelon : ''),
    }));
    const y0 = PAD + HEAD_H + 3;
    c.nameLines.forEach(function (line, i) {
      g.appendChild(WB.svgEl('text', { class: 't-name', x: PAD + 2, y: y0 + 13 + i * NAME_LH, text: line }));
    });
    const metaY = y0 + c.nameLines.length * NAME_LH + 2 + 11;
    g.appendChild(WB.svgEl('text', { class: 't-meta', x: PAD + 2, y: metaY, text: c.metaText }));
    if (c.equipText) {
      g.appendChild(WB.svgEl('text', { class: 't-equip', x: PAD + 2, y: metaY + WB.card.equipH - 2, text: c.equipText }));
    }
    if (n.free) {
      g.appendChild(WB.svgEl('circle', { class: 'free-pin', cx: c.w - 11, cy: 11, r: 4 }));
    }
    if (n.hasChildren && !n.isRoot) {
      const label = n.collapsed ? '+' + n.hiddenCount : '−';
      const bw = Math.max(20, label.length * 8 + 12);
      let bx, by;
      if (n.mode === 'down') { bx = c.w / 2 - bw / 2; by = c.h + 8; }
      else if (n.mode === 'right') { bx = c.w + 10; by = c.h / 2 - 9; }
      else { const dir = n.dir || 1; bx = dir > 0 ? c.w + 10 : -10 - bw; by = c.h / 2 - 9; }
      g.appendChild(WB.svgEl('g', {
        class: 'twist-btn', 'data-id': n.id, transform: 'translate(' + bx + ',' + by + ')',
      }, [
        WB.svgEl('rect', { class: 'twist-bg', width: bw, height: 18, rx: 9 }),
        WB.svgEl('text', { x: bw / 2, y: 9, text: label }),
      ]));
    }
    return g;
  };

  Chart.prototype.render = function (keepView) {
    const L = WB.layout.build(WB.state.order.forces, {
      mode: WB.state.layout,
      projectName: (WB.state.project && WB.state.project.name) || '全部部队',
    });
    this.layout = L;
    this.gEdges.innerHTML = '';
    this.gNodes.innerHTML = '';
    this.gOverlay.innerHTML = '';
    this.nodeEls = {};
    this.edgeEls = {};
    const self = this;
    L.edges.forEach(function (e) {
      const el = WB.svgEl('path', { class: 'edge', d: e.d });
      self.edgeEls[e.to] = el;
      self.gEdges.appendChild(el);
    });
    L.nodes.forEach(function (n) {
      const el = self.nodeEl(n);
      self.nodeEls[n.id] = el;
      self.gNodes.appendChild(el);
    });
    this.indicator = null;
    this.updateHint();
    if (!keepView) this.fit(true); else this.applyTransform();
    WB.emit('chart:rendered', L);
  };

  /** 拖拽过程中按临时偏移重算位置（不重建 DOM） */
  Chart.prototype.paintPositions = function (override) {
    const L = this.layout;
    if (!L) return;
    WB.layout.applyOffsets(L, override);
    const self = this;
    L.nodes.forEach(function (n) {
      const el = self.nodeEls[n.id];
      if (el) el.setAttribute('transform', 'translate(' + n.x + ',' + n.y + ')');
    });
    L.edges.forEach(function (e) {
      const el = self.edgeEls[e.to];
      if (el) el.setAttribute('d', e.d);
    });
  };

  Chart.prototype.markSelected = function () {
    const id = WB.state.selectedId;
    Array.prototype.forEach.call(this.gNodes.children, function (g) {
      g.classList.toggle('selected', g.getAttribute('data-id') === id);
    });
  };

  /** 展开/折叠到指定层级（0 = 只看部队根） */
  Chart.prototype.collapseToLevel = function (level) {
    WB.tree.walk(WB.state.order.forces, function (u, parent, f, depth) {
      u.collapsed = depth >= level - 1;
    });
    WB.state.order.forces.forEach(function (f) { f.collapsed = false; });
    WB.commit();
  };
  Chart.prototype.expandAll = function () {
    WB.tree.walk(WB.state.order.forces, function (u) { u.collapsed = false; });
    WB.state.order.forces.forEach(function (f) { f.collapsed = false; });
    WB.commit();
  };
  Chart.prototype.collapseAll = function () {
    WB.tree.walk(WB.state.order.forces, function (u, parent) { u.collapsed = !!parent; });
    WB.state.order.forces.forEach(function (f) { f.collapsed = false; });
    WB.commit();
  };

  /** 定位到某个单位（自动展开其祖先并居中） */
  Chart.prototype.focus = function (id) {
    const hit = WB.tree.find(id);
    if (hit) {
      let cur = hit.parent;
      while (cur) {
        cur.collapsed = false;
        const h2 = WB.tree.find(cur.id);
        cur = h2 ? h2.parent : null;
      }
      hit.force.collapsed = false;
      this.render(true);
    }
    const n = this.layout && this.layout.byId[id];
    if (!n) return;
    const r = this.wrap.getBoundingClientRect();
    this.tx = r.width / 2 - (n.x + n.w / 2) * this.scale;
    this.ty = r.height / 2 - (n.y + n.h / 2) * this.scale;
    this.userMoved = true;
    this.applyTransform();
  };

  WB.chart = {
    create: function (host) { return new Chart(host); },
    Chart: Chart,
  };
})();

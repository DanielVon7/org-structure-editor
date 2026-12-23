/* 左侧大纲树：浏览、选择、指针拖拽调整隶属与顺序 */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const DRAG_THRESHOLD = 3;

  function Outline(host) {
    this.host = host;
    this.root = WB.el('div', { class: 'outline' });
    host.appendChild(this.root);
    this.ghost = WB.el('div', { class: 'drag-ghost' });
    this.indicator = WB.el('div', { class: 'drop-indicator' });
    this.ghost.style.display = 'none';
    this.indicator.style.display = 'none';
    host.appendChild(this.ghost);
    host.appendChild(this.indicator);
    this.scroll = { v: 0, raf: 0 };
    this.justDragged = false;
    this.bind();
  }

  Outline.prototype.bind = function () {
    const self = this;
    let st = null;

    this.root.addEventListener('click', function (e) {
      if (self.justDragged) { self.justDragged = false; return; }
      const tw = e.target.closest('.o-twist');
      const row = e.target.closest('.o-row');
      const head = e.target.closest('.o-force-head');
      if (tw && row) {
        e.stopPropagation();
        const hit = WB.tree.find(row.getAttribute('data-id'));
        if (hit) { hit.unit.collapsed = !hit.unit.collapsed; WB.commit(); }
        return;
      }
      if (tw && head) {
        e.stopPropagation();
        const f = WB.tree.findForce(head.getAttribute('data-force'));
        if (f) { f.collapsed = !f.collapsed; WB.commit(); }
        return;
      }
      if (row) { WB.state.selectedId = row.getAttribute('data-id'); WB.emit('select', WB.state.selectedId); return; }
      if (head) { WB.state.selectedId = 'force:' + head.getAttribute('data-force'); WB.emit('select', WB.state.selectedId); }
    });

    this.root.addEventListener('dblclick', function (e) {
      const row = e.target.closest('.o-row');
      if (row && WB.chartInstance) {
        WB.emit('view', 'chart');
        WB.chartInstance.focus(row.getAttribute('data-id'));
      }
    });

    /* ---------- 指针拖拽 ---------- */
    this.root.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      if (e.target.closest('.o-twist')) return;
      const row = e.target.closest('.o-row');
      const head = e.target.closest('.o-force-head');
      const el = row || head;
      if (!el) return;
      if (WB.state.readonly) return;   // 离线查看：可点选/展开，不能拖动改隶属
      st = {
        el: el, row: !!row,
        id: row ? row.getAttribute('data-id') : null,
        forceId: head ? head.getAttribute('data-force') : null,
        x0: e.clientX, y0: e.clientY, moved: false, target: null,
      };
      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
    });

    function onMove(e) {
      if (!st) return;
      if (!st.moved) {
        if (Math.hypot(e.clientX - st.x0, e.clientY - st.y0) < DRAG_THRESHOLD) return;
        st.moved = true;
        st.el.classList.add('dragging');
        self.showGhost(st, e);
      }
      self.moveGhost(e);
      self.updateAutoScroll(e);
      self.updateTarget(st, e);
    }

    function onUp() {
      if (!st) return;
      const s = st;
      st = null;
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      self.stopAutoScroll();
      self.hideGhost();
      self.clearTarget();
      s.el.classList.remove('dragging');
      if (!s.moved) return;
      self.justDragged = true;
      setTimeout(function () { self.justDragged = false; }, 120);
      if (!s.target) return;
      if (s.target.type === 'force') {
        if (WB.state.readonly) { WB.toast('离线查看模式不能修改编制', 'err'); return; }
        if (WB.tree.move(s.id, null, s.target.forceId)) {
          WB.state.selectedId = s.id;
          WB.commit();
          WB.emit('select', s.id);
          WB.toast('已移到部队根节点', 'ok');
        }
      } else {
        self.moveTo(s.id, s.target.id, s.target.zone);
      }
    }
  };

  /* ---------- 幽灵卡片 / 指示线 ---------- */
  Outline.prototype.showGhost = function (st, e) {
    const unit = st.row ? WB.tree.find(st.id).unit : null;
    const name = unit ? unit.name : (WB.tree.findForce(st.forceId) || {}).name || '';
    const sym = unit
      ? WB.symbols.svg(unit, { width: 26, height: 18, showEchelon: false })
      : WB.symbols.svg({ symbol: '__force__', side: 'blue', type: '', name: name }, { width: 26, height: 18, showEchelon: false });
    this.ghost.innerHTML = sym + '<span>' + WB.esc(name) + '</span>';
    this.ghost.style.display = 'flex';
    this.moveGhost(e);
  };
  Outline.prototype.moveGhost = function (e) {
    const r = this.host.getBoundingClientRect();
    this.ghost.style.transform = 'translate(' + (e.clientX - r.left + this.host.scrollLeft + 14) + 'px,' +
      (e.clientY - r.top + this.host.scrollTop + 10) + 'px)';
  };
  Outline.prototype.hideGhost = function () { this.ghost.style.display = 'none'; };

  Outline.prototype.clearTarget = function () {
    if (this._inside) { this._inside.classList.remove('drop-inside'); this._inside = null; }
    this.indicator.style.display = 'none';
  };

  Outline.prototype.updateTarget = function (st, e) {
    this.clearTarget();
    st.target = null;
    const under = document.elementFromPoint(e.clientX, e.clientY);
    if (!under || !under.closest) return;
    const row = under.closest('.o-row');
    const head = under.closest('.o-force-head');
    if (head) {
      if (st.row) {
        this._inside = head;
        head.classList.add('drop-inside');
        st.target = { type: 'force', forceId: head.getAttribute('data-force') };
      }
      return;
    }
    if (!row || !st.row) return;
    const tid = row.getAttribute('data-id');
    if (tid === st.id) return;
    const r = row.getBoundingClientRect();
    const ratio = (e.clientY - r.top) / r.height;
    const zone = ratio < 0.28 ? 'before' : ratio > 0.72 ? 'after' : 'inside';
    if (zone === 'inside') {
      this._inside = row;
      row.classList.add('drop-inside');
    } else {
      const hr = this.host.getBoundingClientRect();
      const y = (zone === 'before' ? r.top : r.bottom) - hr.top + this.host.scrollTop - 1;
      this.indicator.style.left = (r.left - hr.left + this.host.scrollLeft) + 'px';
      this.indicator.style.width = r.width + 'px';
      this.indicator.style.top = y + 'px';
      this.indicator.style.display = 'block';
    }
    st.target = { type: 'unit', id: tid, zone: zone };
  };

  /* ---------- 拖到上下边缘自动滚动 ---------- */
  Outline.prototype.updateAutoScroll = function (e) {
    const r = this.host.getBoundingClientRect();
    const m = 46;
    let v = 0;
    if (e.clientY - r.top < m) v = -Math.min(1, 1 - (e.clientY - r.top) / m) * 12;
    else if (r.bottom - e.clientY < m) v = Math.min(1, 1 - (r.bottom - e.clientY) / m) * 12;
    this.scroll.v = v;
    if (v && !this.scroll.raf) {
      const step = () => {
        if (!this.scroll.v) { this.scroll.raf = 0; return; }
        this.host.scrollTop += this.scroll.v;
        this.scroll.raf = requestAnimationFrame(step);
      };
      this.scroll.raf = requestAnimationFrame(step);
    }
  };
  Outline.prototype.stopAutoScroll = function () {
    this.scroll.v = 0;
    if (this.scroll.raf) { cancelAnimationFrame(this.scroll.raf); this.scroll.raf = 0; }
  };

  Outline.prototype.moveTo = function (srcId, targetId, mode) {
    if (WB.state.readonly) { WB.toast('离线查看模式不能修改编制', 'err'); return; }
    const ok = WB.tree.moveRelative(srcId, targetId, mode);
    if (!ok) {
      WB.toast('不能移动到自己的下属单位中', 'err');
      return;
    }
    WB.state.selectedId = srcId;
    WB.commit();
    WB.emit('select', srcId);
    WB.toast(mode === 'inside' ? '已改为该单位的下属' : (mode === 'before' ? '已插到前面' : '已插到后面'), 'ok');
  };

  /* ---------- 渲染 ---------- */
  Outline.prototype.rowEl = function (u, depth) {
    const hasKids = (u.children || []).length > 0;
    const row = WB.el('div', {
      class: 'o-row' + (WB.state.selectedId === u.id ? ' selected' : ''),
      'data-id': u.id,
      style: { paddingLeft: (8 + depth * 14) + 'px' },
      title: u.name,
    }, [
      WB.el('span', { class: 'o-twist', text: hasKids ? (u.collapsed ? '▶' : '▼') : '' }),
      WB.el('span', { class: 'o-sym', html: WB.symbols.svg(u, { width: 22, height: 16, showEchelon: false }) }),
      WB.el('span', { class: 'o-nm', text: u.name }),
      WB.el('span', { class: 'o-meta', text: u.personnel ? WB.fmtNum(u.personnel) : '' }),
    ]);
    if (u.canvas && (u.canvas.dx || u.canvas.dy)) {
      row.appendChild(WB.el('span', { class: 'o-meta', text: '✥', title: '已在画布上自由摆放' }));
    }
    if (u.placement && Object.keys(u.placement).length) {
      row.appendChild(WB.el('span', { class: 'o-meta', text: '📍', title: '已标绘在地图上' }));
    }
    return row;
  };

  Outline.prototype.render = function () {
    const self = this;
    this.root.innerHTML = '';
    const forces = WB.state.order.forces;
    if (!forces.length) {
      this.root.appendChild(WB.el('div', {
        class: 'empty-state', style: { position: 'static', padding: '30px 16px' },
        text: '还没有部队。点上方「导入模板」或「新建部队」开始。',
      }));
      return;
    }
    forces.forEach(function (f) {
      const box = WB.el('div', { class: 'o-force' });
      const head = WB.el('div', {
        class: 'o-force-head' + (WB.state.selectedId === 'force:' + f.id ? ' selected' : ''),
        'data-force': f.id,
      }, [
        WB.el('span', { class: 'o-twist', text: f.collapsed ? '▶' : '▼' }),
        WB.el('span', { class: 'o-side-bar', style: { background: WB.symbols.sideColorVar(f.side) } }),
        WB.el('span', { class: 'nm', text: f.name }),
        WB.el('span', { class: 'o-meta', text: countUnits(f.units) + ' 单位' }),
      ]);
      box.appendChild(head);
      if (!f.collapsed) {
        (function rec(list, depth) {
          list.forEach(function (u) {
            box.appendChild(self.rowEl(u, depth));
            if (!u.collapsed && u.children && u.children.length) rec(u.children, depth + 1);
          });
        })(f.units || [], 0);
      }
      self.root.appendChild(box);
    });
  };

  Outline.prototype.scrollTo = function (id) {
    const el = this.root.querySelector('[data-id="' + id + '"]') ||
      this.root.querySelector('[data-force="' + (id.indexOf('force:') === 0 ? id.slice(6) : '') + '"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  };

  function countUnits(list) {
    let n = 0;
    (list || []).forEach(function (u) { n += 1 + countUnits(u.children); });
    return n;
  }

  WB.outline = { create: function (host) { return new Outline(host); } };
})();

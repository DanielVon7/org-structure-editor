/* 架构图布局引擎：支持 纵向(down) / 横向(right) / 脑图(mind) 三种布局 */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});

  const CARD_W = 236;
  const PAD = 9;
  const HEAD_H = 22;
  const NAME_LH = 17;
  const META_H = 16;
  const EQUIP_H = 15;
  const FONT = '"Microsoft YaHei","PingFang SC",sans-serif';

  const GAP = 16;        // 兄弟节点间距
  const VGAP = 46;       // 纵向层级间距
  const HGAP = 56;       // 横向层级间距
  const BLOCK_GAP = 44;  // 多支部队之间的间距

  /* ---------------- 卡片内容与尺寸 ---------------- */
  WB.card = {
    width: CARD_W,
    pad: PAD,
    headH: HEAD_H,
    nameLH: NAME_LH,
    metaH: META_H,
    equipH: EQUIP_H,
    build(unit, opts) {
      opts = opts || {};
      const isForce = !!unit.isForce;
      const isRoot = !!unit.isRoot;
      const stats = unit.isRoot
        ? (function () {
            let p = 0, a = 0, h = 0, n = 0;
            (unit.children || []).forEach((c) => {
              const s = WB.tree.stats(c);
              p += s.p; a += s.a; h += s.h; n += 1 + s.n;
            });
            return { p: p, a: a, h: h, n: n };
          })()
        : WB.tree.stats(unit);

      const nameFont = '600 13px ' + FONT;
      const nameLines = WB.wrapText(unit.name || '未命名', CARD_W - PAD * 2, nameFont, 2);

      let typeText;
      if (isRoot) typeText = '项目';
      else if (isForce) typeText = '部队';
      else typeText = WB.levelLabel(unit.type);

      const parts = [];
      if (!isForce && !isRoot) {
        parts.push((stats.n ? '总人数 ' : '人数 ') + WB.fmtNum(stats.p));
      } else {
        parts.push('总人数 ' + WB.fmtNum(stats.p));
      }
      if (stats.a) parts.push('装备 ' + WB.fmtNum(stats.a));
      if (stats.n) parts.push('下属 ' + stats.n);
      const metaText = parts.join(' · ');

      let equipText = '';
      const eq = unit.equipment || [];
      if (eq.length) {
        const segs = eq.slice(0, 4).map((e) => e.name + (e.authorized ? ' ×' + e.authorized : ''));
        let text = segs.join(' · ');
        const f = '10.5px ' + FONT;
        if (WB.measure(text, f) > CARD_W - PAD * 2) {
          while (text.length > 2 && WB.measure(text + '…', f) > CARD_W - PAD * 2) text = text.slice(0, -1);
          text += '…';
        }
        equipText = text;
      }

      const h = PAD + HEAD_H + 3 + nameLines.length * NAME_LH + 2 + META_H + (equipText ? EQUIP_H : 0) + PAD;
      return {
        w: CARD_W, h: h,
        nameLines: nameLines, typeText: typeText, metaText: metaText, equipText: equipText,
        echelon: isForce || isRoot ? '' : WB.echelonOf(unit.type),
      };
    },
  };

  /* ---------------- 虚拟树构造 ---------------- */
  function forceNode(f) {
    return {
      id: 'force:' + f.id, isForce: true, forceRef: f, unit: null,
      name: f.name, type: '__force__', symbol: '__force__', side: f.side || 'blue',
      country: f.country || '', equipment: [], children: f.units || [], collapsed: !!f.collapsed,
    };
  }
  function kidsOf(u) {
    return u.collapsed ? [] : (u.children || []);
  }
  function countDesc(u) {
    let n = 0;
    (u.children || []).forEach((c) => { n += 1 + countDesc(c); });
    return n;
  }

  /* ---------------- 主入口 ---------------- */
  WB.layout = {
    GAP: GAP, VGAP: VGAP, HGAP: HGAP,
    build(forces, opts) {
      opts = opts || {};
      const mode = opts.mode || 'down';
      const nodes = [];
      const byId = {};

      const forceNodes = (forces || []).map(forceNode);
      let roots;
      if (mode === 'mind') {
        roots = [{
          id: '__root__', isRoot: true, isForce: false, unit: null,
          name: opts.projectName || '全部部队', type: '__root__', symbol: 'hq', side: 'blue',
          equipment: [], children: forceNodes, collapsed: false,
        }];
      } else {
        roots = forceNodes;
      }

      function pushNode(u, x, y, card, depth, parentId, dir) {
        const total = (u.children || []).length;
        const realUnit = (u.isForce || u.isRoot) ? null : (u.unit || u);
        const node = {
          id: u.id, unit: realUnit, force: u.forceRef || (parentId ? (byId[parentId] || {}).force : null),
          isForce: !!u.isForce, isRoot: !!u.isRoot,
          name: u.name, side: u.side, symbol: u.symbol, type: u.type,
          x: x, y: y, bx: x, by: y, w: card.w, h: card.h, card: card, depth: depth, parentId: parentId,
          hasChildren: total > 0, collapsed: !!u.collapsed, hiddenCount: u.collapsed ? countDesc(u) : 0,
          dir: dir || 0, mode: mode,
          canvasRef: (realUnit && realUnit.canvas) || (u.forceRef && u.forceRef.canvas) || null,
          free: false,
        };
        if (u.isForce) node.force = u.forceRef;
        nodes.push(node);
        byId[u.id] = node;
        u._nx = x; u._ny = y;
        return node;
      }

      /* --- 尺寸测量 --- */
      function measure(u, horizontal) {
        u._card = WB.card.build(u, opts);
        const kids = kidsOf(u);
        if (!kids.length) { u._bw = u._card.w; u._bh = u._card.h; return; }
        kids.forEach((k) => measure(k, horizontal));
        if (!horizontal) {
          const cw = kids.reduce((s, k) => s + k._bw, 0) + GAP * (kids.length - 1);
          u._bw = Math.max(u._card.w, cw);
          u._bh = u._card.h + VGAP + Math.max.apply(null, kids.map((k) => k._bh));
        } else {
          const ch = kids.reduce((s, k) => s + k._bh, 0) + GAP * (kids.length - 1);
          u._bh = Math.max(u._card.h, ch);
          u._bw = u._card.w + HGAP + Math.max.apply(null, kids.map((k) => k._bw));
        }
      }

      /* --- 纵向 --- */
      function placeDown(u, left, top, parentId, depth) {
        const c = u._card;
        const x = left + (u._bw - c.w) / 2;
        const y = top;
        pushNode(u, x, y, c, depth, parentId, 0);
        const kids = kidsOf(u);
        if (!kids.length) return;
        const total = kids.reduce((s, k) => s + k._bw, 0) + GAP * (kids.length - 1);
        let cx = left + (u._bw - total) / 2;
        const cy = top + c.h + VGAP;
        kids.forEach((k) => {
          placeDown(k, cx, cy, u.id, depth + 1);
          cx += k._bw + GAP;
        });
      }

      /* --- 横向 --- */
      function placeRight(u, left, top, parentId, depth) {
        const c = u._card;
        const x = left;
        const y = top + (u._bh - c.h) / 2;
        pushNode(u, x, y, c, depth, parentId, 0);
        const kids = kidsOf(u);
        if (!kids.length) return;
        const total = kids.reduce((s, k) => s + k._bh, 0) + GAP * (kids.length - 1);
        let ky = top + (u._bh - total) / 2;
        const cx = left + c.w + HGAP;
        kids.forEach((k) => {
          placeRight(k, cx, ky, u.id, depth + 1);
          ky += k._bh + GAP;
        });
      }

      /* --- 脑图 --- */
      function placeSideRec(u, ox, oy, dir, depth, parentId) {
        const c = u._card;
        const y = oy + (u._bh - c.h) / 2;
        const x = dir > 0 ? ox : -ox - c.w;
        pushNode(u, x, y, c, depth, parentId, dir);
        const kids = kidsOf(u);
        if (!kids.length) return;
        const total = kids.reduce((s, k) => s + k._bh, 0) + GAP * (kids.length - 1);
        let ky = oy + (u._bh - total) / 2;
        kids.forEach((k) => {
          placeSideRec(k, ox + c.w + HGAP, ky, dir, depth + 1, u.id);
          ky += k._bh + GAP;
        });
      }

      if (mode === 'down') {
        let cursorY = 0;
        roots.forEach((r) => {
          measure(r, false);
          placeDown(r, 0, cursorY, null, 0);
          cursorY += r._bh + BLOCK_GAP;
        });
      } else if (mode === 'right') {
        let cursorY = 0;
        roots.forEach((r) => {
          measure(r, true);
          placeRight(r, 0, cursorY, null, 0);
          cursorY += r._bh + BLOCK_GAP;
        });
      } else {
        const root = roots[0];
        measure(root, true);
        const c = root._card;
        pushNode(root, -c.w / 2, -c.h / 2, c, 0, null, 0);
        const kids = kidsOf(root);
        const right = [];
        const left = [];
        let hr = 0, hl = 0;
        kids.forEach((k) => {
          if (hr <= hl) { right.push(k); hr += k._bh + GAP; } else { left.push(k); hl += k._bh + GAP; }
        });
        [[right, 1], [left, -1]].forEach((pair) => {
          const list = pair[0], dir = pair[1];
          if (!list.length) return;
          const total = list.reduce((s, k) => s + k._bh, 0) + GAP * (list.length - 1);
          let oy = -total / 2;
          list.forEach((k) => {
            placeSideRec(k, c.w / 2 + HGAP, oy, dir, 1, root.id);
            oy += k._bh + GAP;
          });
        });
      }

      const L = { nodes: nodes, edges: [], byId: byId, mode: mode, bounds: null };
      WB.layout.applyOffsets(L, null);
      return L;
    },

    /**
     * 叠加自由摆放偏移并按最终坐标生成连线。
     * override: { 单位id: {dx, dy, self} } 拖拽过程中的临时偏移（不写盘）
     */
    applyOffsets(L, override) {
      const pass = {};
      L.nodes.forEach(function (n) {
        const own = (override && override[n.id]) || n.canvasRef || { dx: 0, dy: 0 };
        const p = n.parentId ? pass[n.parentId] : { dx: 0, dy: 0 };
        const dx = own.dx || 0;
        const dy = own.dy || 0;
        n.x = n.bx + p.dx + dx;
        n.y = n.by + p.dy + dy;
        n.free = !!(dx || dy);
        n.selfOnly = !!own.self;
        pass[n.id] = { dx: p.dx + (own.self ? 0 : dx), dy: p.dy + (own.self ? 0 : dy) };
      });

      L.edges = [];
      L.nodes.forEach(function (n) {
        if (!n.parentId) return;
        const p = L.byId[n.parentId];
        if (!p) return;
        L.edges.push({ from: p.id, to: n.id, d: WB.layout.edgePath(p, n, L.mode) });
      });

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      L.nodes.forEach(function (n) {
        minX = Math.min(minX, n.x);
        minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + n.w);
        maxY = Math.max(maxY, n.y + n.h);
      });
      if (!L.nodes.length) { minX = minY = 0; maxX = maxY = 100; }
      L.bounds = { minX: minX, minY: minY, maxX: maxX, maxY: maxY, w: maxX - minX, h: maxY - minY };
      return L;
    },

    /** 依据父子最终坐标生成连线 */
    edgePath(p, c, mode) {
      if (mode === 'down') {
        const px = p.x + p.w / 2, py = p.y + p.h;
        const cx = c.x + c.w / 2, cy = c.y;
        const midY = (py + cy) / 2;
        return 'M' + px + ',' + py + ' V' + midY + ' H' + cx + ' V' + cy;
      }
      if (mode === 'right') {
        const x1 = p.x + p.w, y1 = p.y + p.h / 2;
        const x2 = c.x, y2 = c.y + c.h / 2;
        const midX = (x1 + x2) / 2;
        return 'M' + x1 + ',' + y1 + ' H' + midX + ' V' + y2 + ' H' + x2;
      }
      const dir = c.dir || 1;
      const x1 = dir > 0 ? p.x + p.w : p.x;
      const x2 = dir > 0 ? c.x : c.x + c.w;
      const y1 = p.y + p.h / 2;
      const y2 = c.y + c.h / 2;
      const dx = Math.abs(x2 - x1) / 2;
      return 'M' + x1 + ',' + y1 + ' C' + (x1 + dir * dx) + ',' + y1 + ' ' + (x2 - dir * dx) + ',' + y2 + ' ' + x2 + ',' + y2;
    },

    /** 某节点在自由摆放模式下是否可拖动 */
    canMoveFree(node) {
      const mode = WB.state.freeMode || 'off';
      if (mode === 'off' || !node || node.isRoot) return false;
      if (mode === 'all') return true;
      if (node.isForce) return true;
      const lv = WB.levelOf(node.unit ? node.unit.type : '');
      return !!(lv && lv.senior);
    },
  };
})();

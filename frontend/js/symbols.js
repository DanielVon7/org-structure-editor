/* 军标绘制引擎（参照北约 APP-6 样式）
 * 阵营决定外框，兵种符号决定内部图形，层级决定上方梯次标记。
 * 兵种符号支持四种形态：内置图形库(shape) / 文字(text) / 上传图片(image) / 画板手绘(draw)
 */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const S = (WB.symbols = {});

  const P = (d, extra) => '<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"' + (extra || '') + '/>';
  const DOT = (cx, cy, r) => '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r || 5) + '" fill="currentColor"/>';
  const RING = (cx, cy, r, w) => '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="currentColor" stroke-width="' + (w || 2.4) + '"/>';
  const TXT = (t, size, y) => '<text x="0" y="' + (y == null ? 8 : y) + '" text-anchor="middle" font-size="' + size + '" font-weight="700" fill="currentColor" font-family="Arial, sans-serif">' + t + '</text>';
  const X = P('M-30,-20 L30,20 M-30,20 L30,-20');
  const ELL = '<ellipse cx="0" cy="0" rx="20" ry="11" fill="none" stroke="currentColor" stroke-width="2.4"/>';

  /* ---------------- 内置图形库（统一画在 60x40 框内，中心为原点） ---------------- */
  const SHAPES = {
    hq: { label: '指挥部（旗）', svg: P('M-12,16 V-16') + '<path d="M-12,-16 H16 V-3 H-12 Z" fill="currentColor" fill-opacity=".4" stroke="currentColor" stroke-width="2"/>' },
    infantry: { label: '步兵（交叉）', svg: X },
    armor: { label: '装甲（椭圆）', svg: ELL },
    mechanized: { label: '机械化（交叉+椭圆）', svg: X + ELL },
    artillery: { label: '炮兵（圆点）', svg: DOT(0, 0, 5.5) },
    rocket: { label: '火箭炮（折线+点）', svg: P('M-18,12 L0,-12 L18,12') + DOT(0, 8, 4) },
    missile: { label: '导弹（箭头）', svg: P('M0,16 V-12 M-9,-3 L0,-15 L9,-3 M-15,16 H15') },
    airdefense: { label: '防空（穹顶+点）', svg: P('M-19,12 A19,19 0 0 1 19,12') + DOT(0, 3, 4.5) },
    engineer: { label: '工兵（E 形）', svg: P('M13,-12 H-7 V12 H13 M-7,0 H8') },
    signal: { label: '通信（锯齿）', svg: P('M-24,9 L-12,-10 L0,9 L12,-10 L24,9') },
    recon: { label: '侦察（斜杠）', svg: P('M-30,20 L30,-20') },
    airborne: { label: '空降（交叉+伞）', svg: X + P('M-20,-5 A20,13 0 0 1 20,-5') },
    amphibious: { label: '两栖（交叉+波浪）', svg: X + P('M-27,16 q6.5,-7 13,0 t13,0 t13,0 t13,0') },
    special: { label: '特战（双折线）', svg: P('M-13,-14 L0,10 L13,-14 M-13,10 L0,-14 L13,10') },
    helicopter: { label: '直升机', svg: P('M-22,-15 H22 M0,-15 V-7 M-15,3 L0,-7 L15,3 L0,11 Z M0,11 V17') },
    aviation: { label: '航空兵（飞机）', svg: '<path d="M0,-17 L4,-6 L25,0 L4,3 L3,10 L10,14 H-10 L-3,10 L-4,3 L-25,0 L-4,-6 Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>' },
    uav: { label: '无人机', svg: '<path d="M0,-12 L5,-3 L22,2 L5,4 L2,12 H-2 L-5,4 L-22,2 L-5,-3 Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>' + DOT(0, -2, 3) },
    transport: { label: '运输（卡车）', svg: P('M-22,6 V-10 H8 V6 M8,-4 H22 V6 M-22,6 H22') + RING(-12, 11, 4, 2.2) + RING(12, 11, 4, 2.2) },
    navy_surface: { label: '水面舰艇（锚）', svg: RING(0, -13, 4, 2.2) + P('M0,-9 V15 M-12,-2 H12 M-18,3 A18,14 0 0 0 18,3') },
    navy_sub: { label: '潜艇（艇体+波浪）', svg: '<path d="M-20,-2 q9,-13 20,-13 t20,13 Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>' + P('M-26,10 q6.5,-7 13,0 t13,0 t13,0 t13,0') },
    space: { label: '航天（轨道）', svg: '<ellipse cx="0" cy="0" rx="25" ry="9" fill="none" stroke="currentColor" stroke-width="2.2"/>' + DOT(0, 0, 4) + DOT(19, -6, 2.6) },
    radar: { label: '雷达（穹顶+天线）', svg: P('M-20,13 A20,20 0 0 1 20,13 M0,13 V-10 M-8,-3 L0,-12 L8,-3') },
    ew: { label: '电子战（对向箭头）', svg: P('M-20,-10 H14 M6,-16 L14,-10 L6,-4 M20,10 H-14 M-6,4 L-14,10 L-6,16') },
    cbrn: { label: '核生化（双环）', svg: RING(-10, -3, 7.5, 2.2) + RING(10, -3, 7.5, 2.2) + P('M-22,13 H22') },
    logistics: { label: '后勤（圆环+横线）', svg: RING(0, 0, 10) + P('M-30,0 H-10 M10,0 H30') },
    medical: { label: '医疗（十字）', svg: P('M-8,-16 H8 V-8 H16 V8 H8 V16 H-8 V8 H-16 V-8 H-8 Z') },
    airfield: { label: '机场（跑道+飞机）', svg: P('M-26,14 H26') + '<path d="M0,-16 L3,-8 L15,-4 L3,-2 L2,4 L8,7 H-8 L-2,4 L-3,-2 L-15,-4 L-3,-8 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' },
    mp: { label: '宪兵（MP）', svg: TXT('MP', 23) },

    /* ---- 通用/自创常用图形 ---- */
    star: { label: '五角星', svg: '<path d="M0,-18 L5,-6 L18,-6 L8,2 L11,15 L0,8 L-11,15 L-8,2 L-18,-6 L-5,-6 Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>' },
    shield: { label: '盾牌', svg: P('M0,-17 L16,-12 V2 C16,10 8,15 0,18 C-8,15 -16,10 -16,2 V-12 Z') },
    diamond: { label: '菱形', svg: P('M0,-17 L20,0 L0,17 L-20,0 Z') },
    square: { label: '方形', svg: P('M-15,-15 H15 V15 H-15 Z') },
    circle: { label: '圆形', svg: RING(0, 0, 14) },
    triangle: { label: '三角', svg: P('M0,-16 L18,14 H-18 Z') },
    hexagon: { label: '六边形', svg: P('M-10,-15 H10 L20,0 L10,15 H-10 L-20,0 Z') },
    plus: { label: '粗十字', svg: P('M0,-16 V16 M-16,0 H16', ' stroke-width="4"') },
    flag: { label: '旗帜', svg: P('M-14,17 V-17') + '<path d="M-14,-17 H16 L10,-10 L16,-3 H-14 Z" fill="currentColor" fill-opacity=".35" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' },
    castle: { label: '城堡/要塞', svg: P('M-18,16 V-6 H-12 V-12 H-6 V-6 H0 V-12 H6 V-6 H12 V-12 H18 V16 Z M-5,16 V6 H5 V16') },
    eye: { label: '眼睛', svg: P('M-22,0 C-12,-14 12,-14 22,0 C12,14 -12,14 -22,0 Z') + DOT(0, 0, 5) },
    gear: { label: '齿轮', svg: RING(0, 0, 8) + P('M0,-17 V-12 M0,12 V17 M-17,0 H-12 M12,0 H17 M-12,-12 L-9,-9 M9,9 L12,12 M12,-12 L9,-9 M-9,9 L-12,12') },
    flame: { label: '火焰', svg: P('M0,17 C-12,10 -14,0 -6,-8 C-6,-2 -2,-2 0,-17 C10,-8 14,4 0,17 Z') },
    wave: { label: '波浪', svg: P('M-26,-5 q6.5,-7 13,0 t13,0 t13,0 t13,0 M-26,8 q6.5,-7 13,0 t13,0 t13,0 t13,0') },
    bolt: { label: '闪电', svg: P('M4,-17 L-10,3 H2 L-4,17 L12,-3 H0 Z') },
    arrow_up: { label: '向上箭头', svg: P('M0,16 V-12 M-10,-2 L0,-15 L10,-2') },
    arrow_right: { label: '向右箭头', svg: P('M-22,0 H16 M6,-9 L18,0 L6,9') },
    chevrons: { label: '双折线（上级）', svg: P('M-14,0 L0,-12 L14,0 M-14,12 L0,0 L14,12') },
    snowflake: { label: '雪（寒区）', svg: P('M0,-16 V16 M-14,-8 L14,8 M-14,8 L14,-8 M-5,-12 L0,-8 L5,-12 M-5,12 L0,8 L5,12') },
    mountain: { label: '山地', svg: P('M-24,15 L-8,-12 L2,6 L8,-2 L24,15 Z') },
    tree: { label: '森林/植被', svg: P('M0,-16 L-11,-2 H-4 L-13,10 H13 L4,-2 H11 Z M0,10 V17') },
    skull: { label: '骷髅（危险）', svg: P('M-13,-3 A13,13 0 0 1 13,-3 C13,5 8,8 6,9 V15 H-6 V9 C-8,8 -13,5 -13,-3 Z') + DOT(-5, -3, 2.5) + DOT(5, -3, 2.5) },
    bomb: { label: '炸弹', svg: RING(-2, 3, 12) + P('M6,-7 L11,-12 M11,-12 L16,-12 M11,-12 L11,-17') },
    mine: { label: '地雷', svg: RING(0, 0, 9) + P('M0,-16 V-9 M0,9 V16 M-16,0 H-9 M9,0 H16 M-11,-11 L-6,-6 M6,6 L11,11 M11,-11 L6,-6 M-6,6 L-11,11') },
    tower: { label: '塔/天线', svg: P('M-10,16 L-3,-14 H3 L10,16 M-7,4 H7 M-5,-5 H5 M0,-14 V-18') },
    hammer: { label: '锤/工兵', svg: P('M-12,-14 H12 V-6 H-12 Z M0,-6 V16') },
    sword: { label: '刀剑', svg: P('M-18,14 L14,-16 M8,-16 H14 V-10 M-14,6 L-6,14 M-18,18 L-12,12') },
    rifle: { label: '枪械', svg: P('M-26,2 H22 M-26,2 V8 H-16 V2 M10,2 V8 M22,2 V-2') },
    mortar: { label: '迫击炮', svg: P('M-14,12 L10,-12 M-18,16 H10 M-6,12 L2,16') + DOT(14, -16, 2.5) },
    ship: { label: '舰船（帆船）', svg: P('M-22,6 H22 L16,16 H-16 Z M0,6 V-16 M0,-14 L14,-2 H0') },
    parachute: { label: '降落伞', svg: P('M-20,-2 A20,16 0 0 1 20,-2 Z M-20,-2 L0,14 L20,-2 M0,-2 V14') },
    balloon: { label: '飞艇', svg: '<ellipse cx="0" cy="-4" rx="20" ry="10" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M-8,6 L-5,13 H5 L8,6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>' },
    satellite: { label: '卫星', svg: P('M-6,-6 H6 V6 H-6 Z M-22,-4 H-6 V4 H-22 Z M6,-4 H22 V4 H6 Z M0,6 V14') },
    sun: { label: '太阳', svg: RING(0, 0, 7) + P('M0,-17 V-11 M0,11 V17 M-17,0 H-11 M11,0 H17 M-12,-12 L-8,-8 M8,8 L12,12 M12,-12 L8,-8 M-8,8 L-12,12') },
    moon: { label: '月牙', svg: P('M6,-15 A15,15 0 1 0 6,15 A11,11 0 1 1 6,-15 Z') },
    drop: { label: '水滴', svg: P('M0,-17 C10,-4 14,2 14,7 A14,10 0 0 1 -14,7 C-14,2 -10,-4 0,-17 Z') },
    book: { label: '书本（训练）', svg: P('M-20,-10 C-12,-14 -4,-12 0,-8 C4,-12 12,-14 20,-10 V12 C12,8 4,10 0,14 C-4,10 -12,8 -20,12 Z M0,-8 V14') },
    clock: { label: '时钟', svg: RING(0, 0, 14) + P('M0,-8 V0 L7,5') },
    key: { label: '钥匙', svg: RING(-12, 0, 7) + P('M-5,0 H20 M14,0 V7 M19,0 V6') },
    lock: { label: '锁', svg: P('M-12,-2 H12 V16 H-12 Z M-7,-2 V-9 A7,7 0 0 1 7,-9 V-2') },
    wrench: { label: '扳手（维修）', svg: P('M-18,14 L6,-10 M6,-10 A7,7 0 1 1 14,-2 L-18,14 Z') },
    net: { label: '网络节点', svg: P('M-18,-10 L0,8 L18,-10 M-18,-10 H18') + DOT(-18, -10, 3.5) + DOT(18, -10, 3.5) + DOT(0, 8, 3.5) },
    target: { label: '靶/瞄准', svg: RING(0, 0, 12) + RING(0, 0, 5, 2) + P('M0,-18 V-12 M0,12 V18 M-18,0 H-12 M12,0 H18') },
    tent: { label: '营地/帐篷', svg: P('M-20,15 L0,-14 L20,15 Z M0,-14 V15 M-8,15 L0,4 L8,15') },
    bridge: { label: '桥梁', svg: P('M-26,2 H26 M-18,2 V14 M-6,2 V14 M6,2 V14 M18,2 V14 M-26,-6 A26,10 0 0 1 26,-6') },
    fuel: { label: '燃料（油桶）', svg: P('M-12,-14 H12 V16 H-12 Z M-12,-4 H12 M-12,6 H12 M0,-14 V-18') },
    ammo: { label: '弹药', svg: P('M-20,12 H20 M-16,12 V-4 L-12,-12 L-8,-4 V12 M-4,12 V-4 L0,-12 L4,-4 V12 M8,12 V-4 L12,-12 L16,-4 V12') },
    horse: { label: '骑兵（马）', svg: P('M-18,15 V2 L-10,-8 L-2,-4 L4,-14 L12,-10 L8,-2 L18,2 V15 M-8,2 V15 M2,2 V15') },
    scroll: { label: '卷轴（文书）', svg: P('M-18,-12 H14 V12 H-18 Z M14,-12 A5,5 0 0 1 14,-2 M-18,12 A5,5 0 0 1 -18,2 M-12,-5 H8 M-12,1 H8 M-12,7 H2') },
    mask: { label: '面具（伪装）', svg: P('M-18,-8 C-10,-16 10,-16 18,-8 C18,6 8,14 0,16 C-8,14 -18,6 -18,-8 Z M-11,-3 H-4 M4,-3 H11 M-4,7 H4') },
  };

  S.shapes = SHAPES;
  S.shapeList = function () {
    return Object.keys(SHAPES).map(function (k) { return { id: k, label: SHAPES[k].label }; });
  };

  /* ---------------- 符号内部图形渲染 ---------------- */
  const PLACEHOLDER = TXT('?', 22);
  const DATA_URL_RE = /^data:image\/(png|jpeg|jpg|gif|webp|bmp|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/i;
  const PATH_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+\-]+$/;
  const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

  /** 字典内容可能来自别人分享的项目文件，渲染前一律校验，避免注入 SVG 属性 */
  function safeDataUrl(v) {
    return typeof v === 'string' && v.length < 3 * 1024 * 1024 && DATA_URL_RE.test(v) ? v : null;
  }
  function safePaths(list) {
    if (!Array.isArray(list) || list.length > 500) return null;
    let total = 0;
    const out = [];
    for (const p of list) {
      if (!p || typeof p.d !== 'string' || !PATH_RE.test(p.d)) return null;
      total += p.d.length;
      if (total > 200000) return null;
      const w = Number(p.w);
      out.push({ d: p.d, w: isFinite(w) && w > 0 && w <= 50 ? w : 5 });
    }
    return out.length ? out : null;
  }

  /** 根据字典里的符号定义生成内部图形（60x40 框，中心为原点） */
  S.innerMarkup = function (def, unit) {
    const kind = (def && def.kind) || 'shape';
    if (def && kind === 'text') {
      const t = String(def.text || def.label || '?').slice(0, 6);
      const size = t.length <= 1 ? 24 : t.length === 2 ? 21 : t.length === 3 ? 17 : t.length === 4 ? 14 : 11;
      return TXT(WB.esc(t), size, size * 0.34);
    }
    if (def && kind === 'image') {
      const url = safeDataUrl(def.dataUrl);
      if (!url) return PLACEHOLDER;
      return '<image href="' + url + '" x="-30" y="-20" width="60" height="40" preserveAspectRatio="xMidYMid meet"/>';
    }
    if (def && kind === 'draw') {
      const paths = safePaths(def.paths);
      if (!paths) return PLACEHOLDER;
      return '<g transform="translate(-20,-20) scale(0.4)">' + paths.map(function (p) {
        return '<path d="' + p.d + '" fill="none" stroke="currentColor" stroke-width="' + p.w +
          '" stroke-linecap="round" stroke-linejoin="round"/>';
      }).join('') + '</g>';
    }
    const key = def ? (def.shape || def.id) : (unit && unit.symbol);
    if (key === '__force__' || key === '__root__') return SHAPES.hq.svg;
    const shape = SHAPES[key];
    return shape ? shape.svg : PLACEHOLDER;
  };

  /* 外框：友军矩形、敌军菱形、中立方形、不明四叶形；自定义阵营可指定 frame 与颜色 */
  const FRAME_PATH = {
    rect: 'M-30,-20 H30 V20 H-30 Z',
    diamond: 'M0,-25 L33,0 L0,25 L-33,0 Z',
    square: 'M-22,-20 H22 V20 H-22 Z',
    quatrefoil: 'M12.7,-12.7 A13,13 0 0 1 12.7,12.7 A13,13 0 0 1 -12.7,12.7 A13,13 0 0 1 -12.7,-12.7 A13,13 0 0 1 12.7,-12.7 Z',
  };
  const FRAME_SCALE = { rect: 0.95, diamond: 0.52, square: 0.72, quatrefoil: 0.42 };

  function frameKind(side) {
    const def = WB.sideOf ? WB.sideOf(side) : null;
    if (def && def.frame && FRAME_PATH[def.frame]) return def.frame;
    return { red: 'diamond', neutral: 'square', unknown: 'quatrefoil' }[side] || 'rect';
  }

  S.sideColorVar = function (side) {
    const def = WB.sideOf ? WB.sideOf(side) : null;
    if (def && typeof def.color === 'string' && COLOR_RE.test(def.color)) return def.color;
    const sid = /^[A-Za-z0-9_\-\u4e00-\u9fff]+$/.test(side || '') ? side : 'blue';
    return 'var(--side-' + sid + ', var(--side-unknown))';
  };

  /**
   * 生成一个军标的 <g> 片段，中心在原点。
   * opts: { echelon, name, showName, showEchelon, nameColor, nameClass, def }
   */
  S.group = function (unit, opts) {
    opts = opts || {};
    const side = unit.side || 'blue';
    const color = S.sideColorVar(side);
    const def = opts.def !== undefined ? opts.def : (WB.symbolOf ? WB.symbolOf(unit.symbol) : null);
    const inner = S.innerMarkup(def, unit);
    const fk = frameKind(side);
    const k = FRAME_SCALE[fk] || 0.95;
    const ech = opts.showEchelon === false ? '' : (opts.echelon != null ? opts.echelon : WB.echelonOf(unit.type));
    let s = '<g class="wb-sym" style="color:' + color + '">';
    s += '<path d="' + FRAME_PATH[fk] + '" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>';
    s += '<g transform="scale(' + k + ')">' + inner + '</g>';
    if (ech) {
      s += '<text x="0" y="-29" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor" font-family="Arial, sans-serif" letter-spacing="1">' + WB.esc(ech) + '</text>';
    }
    if (opts.showName && unit.name) {
      s += '<text class="' + (opts.nameClass || 'wb-sym-name') + '" x="0" y="40" text-anchor="middle" font-size="12" fill="' + (opts.nameColor || 'var(--text)') + '" stroke="var(--bg-2)" stroke-width="3.5" paint-order="stroke">' + WB.esc(unit.name) + '</text>';
    }
    s += '</g>';
    return s;
  };

  /** 独立的小 SVG（用于大纲、列表、卡片角标） */
  S.svg = function (unit, opts) {
    opts = opts || {};
    const w = opts.width || 34;
    const h = opts.height || 26;
    const showEch = opts.showEchelon !== false;
    const vb = showEch ? '-36 -38 72 66' : '-36 -26 72 52';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + vb + '" width="' + w + '" height="' + h + '" preserveAspectRatio="xMidYMid meet">' +
      S.group(unit, { echelon: opts.echelon, showEchelon: showEch, def: opts.def }) + '</svg>';
  };

  /** 字典编辑器用：按符号定义预览（不依赖单位） */
  S.preview = function (def, side, w, h) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-36 -38 72 66" width="' + (w || 72) + '" height="' + (h || 66) + '" preserveAspectRatio="xMidYMid meet">' +
      S.group({ symbol: def.id, side: side || 'blue', type: '', name: '' }, { def: def, showEchelon: false }) + '</svg>';
  };
})();

/* 主题：6 套预设 + 自定义取色；并提供导出时所需的变量解析 */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});

  const PRESETS = [
    { id: 'light', label: '浅色', dots: ['#f4f6f9', '#2563eb', '#dc2626'] },
    { id: 'dark', label: '深色', dots: ['#12161c', '#4f8cff', '#f0524f'] },
    { id: 'olive', label: '军事绿', dots: ['#20261d', '#b7c94a', '#ef6a5a'] },
    { id: 'navy', label: '海军蓝', dots: ['#0d1b2a', '#3fb6d8', '#ff6b6b'] },
    { id: 'paper', label: '羊皮纸', dots: ['#f3ead7', '#9a5b1e', '#b5352a'] },
    { id: 'contrast', label: '高对比', dots: ['#000000', '#ffe600', '#ff4d4d'] },
  ];

  const FIELDS = [
    { v: '--bg', label: '页面背景' },
    { v: '--bg-2', label: '面板背景' },
    { v: '--text', label: '正文文字' },
    { v: '--accent', label: '强调色' },
    { v: '--card', label: '卡片背景' },
    { v: '--line', label: '连线颜色' },
    { v: '--side-blue', label: '友军色' },
    { v: '--side-red', label: '敌军色' },
  ];

  const ALL_VARS = ['--bg', '--bg-2', '--bg-3', '--text', '--text-2', '--border', '--accent', '--accent-text',
    '--line', '--card', '--card-border', '--side-blue', '--side-red', '--side-neutral', '--side-unknown',
    '--font'];

  function theme() {
    const p = WB.state.project || {};
    if (!p.theme) p.theme = { preset: 'light', custom: {} };
    if (!p.theme.custom) p.theme.custom = {};
    return p.theme;
  }

  WB.theme = {
    presets: PRESETS,
    fields: FIELDS,
    get: theme,

    apply(t) {
      const th = t || theme();
      const root = document.documentElement;
      root.setAttribute('data-theme', th.preset || 'light');
      const custom = th.custom || {};
      ALL_VARS.forEach(function (v) {
        if (custom[v]) root.style.setProperty(v, custom[v]);
        else root.style.removeProperty(v);
      });
    },

    /** 读取当前实际生效的变量值（导出 PNG 时用） */
    resolve() {
      const cs = getComputedStyle(document.documentElement);
      const out = {};
      ALL_VARS.forEach(function (v) { out[v] = cs.getPropertyValue(v).trim(); });
      return out;
    },

    varsCss(selector) {
      const vals = WB.theme.resolve();
      return (selector || 'svg') + '{' + ALL_VARS.map(function (v) {
        return v + ':' + (vals[v] || '') + ';';
      }).join('') + '}';
    },

    /** 取出 svg.css 的全部规则文本（导出时内联） */
    svgCss() {
      let css = '';
      try {
        for (const sheet of document.styleSheets) {
          const href = sheet.href || '';
          if (/svg\.css(\?|$)/.test(href)) {
            for (const rule of sheet.cssRules) css += rule.cssText + '\n';
          }
        }
      } catch (e) { /* 跨域样式表读不到，忽略 */ }
      return css;
    },

    setPreset(id) {
      const th = theme();
      th.preset = id;
      th.custom = {};
      WB.theme.apply();
      WB.markDirty();
      WB.emit('theme:changed');
    },

    setCustom(varName, value) {
      const th = theme();
      th.custom[varName] = value;
      WB.theme.apply();
      WB.markDirty();
      WB.emit('theme:changed');
    },

    resetCustom() {
      const th = theme();
      th.custom = {};
      WB.theme.apply();
      WB.markDirty();
      WB.emit('theme:changed');
    },

    openDialog() {
      const th = theme();
      const presetBox = WB.el('div', { class: 'theme-presets' });
      const customBox = WB.el('div');
      const inputs = {};

      function refresh() {
        Array.prototype.forEach.call(presetBox.children, function (chip) {
          chip.classList.toggle('on', chip.getAttribute('data-id') === th.preset);
        });
        const vals = WB.theme.resolve();
        FIELDS.forEach(function (f) {
          const inp = inputs[f.v];
          if (!inp) return;
          const cur = (th.custom && th.custom[f.v]) || vals[f.v] || '#000000';
          inp.value = /^#[0-9a-fA-F]{6}$/.test(cur) ? cur : '#000000';
        });
      }

      PRESETS.forEach(function (p) {
        const chip = WB.el('div', { class: 'theme-chip', 'data-id': p.id }, [
          WB.el('div', { class: 'dots' }, p.dots.map(function (c) { return WB.el('i', { style: { background: c } }); })),
          WB.el('span', { text: p.label }),
        ]);
        chip.addEventListener('click', function () {
          WB.theme.setPreset(p.id);
          refresh();
        });
        presetBox.appendChild(chip);
      });

      customBox.appendChild(WB.el('div', { class: 'sec-title', text: '自定义取色（覆盖预设）', style: { fontWeight: '600', marginBottom: '8px' } }));
      FIELDS.forEach(function (f) {
        const inp = WB.el('input', { type: 'color' });
        inputs[f.v] = inp;
        inp.addEventListener('input', function () { WB.theme.setCustom(f.v, inp.value); });
        customBox.appendChild(WB.el('div', { class: 'swatch-row' }, [
          WB.el('span', { text: f.label }),
          WB.el('div', { class: 'field-row' }, [inp, WB.el('span', { class: 'muted tiny', text: f.v })]),
        ]));
      });

      const m = WB.modal({
        title: '配色方案',
        wide: true,
        body: WB.el('div', null, [presetBox, customBox]),
        buttons: [
          { label: '恢复预设默认', onClick: function () { WB.theme.resetCustom(); refresh(); return false; } },
          { label: '完成', kind: 'primary' },
        ],
      });
      refresh();
      return m;
    },
  };
})();

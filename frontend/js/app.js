/* 应用主程序：启动、项目管理、界面联动 */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  WB.VERSION = 'V0.9.1';
  const $ = function (id) { return document.getElementById(id); };

  let outline, panel, chart, mapview;
  let searchCursor = -1;
  let searchQuery = '';

  /* ================= 启动 ================= */
  async function boot() {
    const stVersion = $('stVersion');
    if (stVersion) stVersion.textContent = WB.VERSION;
    document.title = '组织架构编辑器 ' + WB.VERSION;
    try {
      const types = await WB.api.types();
      WB.state.globalTypes = types;
      WB.state.types = types;
    } catch (e) {
      document.body.innerHTML = '<div style="padding:40px;font-family:sans-serif">' +
        '<h2>无法连接本地服务</h2><p>请确认已通过 <b>启动.bat</b> 运行程序，然后刷新页面。</p><pre>' +
        WB.esc(e.message) + '</pre></div>';
      return;
    }
    outline = WB.outline.create($('outlineHost'));
    panel = WB.panel.create($('panelHost'));
    chart = WB.chart.create($('chartHost'));
    mapview = WB.mapview.create($('mapHost'));
    WB.chartInstance = chart;
    WB.mapInstance = mapview;

    bindUI();
    bindEvents();

    const list = await WB.api.listProjects();
    if (!list.length) {
      const created = await WB.api.createProject('示例项目', ['nato', 'russia']);
      openProjectData(created);
      WB.toast('已自动创建示例项目（北约 + 俄罗斯编制）', 'ok');
    } else {
      const last = localStorage.getItem('wb.lastProject');
      const target = list.find(function (p) { return p.folder === last; }) || list[0];
      openProjectData(await WB.api.load(target.folder));
    }
  }

  function openProjectData(data) {
    const p = data.project;
    WB.state.project = p;
    WB.state.folder = p.folder || p.name;
    WB.state.order = WB.normalizeOrder(data.order);
    WB.state.selectedId = null;
    WB.state.layout = (p.view && p.view.layout) || 'down';
    WB.state.freeMode = (p.view && p.view.freeMode) || 'off';
    WB.state.types = mergeTypes(p.types, WB.state.globalTypes);
    WB.state.history = [];
    WB.state.future = [];
    autoCollapse();
    WB.history.init();
    WB.theme.apply();
    WB.state.dirty = false;
    try { localStorage.setItem('wb.lastProject', WB.state.folder); } catch (e) { /* ignore */ }
    if (mapview) mapview.imgMapId = null;
    syncLayoutButtons();
    syncFreeMode();
    updateMapSelect();
    updateProjectName();
    refreshAll(false);
    WB.emit('dirty', false);

    /* 网址参数：?layout=down|right|mind&view=chart|map（便于分享定位） */
    const q = new URLSearchParams(location.search);
    const ql = q.get('layout');
    if (ql === 'down' || ql === 'right' || ql === 'mind') {
      WB.state.layout = ql;
      syncLayoutButtons();
      chart.render(false);
    }
    const qv = q.get('view');
    if (qv === 'map' || qv === 'chart') switchView(qv);
    const qs = q.get('select');
    if (qs && WB.tree.find(qs)) {
      WB.state.selectedId = qs;
      chart.focus(qs);
      WB.emit('select', qs);
    }
  }

  /** 项目自带字典可能缺字段（手改或旧版本），用全局默认补齐，避免白屏 */
  function mergeTypes(projectTypes, globalTypes) {
    const base = WB.clone(globalTypes || { branches: [], sides: [], levels: [], symbols: [], readiness: [] });
    if (!projectTypes || typeof projectTypes !== 'object') return base;
    ['branches', 'sides', 'levels', 'symbols', 'readiness'].forEach(function (k) {
      if (Array.isArray(projectTypes[k])) base[k] = projectTypes[k];
    });
    return base;
  }

  /** 首次打开大项目时，自动把深层单位折叠起来，避免架构图一上来就糊成一片 */
  function autoCollapse() {
    const p = WB.state.project;
    if (!p.view) p.view = {};
    if (p.view.autoCollapse === false) return;
    const t = WB.tree.totals();
    if (t.units <= 12) return;
    let anyCollapsed = false;
    WB.tree.walk(WB.state.order.forces, function (u) { if (u.collapsed) anyCollapsed = true; });
    if (anyCollapsed) return;
    WB.tree.walk(WB.state.order.forces, function (u, parent, f, depth) {
      if (depth >= 1 && u.children && u.children.length) u.collapsed = true;
    });
  }

  function refreshAll(keepView) {
    outline.render();
    chart.render(keepView);
    mapview.render(keepView);
    panel.render();
    updateStatus();
  }

  /* ================= 事件 ================= */
  function bindEvents() {
    WB.on('order:changed', function () {
      outline.render();
      chart.render(true);
      mapview.render(true);
      updateStatus();
    });
    WB.on('select', function (id) {
      outline.scrollTo(id || '');
      chart.markSelected();
      mapview.markSelected();
      panel.render();
    });
    WB.on('panel:refresh', function () { panel.render(); });
    WB.on('stat:refresh', function () { panel.renderStats(); });
    WB.on('panel:sync', function () { panel.syncControls(); });
    WB.on('dirty', function (d) {
      $('projName').parentNode.classList.toggle('dirty', !!d);
      $('stDirty').textContent = d ? '● 有未保存的修改' : '';
      $('stDirty').style.color = d ? 'var(--side-unknown)' : '';
    });
    WB.on('view', function (v) { switchView(v); });
    WB.on('map:changed', function () {
      updateMapSelect();
      mapview.render(true);
      panel.render();
    });
    WB.on('map:placing', function (id) { mapview.startPlacing(id); });
    WB.on('map:focus', function (id) { mapview.focusUnit(id); });
    WB.on('theme:changed', function () { /* CSS 变量即时生效 */ });
    WB.on('action:templates', openTemplateDialog);
    WB.on('action:newForce', newForce);
    WB.on('action:save', function () { saveProject(); });
    WB.on('action:exportPng', function () { WB.exportChartPng(2); });
    WB.on('action:importMap', openImportMapDialog);

    window.addEventListener('beforeunload', function (e) {
      if (WB.state.dirty) { e.preventDefault(); e.returnValue = ''; }
    });
    window.addEventListener('resize', WB.debounce(function () {
      if (WB.state.view === 'chart') {
        if (!chart.userMoved) chart.fit(true); else chart.applyTransform();
      } else {
        mapview.applyTransform();
      }
    }, 250));
  }

  /* ================= 界面绑定 ================= */
  function bindUI() {
    $('btnSave').addEventListener('click', function () { saveProject(); });
    $('btnOpen').addEventListener('click', openProjectDialog);
    $('btnNew').addEventListener('click', newProjectDialog);
    $('btnTemplates').addEventListener('click', openTemplateDialog);
    $('btnNewForce').addEventListener('click', newForce);
    $('btnUndo').addEventListener('click', function () { if (!WB.history.undo()) WB.toast('没有可撤销的操作'); });
    $('btnRedo').addEventListener('click', function () { if (!WB.history.redo()) WB.toast('没有可重做的操作'); });
    $('btnTheme').addEventListener('click', function () { WB.theme.openDialog(); });
    $('btnExport').addEventListener('click', function () { WB.openExportDialog(); });

    $('projName').addEventListener('click', renameProject);

    /* 页签 */
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (tab) {
      tab.addEventListener('click', function () { switchView(tab.getAttribute('data-view')); });
    });

    /* 架构图工具栏 */
    Array.prototype.forEach.call($('layoutGroup').children, function (b) {
      b.addEventListener('click', function () {
        WB.state.layout = b.getAttribute('data-layout');
        if (!WB.state.project.view) WB.state.project.view = {};
        WB.state.project.view.layout = WB.state.layout;
        syncLayoutButtons();
        chart.render(false);
        WB.markDirty();
      });
    });
    $('btnExpandAll').addEventListener('click', function () { chart.expandAll(); });
    $('btnCollapseAll').addEventListener('click', function () { chart.collapseAll(); });
    $('selCollapseLevel').addEventListener('change', function () {
      const v = $('selCollapseLevel').value;
      if (!v) return;
      chart.collapseToLevel(Number(v));
      $('selCollapseLevel').value = '';
    });
    $('btnFit').addEventListener('click', function () { chart.fit(); });
    $('btnZoomIn').addEventListener('click', function () { chart.zoomBy(1.2); });
    $('btnZoomOut').addEventListener('click', function () { chart.zoomBy(1 / 1.2); });
    $('chkSymbol').addEventListener('change', function () {
      WB.state.showSymbol = $('chkSymbol').checked;
      chart.render(true);
    });
    $('selFreeMode').addEventListener('change', function () {
      WB.state.freeMode = $('selFreeMode').value;
      if (!WB.state.project.view) WB.state.project.view = {};
      WB.state.project.view.freeMode = WB.state.freeMode;
      syncFreeMode();
      WB.markDirty();
      if (WB.state.freeMode !== 'off') {
        WB.toast(WB.state.freeMode === 'senior'
          ? '已开启：高层单位（战区/集团军群/集团军/军/舰队等）可自由拖动'
          : '已开启：所有单位都可自由拖动');
      }
    });
    $('btnTidy').addEventListener('click', function () { chart.tidy(null); });
    $('btnDict').addEventListener('click', function () { WB.dict.open(); });

    /* 地图工具栏 */
    $('selMap').addEventListener('change', function () {
      WB.state.project.activeMapId = $('selMap').value;
      WB.markDirty();
      mapview.imgMapId = null;
      WB.emit('map:changed');
      mapview.fit();
    });
    $('btnMapImport').addEventListener('click', openImportMapDialog);
    $('btnMapCalibrate').addEventListener('click', function () {
      const m = mapview.activeMap();
      if (!m) { WB.toast('请先导入地图', 'err'); return; }
      WB.mapview.openCalibrate(m);
    });
    $('btnMapRename').addEventListener('click', function () {
      const m = mapview.activeMap();
      if (!m) return;
      WB.prompt('重命名地图', '地图名称', m.name).then(function (name) {
        if (!name) return;
        m.name = name;
        WB.markDirty();
        WB.emit('map:changed');
      });
    });
    $('btnMapDelete').addEventListener('click', deleteActiveMap);
    $('chkMapNames').addEventListener('change', function () {
      mapview.opts.showNames = $('chkMapNames').checked; mapview.render(true);
    });
    $('chkMapLines').addEventListener('change', function () {
      mapview.opts.showLines = $('chkMapLines').checked; mapview.render(true);
    });
    $('chkMapGrid').addEventListener('change', function () {
      mapview.opts.showGrid = $('chkMapGrid').checked; mapview.render(true);
    });
    $('rngSymScale').addEventListener('input', function () {
      mapview.opts.symScale = Number($('rngSymScale').value); mapview.render(true);
    });
    $('btnMapFit').addEventListener('click', function () { mapview.fit(); });

    /* 拖入图片导入地图 */
    const mapView = $('viewMap');
    mapView.addEventListener('dragover', function (e) { e.preventDefault(); });
    mapView.addEventListener('drop', function (e) {
      e.preventDefault();
      const files = Array.prototype.slice.call(e.dataTransfer.files || []).filter(function (f) {
        return /^image\//.test(f.type);
      });
      if (files.length) importMapFiles(files);
    });

    /* 搜索 */
    $('search').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      const q = $('search').value.trim().toLowerCase();
      if (!q) return;
      const hits = [];
      WB.tree.walk(WB.state.order.forces, function (u) {
        if ((u.name || '').toLowerCase().indexOf(q) >= 0) hits.push(u);
      });
      if (!hits.length) { WB.toast('没有找到匹配的单位', 'err'); return; }
      if (q !== searchQuery) { searchQuery = q; searchCursor = -1; }
      searchCursor = (searchCursor + 1) % hits.length;
      const u = hits[searchCursor];
      WB.state.selectedId = u.id;
      switchView('chart');
      chart.focus(u.id);
      WB.emit('select', u.id);
      $('stMsg').textContent = '搜索命中 ' + hits.length + ' 个，当前第 ' + (searchCursor + 1) + ' 个';
    });

    /* 快捷键 */
    document.addEventListener('keydown', function (e) {
      const ctrl = e.ctrlKey || e.metaKey;
      const tag = (e.target && e.target.tagName) || '';
      /* 面板里的下拉没有原生文本撤销：允许 Ctrl+Z 直接撤销刚改的选项；输入框仍走原生文本撤销 */
      const panelSelect = tag === 'SELECT' && e.target.closest && e.target.closest('#panelHost');
      const editing = tag === 'INPUT' || tag === 'TEXTAREA' || (tag === 'SELECT' && !panelSelect) ||
        (e.target && e.target.isContentEditable);
      if (ctrl && (e.key === 's' || e.key === 'S')) { e.preventDefault(); saveProject(); return; }
      if (ctrl && !editing && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) { e.preventDefault(); WB.history.undo(); return; }
      if (ctrl && !editing && (e.key === 'y' || e.key === 'Y' || (e.shiftKey && (e.key === 'z' || e.key === 'Z')))) {
        e.preventDefault(); WB.history.redo(); return;
      }
      if (e.key === 'Escape') { mapview.stopPlacing(); }
    });
  }

  function syncLayoutButtons() {
    Array.prototype.forEach.call($('layoutGroup').children, function (b) {
      b.classList.toggle('active', b.getAttribute('data-layout') === WB.state.layout);
    });
  }

  function syncFreeMode() {
    const sel = $('selFreeMode');
    if (sel) sel.value = WB.state.freeMode || 'off';
    if (chart && chart.updateHint) chart.updateHint();
  }

  function switchView(v) {
    WB.state.view = v;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
      t.classList.toggle('active', t.getAttribute('data-view') === v);
    });
    $('viewChart').classList.toggle('hidden', v !== 'chart');
    $('viewMap').classList.toggle('hidden', v !== 'map');
    $('chartToolbar').style.display = v === 'chart' ? '' : 'none';
    $('mapToolbar').style.display = v === 'map' ? '' : 'none';
    $('viewHint').textContent = v === 'chart'
      ? '滚轮缩放 · 拖空白平移 · 拖卡片改隶属'
      : '拖动军标调整位置 · 拖入图片可导入底图';
    if (v === 'chart') chart.render(true); else mapview.render(false);
  }

  /* ================= 项目操作 ================= */
  WB.saveProject = function () {
    const p = WB.state.project;
    const payload = {
      name: p.name,
      theme: p.theme,
      view: Object.assign({}, p.view, { layout: WB.state.layout, freeMode: WB.state.freeMode, autoCollapse: false }),
      maps: p.maps,
      activeMapId: p.activeMapId,
    };
    if (p.types) payload.types = p.types;
    return WB.api.save(WB.state.folder, payload, WB.state.order).then(function (res) {
      WB.markDirty(false);
      $('stMsg').textContent = '已保存 ' + res.updatedAt;
      WB.toast('项目已保存', 'ok');
      return res;
    }).catch(function (e) {
      WB.toast('保存失败：' + e.message, 'err');
      throw e;
    });
  };

  function saveIfDirty() {
    return WB.state.dirty ? WB.saveProject() : Promise.resolve();
  }

  function renameProject() {
    const p = WB.state.project;
    WB.prompt('重命名项目', '新的项目名称', p.name).then(async function (name) {
      if (!name || name === p.name) return;
      try {
        await saveIfDirty();
        const res = await WB.api.rename(WB.state.folder, name);
        p.name = res.name;
        WB.state.folder = res.name;
        try { localStorage.setItem('wb.lastProject', WB.state.folder); } catch (e) { /* ignore */ }
        mapview.imgMapId = null;
        updateProjectName();
        refreshAll(true);
        WB.toast('项目已重命名', 'ok');
      } catch (e) {
        WB.toast('重命名失败：' + e.message, 'err');
      }
    });
  }

  function updateProjectName() {
    $('projName').textContent = WB.state.project ? WB.state.project.name : '';
    $('projName').title = '点击重命名项目（当前：' + (WB.state.project ? WB.state.project.name : '') + '）';
  }

  function updateStatus() {
    const t = WB.tree.totals();
    $('stProject').textContent = WB.state.project ? '项目：' + WB.state.project.name : '';
    $('stCounts').textContent = '部队 ' + t.forces + ' · 单位 ' + t.units + ' · 总人数 ' + WB.fmtNum(t.people) +
      ' · 装备编制数 ' + WB.fmtNum(t.equip);
  }

  async function openProjectDialog() {
    let list = [];
    try { list = await WB.api.listProjects(); } catch (e) { WB.toast(e.message, 'err'); return; }
    const body = WB.el('div');
    if (!list.length) body.appendChild(WB.el('div', { class: 'muted', text: '还没有任何项目。' }));
    list.forEach(function (p) {
      const row = WB.el('div', { class: 'list-item' }, [
        WB.el('div', { class: 'li-main' }, [
          WB.el('div', { class: 'li-title', text: p.name }),
          WB.el('div', { class: 'li-sub', text: '部队 ' + p.forceCount + ' · 单位 ' + p.unitCount + ' · 地图 ' + p.mapCount + ' · 更新于 ' + (p.updatedAt || '—') }),
        ]),
        WB.el('button', {
          class: 'btn sm danger', text: '删除',
          onclick: async function (ev) {
            ev.stopPropagation();
            const ok = await WB.confirm('确定删除项目「' + p.name + '」？该操作会删除磁盘上的项目文件夹，不可恢复。', '删除');
            if (!ok) return;
            try {
              await WB.api.remove(p.folder);
              m.close();
              const rest = await WB.api.listProjects();
              if (rest.length) openProjectData(await WB.api.load(rest[0].folder));
              else openProjectData(await WB.api.createProject('示例项目', ['nato', 'russia']));
            } catch (e) { WB.toast('删除失败：' + e.message, 'err'); }
          },
        }),
      ]);
      row.addEventListener('click', async function () {
        try {
          await saveIfDirty();
          openProjectData(await WB.api.load(p.folder));
          m.close();
        } catch (e) { WB.toast('打开失败：' + e.message, 'err'); }
      });
      body.appendChild(row);
    });
    const m = WB.modal({ title: '打开项目', body: body, buttons: [{ label: '关闭' }] });
  }

  async function newProjectDialog() {
    let tpls = [];
    try { tpls = await WB.api.templates(); } catch (e) { WB.toast(e.message, 'err'); return; }
    const nameIn = WB.el('input', { type: 'text', value: '新项目', placeholder: '项目名称' });
    const chosen = {};
    const grid = WB.el('div', { class: 'tpl-grid' });
    tpls.forEach(function (t) {
      const card = WB.el('div', { class: 'tpl-card' }, [
        WB.el('div', { class: 't1' }, [
          WB.el('span', { class: 'o-side-bar side-' + (t.side || 'blue') }),
          WB.el('span', { text: t.label }),
        ]),
        WB.el('div', { class: 't2', text: (t.description || '') + '（' + t.unitCount + ' 个单位）' }),
      ]);
      card.addEventListener('click', function () {
        chosen[t.id] = !chosen[t.id];
        card.classList.toggle('on', !!chosen[t.id]);
      });
      grid.appendChild(card);
    });
    const body = WB.el('div', null, [
      WB.el('label', { class: 'field' }, [WB.el('span', { text: '项目名称' }), nameIn]),
      WB.el('div', { class: 'sec-title', style: { fontWeight: '600', margin: '10px 0 8px' }, text: '可选：预置编制模板' }),
      grid,
    ]);
    WB.modal({
      title: '新建项目',
      wide: true,
      body: body,
      buttons: [
        { label: '取消' },
        {
          label: '创建', kind: 'primary',
          onClick: async function () {
            const name = nameIn.value.trim();
            if (!name) { WB.toast('请输入项目名称', 'err'); return false; }
            try {
              await saveIfDirty();
              const data = await WB.api.createProject(name, Object.keys(chosen).filter(function (k) { return chosen[k]; }));
              openProjectData(data);
              WB.toast('项目已创建', 'ok');
            } catch (e) { WB.toast('创建失败：' + e.message, 'err'); return false; }
            return true;
          },
        },
      ],
    });
  }

  /* ================= 模板 / 部队 ================= */
  async function openTemplateDialog() {
    let tpls = [];
    try { tpls = await WB.api.templates(); } catch (e) { WB.toast(e.message, 'err'); return; }
    const chosen = {};
    const grid = WB.el('div', { class: 'tpl-grid' });
    tpls.forEach(function (t) {
      const card = WB.el('div', { class: 'tpl-card' }, [
        WB.el('div', { class: 't1' }, [
          WB.el('span', { class: 'o-side-bar side-' + (t.side || 'blue') }),
          WB.el('span', { text: t.label }),
          WB.el('span', { style: { flex: '1' } }),
          t.builtin ? WB.el('span', { class: 'muted tiny', text: '内置' }) : WB.el('button', {
            class: 'mini-btn', text: '✕', title: '删除这个自定义模板',
            onclick: function (ev) {
              ev.stopPropagation();
              WB.confirm('确定删除模板「' + t.label + '」？', '删除').then(function (ok) {
                if (!ok) return;
                WB.api.deleteTemplate(t.id).then(function () {
                  WB.toast('模板已删除', 'ok');
                  const bd = card.closest('.modal-backdrop');
                  if (bd) bd.remove();
                  openTemplateDialog();
                }).catch(function (e) { WB.toast('删除失败：' + e.message, 'err'); });
              });
            },
          }),
        ]),
        WB.el('div', { class: 't2', text: (t.description || '') + '（' + t.unitCount + ' 个单位）' }),
      ]);
      card.addEventListener('click', function () {
        chosen[t.id] = !chosen[t.id];
        card.classList.toggle('on', !!chosen[t.id]);
      });
      grid.appendChild(card);
    });
    const body = WB.el('div', null, [
      WB.el('div', { class: 'muted tiny', style: { marginBottom: '10px' }, text:
        '选择要导入的编制模板，每个模板会作为一支独立部队加入当前项目，导入后可随意修改。' }),
      grid,
    ]);
    WB.modal({
      title: '导入编制模板',
      wide: true,
      body: body,
      buttons: [
        { label: '取消' },
        {
          label: '导入', kind: 'primary',
          onClick: async function () {
            const ids = Object.keys(chosen).filter(function (k) { return chosen[k]; });
            if (!ids.length) { WB.toast('请至少选择一个模板', 'err'); return false; }
            try {
              WB.dict.mergeMissing(WB.state.globalTypes);
              for (const id of ids) {
                const t = await WB.api.template(id);
                const force = {
                  id: WB.uid('f'), name: t.label || id, country: t.country || '', side: t.side || 'blue',
                  notes: t.description || '', collapsed: false, units: [],
                };
                (function stamp(list) {
                  list.forEach(function (u) {
                    u.id = WB.uid('u');
                    u.children = u.children || [];
                    stamp(u.children);
                  });
                })(t.units || []);
                force.units = (t.units || []).map(function (u) { return WB.normalizeUnit(u, force.side); });
                WB.state.order.forces.push(force);
              }
              WB.commit();
              WB.emit('panel:refresh');
              WB.toast('已导入 ' + ids.length + ' 支部队', 'ok');
            } catch (e) { WB.toast('导入失败：' + e.message, 'err'); return false; }
            return true;
          },
        },
      ],
    });
  }

  function newForce() {
    WB.prompt('新建部队', '部队名称', '新建部队').then(function (name) {
      if (!name) return;
      const f = {
        id: WB.uid('f'), name: name, country: '', side: 'blue', notes: '', collapsed: false, units: [],
      };
      WB.state.order.forces.push(f);
      WB.state.selectedId = 'force:' + f.id;
      WB.commit();
      WB.emit('select', WB.state.selectedId);
    });
  }

  /* ================= 地图管理 ================= */
  function updateMapSelect() {
    const sel = $('selMap');
    const maps = (WB.state.project && WB.state.project.maps) || [];
    sel.innerHTML = '';
    if (!maps.length) {
      sel.appendChild(WB.el('option', { value: '', text: '（未导入地图）' }));
      return;
    }
    maps.forEach(function (m) {
      const o = WB.el('option', { value: m.id, text: m.name + '（' + m.width + '×' + m.height + '）' });
      if (m.id === WB.state.project.activeMapId) o.selected = true;
      sel.appendChild(o);
    });
  }

  function openImportMapDialog() {
    const fileIn = WB.el('input', { type: 'file', accept: 'image/*', multiple: true, style: { display: 'none' } });
    const zone = WB.el('div', { class: 'dropzone', text: '点击选择图片，或把图片拖到这里（PNG / JPG / WebP / SVG）' });
    const pathIn = WB.el('input', { type: 'text', placeholder: '或填写本机图片的完整路径，例如 D:\\地图\\作战地域.png' });
    zone.addEventListener('click', function () { fileIn.click(); });
    zone.addEventListener('dragover', function (e) { e.preventDefault(); zone.classList.add('over'); });
    zone.addEventListener('dragleave', function () { zone.classList.remove('over'); });
    zone.addEventListener('drop', function (e) {
      e.preventDefault();
      zone.classList.remove('over');
      const files = Array.prototype.slice.call(e.dataTransfer.files || []);
      if (files.length) { m.close(); importMapFiles(files); }
    });
    fileIn.addEventListener('change', function () {
      const files = Array.prototype.slice.call(fileIn.files || []);
      if (files.length) { m.close(); importMapFiles(files); }
    });
    const body = WB.el('div', null, [
      zone, fileIn,
      WB.el('div', { class: 'field', style: { marginTop: '12px' } }, [
        WB.el('span', { text: '大图建议用路径导入（不经过浏览器，速度更快）' }),
        WB.el('div', { class: 'field-row' }, [
          pathIn,
          WB.el('button', {
            class: 'btn', text: '导入',
            onclick: async function () {
              const p = pathIn.value.trim();
              if (!p) return;
              m.close();
              await importMapPath(p);
            },
          }),
        ]),
      ]),
    ]);
    const m = WB.modal({ title: '导入地图底图', body: body, buttons: [{ label: '取消' }] });
  }

  function readFileAsDataURL(file) {
    return new Promise(function (resolve, reject) {
      const fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(new Error('读取文件失败：' + file.name)); };
      fr.readAsDataURL(file);
    });
  }

  async function importMapFiles(files) {
    try {
      await saveIfDirty();
      const added = [];
      const errors = [];
      for (const file of files) {
        try {
          const dataUrl = await readFileAsDataURL(file);
          added.push(await WB.api.addMap(WB.state.folder, { filename: file.name, dataUrl: dataUrl }));
        } catch (e) {
          errors.push((file.name || '图片') + '：' + e.message);
        }
      }
      if (added.length) afterMapAdded(added);
      if (errors.length) {
        const detail = errors.slice(0, 2).join('；') + (errors.length > 2 ? ' 等共 ' + errors.length + ' 条' : '');
        WB.toast((added.length ? '成功 ' + added.length + ' 张，' : '') +
          '失败 ' + errors.length + ' 张：' + detail, 'err');
      } else {
        WB.toast('已导入 ' + added.length + ' 张地图', 'ok');
      }
    } catch (e) {
      WB.toast('导入失败：' + e.message, 'err');
    }
  }

  async function importMapPath(path) {
    try {
      await saveIfDirty();
      const entry = await WB.api.addMap(WB.state.folder, { path: path });
      afterMapAdded([entry]);
      WB.toast('地图已导入', 'ok');
    } catch (e) {
      WB.toast('导入失败：' + e.message, 'err');
    }
  }

  function afterMapAdded(entries) {
    const list = (Array.isArray(entries) ? entries : [entries]).filter(Boolean);
    if (!list.length) return;
    const p = WB.state.project;
    p.maps = p.maps || [];
    list.forEach(function (e) { p.maps.push(e); });
    p.activeMapId = list[list.length - 1].id;
    mapview.imgMapId = null;
    switchView('map');
    WB.emit('map:changed');
    mapview.fit();
  }

  async function deleteActiveMap() {
    const m = mapview.activeMap();
    if (!m) return;
    const ok = await WB.confirm('确定删除地图「' + m.name + '」？底图文件会从项目中移除，已标绘在该地图上的单位位置也会丢失。', '删除');
    if (!ok) return;
    try {
      await saveIfDirty();
      const res = await WB.api.deleteMap(WB.state.folder, m.id);
      WB.state.project.maps = res.maps;
      WB.state.project.activeMapId = res.activeMapId;
      WB.tree.walk(WB.state.order.forces, function (u) { if (u.placement) delete u.placement[m.id]; });
      mapview.imgMapId = null;
      WB.commit();
      WB.emit('map:changed');
      WB.toast('地图已删除', 'ok');
    } catch (e) {
      WB.toast('删除失败：' + e.message, 'err');
    }
  }

  /* ================= 启动 ================= */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

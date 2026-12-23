/* 导出：架构图/地图 PNG（前端渲染）、离线 HTML / ZIP / Excel（后端生成） */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});

  /** 把一个 SVG 元素渲染成 PNG 并触发下载 */
  WB.svgToPng = function (svgEl, width, height, filename) {
    /* 画布有像素上限：超大编制或大底图按比例缩小，避免 toBlob 返回 null */
    const MAX_SIDE = 16000;
    const MAX_PIXELS = 60e6;
    let k = 1;
    if (width > MAX_SIDE || height > MAX_SIDE) k = MAX_SIDE / Math.max(width, height);
    if (width * k * height * k > MAX_PIXELS) k = Math.sqrt(MAX_PIXELS / (width * height));
    if (k < 1) WB.toast('图片尺寸过大，已按 ' + Math.round(k * 100) + '% 导出');
    width = Math.max(1, Math.round(width * k));
    height = Math.max(1, Math.round(height * k));
    return new Promise(function (resolve, reject) {
      const xml = new XMLSerializer().serializeToString(svgEl);
      const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = function () {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width));
        canvas.height = Math.max(1, Math.round(height));
        const ctx = canvas.getContext('2d');
        const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
        ctx.fillStyle = bg || '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(function (b) {
          if (!b) { reject(new Error('生成图片失败')); return; }
          const a = document.createElement('a');
          a.href = URL.createObjectURL(b);
          a.download = filename || 'export.png';
          document.body.appendChild(a);
          a.click();
          setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
          resolve();
        }, 'image/png');
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('SVG 渲染失败')); };
      img.src = url;
    });
  };

  WB.exportChartPng = function (scale) {
    const chart = WB.chartInstance;
    if (!chart || !chart.layout || !chart.layout.nodes.length) {
      WB.toast('架构图为空，没有可导出的内容', 'err');
      return Promise.resolve();
    }
    scale = scale || 2;
    const b = chart.layout.bounds;
    const pad = 40;
    const w = b.w + pad * 2;
    const h = b.h + pad * 2;
    const clone = chart.svg.cloneNode(true);
    const vp = clone.querySelector('.viewport');
    if (vp) vp.setAttribute('transform', '');
    clone.setAttribute('viewBox', (b.minX - pad) + ' ' + (b.minY - pad) + ' ' + w + ' ' + h);
    clone.setAttribute('width', w);
    clone.setAttribute('height', h);
    const st = WB.svgEl('style', { text: WB.theme.varsCss('svg') + WB.theme.svgCss() });
    clone.insertBefore(st, clone.firstChild);
    const name = (WB.state.project && WB.state.project.name) || '编制';
    return WB.svgToPng(clone, w * scale, h * scale, name + '-架构图.png')
      .then(function () { WB.toast('架构图已导出', 'ok'); })
      .catch(function (e) { WB.toast('导出失败：' + e.message, 'err'); });
  };

  WB.exportMapPng = function (scale) {
    if (!WB.mapInstance) return Promise.resolve();
    return WB.mapInstance.exportPNG(scale || 2)
      .then(function () { WB.toast('地图已导出', 'ok'); })
      .catch(function (e) { WB.toast('导出失败：' + e.message, 'err'); });
  };

  function backendExport(kind, label) {
    const save = WB.state.dirty ? WB.saveProject() : Promise.resolve();
    save.then(function () {
      WB.download(WB.api.exportUrl(WB.state.folder, kind));
      WB.toast(label + ' 已开始下载', 'ok');
    }).catch(function (e) { WB.toast('导出失败：' + e.message, 'err'); });
  }

  WB.openExportDialog = function () {
    const item = function (title, sub, fn) {
      const el = WB.el('div', { class: 'list-item' }, [
        WB.el('div', { class: 'li-main' }, [
          WB.el('div', { class: 'li-title', text: title }),
          WB.el('div', { class: 'li-sub', text: sub }),
        ]),
        WB.el('span', { class: 'btn sm', text: '导出' }),
      ]);
      el.addEventListener('click', fn);
      return el;
    };
    const body = WB.el('div', null, [
      item('架构图 PNG', '把当前架构图（当前布局与展开状态）导出为高清图片', function () { WB.exportChartPng(2); }),
      item('地图 PNG', '把当前底图与全部标绘单位导出为图片', function () { WB.exportMapPng(2); }),
      item('离线查看 HTML', '单个文件，双击即可查看，不依赖本服务', function () { backendExport('html', '离线 HTML'); }),
      item('Excel 统计表', '编制总表 + 自定义字段 + 装备汇总 + 统计四个工作表', function () { backendExport('excel', 'Excel'); }),
      item('项目包 ZIP', '编制数据、地图底图与离线 HTML 一起打包', function () { backendExport('zip', '项目包'); }),
    ]);
    WB.modal({ title: '导出', body: body, buttons: [{ label: '关闭' }] });
  };
})();

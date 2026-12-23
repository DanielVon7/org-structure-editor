/* 地图模块：图片底图 + 经纬度标定 + 军标拖放标绘 + 指挥关系线 */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const SVGNS = 'http://www.w3.org/2000/svg';

  /* ---------------- 经纬度换算（线性，假设底图上北下南） ---------------- */
  function cal(map) {
    const c = map && map.calibration;
    if (!c || !c.enabled || !c.nw || !c.se) return null;
    const nwLat = Number(c.nw.lat), nwLon = Number(c.nw.lon);
    const seLat = Number(c.se.lat), seLon = Number(c.se.lon);
    if ([nwLat, nwLon, seLat, seLon].some(function (v) { return isNaN(v); })) return null;
    if (nwLon === seLon || nwLat === seLat) return null;
    return { nwLat: nwLat, nwLon: nwLon, seLat: seLat, seLon: seLon };
  }
  WB.geo = {
    isCalibrated: function (map) { return !!cal(map); },
    toLatLon: function (map, x, y) {
      const k = cal(map);
      if (!k) return null;
      return {
        lat: +(k.nwLat + (k.seLat - k.nwLat) * y).toFixed(5),
        lon: +(k.nwLon + (k.seLon - k.nwLon) * x).toFixed(5),
      };
    },
    toXY: function (map, lat, lon) {
      const k = cal(map);
      if (!k) return null;
      return {
        x: Math.min(1, Math.max(0, (lon - k.nwLon) / (k.seLon - k.nwLon))),
        y: Math.min(1, Math.max(0, (lat - k.nwLat) / (k.seLat - k.nwLat))),
      };
    },
  };

  function MapView(host) {
    this.host = host;
    this.wrap = WB.el('div', { class: 'map-wrap' });
    host.appendChild(this.wrap);
    this.svg = WB.svgEl('svg', { xmlns: SVGNS });
    this.vp = WB.svgEl('g', { class: 'viewport' });
    this.gImage = WB.svgEl('g');
    this.gGrid = WB.svgEl('g', { class: 'map-grid' });
    this.gLines = WB.svgEl('g');
    this.gUnits = WB.svgEl('g');
    [this.gImage, this.gGrid, this.gLines, this.gUnits].forEach(function (g) { this.vp.appendChild(g); }, this);
    this.svg.appendChild(this.vp);
    this.wrap.appendChild(this.svg);
    this.empty = WB.el('div', { class: 'empty-state' });
    this.wrap.appendChild(this.empty);

    this.scale = 1; this.tx = 0; this.ty = 0;
    this.opts = { showNames: true, showLines: true, showGrid: true, symScale: 1 };
    this.placingId = null;
    this.imgEl = null;
    this.imgMapId = null;
    this.bind();
  }

  MapView.prototype.activeMap = function () {
    const p = WB.state.project;
    if (!p || !p.maps || !p.maps.length) return null;
    return p.maps.find(function (m) { return m.id === p.activeMapId; }) || p.maps[0];
  };

  MapView.prototype.bind = function () {
    const self = this;
    const svg = this.svg;
    let st = null;

    svg.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      const unit = e.target.closest ? e.target.closest('.map-unit') : null;
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (unit) {
        st = { type: 'unit', id: unit.getAttribute('data-id'), x0: e.clientX, y0: e.clientY, moved: false, el: unit };
      } else {
        st = { type: 'pan', x0: e.clientX, y0: e.clientY, tx: self.tx, ty: self.ty, moved: false };
        if (!self.placingId) self.wrap.classList.add('panning');
      }
    });

    svg.addEventListener('pointermove', function (e) {
      if (!st) return;
      const dx = e.clientX - st.x0, dy = e.clientY - st.y0;
      if (st.type === 'pan') {
        if (Math.abs(dx) + Math.abs(dy) > 3) st.moved = true;
        self.tx = st.tx + dx; self.ty = st.ty + dy; self.applyTransform();
        return;
      }
      if (WB.state.readonly) return;   // 离线查看：军标可点选但不能拖动
      if (!st.moved && Math.hypot(dx, dy) > 4) { st.moved = true; st.el.classList.add('dragging'); }
      if (st.moved) {
        const map = self.activeMap();
        if (!map) return;
        const p = self.eventToNorm(e);
        st.nx = p.x; st.ny = p.y;
        st.el.setAttribute('transform', 'translate(' + (p.x * map.width) + ',' + (p.y * map.height) + ') scale(' + self.opts.symScale + ')');
      }
    });

    function end(e) {
      if (!st) return;
      const s = st; st = null;
      self.wrap.classList.remove('panning');
      if (s.type === 'unit') {
        s.el.classList.remove('dragging');
        if (s.moved && s.nx != null) {
          self.setPlacement(s.id, s.nx, s.ny);
          WB.commit();
        } else {
          WB.state.selectedId = s.id;
          WB.emit('select', s.id);
        }
        return;
      }
      if (self.placingId && !s.moved) {
        const p = self.eventToNorm(e);
        self.setPlacement(self.placingId, p.x, p.y);
        const id = self.placingId;
        self.stopPlacing();
        WB.state.selectedId = id;
        WB.commit();
        WB.emit('select', id);
        WB.toast('已标绘到地图', 'ok');
      }
    }
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', function () { st = null; self.wrap.classList.remove('panning'); });

    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.12 : 1 / 1.12);
    }, { passive: false });
  };

  MapView.prototype.eventToNorm = function (e) {
    const map = this.activeMap();
    const r = this.svg.getBoundingClientRect();
    const ix = (e.clientX - r.left - this.tx) / this.scale;
    const iy = (e.clientY - r.top - this.ty) / this.scale;
    if (!map) return { x: 0, y: 0 };
    return {
      x: Math.min(1, Math.max(0, ix / map.width)),
      y: Math.min(1, Math.max(0, iy / map.height)),
    };
  };

  MapView.prototype.setPlacement = function (id, x, y) {
    if (WB.state.readonly) return;
    const map = this.activeMap();
    const hit = WB.tree.find(id);
    if (!map || !hit) return;
    const pm = hit.unit.placement || (hit.unit.placement = {});
    const pl = pm[map.id] || (pm[map.id] = {});
    pl.x = +x.toFixed(5);
    pl.y = +y.toFixed(5);
    const ll = WB.geo.toLatLon(map, pl.x, pl.y);
    if (ll) { pl.lat = ll.lat; pl.lon = ll.lon; } else { delete pl.lat; delete pl.lon; }
  };

  MapView.prototype.applyTransform = function () {
    this.vp.setAttribute('transform', 'translate(' + this.tx + ',' + this.ty + ') scale(' + this.scale + ')');
  };

  MapView.prototype.zoomAt = function (cx, cy, f) {
    const r = this.svg.getBoundingClientRect();
    const px = cx - r.left, py = cy - r.top;
    const ns = Math.min(8, Math.max(0.05, this.scale * f));
    const k = ns / this.scale;
    this.tx = px - (px - this.tx) * k;
    this.ty = py - (py - this.ty) * k;
    this.scale = ns;
    this.applyTransform();
  };

  MapView.prototype.fit = function () {
    const map = this.activeMap();
    if (!map) return;
    const r = this.wrap.getBoundingClientRect();
    if (!r.width) return;
    const pad = 30;
    const s = Math.min((r.width - pad * 2) / map.width, (r.height - pad * 2) / map.height);
    this.scale = Math.max(0.05, Math.min(4, s));
    this.tx = (r.width - map.width * this.scale) / 2;
    this.ty = (r.height - map.height * this.scale) / 2;
    this.applyTransform();
  };

  MapView.prototype.startPlacing = function (id) {
    this.placingId = id;
    this.wrap.classList.add('placing');
    WB.toast('在底图上单击即可放置该单位（按 Esc 取消）');
  };
  MapView.prototype.stopPlacing = function () {
    this.placingId = null;
    this.wrap.classList.remove('placing');
  };

  MapView.prototype.focusUnit = function (id) {
    const map = this.activeMap();
    const hit = WB.tree.find(id);
    if (!map || !hit) return;
    const pl = hit.unit.placement && hit.unit.placement[map.id];
    if (!pl) { WB.toast('该单位尚未标绘在当前地图上', 'err'); return; }
    const r = this.wrap.getBoundingClientRect();
    this.tx = r.width / 2 - pl.x * map.width * this.scale;
    this.ty = r.height / 2 - pl.y * map.height * this.scale;
    this.applyTransform();
  };

  MapView.prototype.render = function (keepView) {
    const self = this;
    const map = this.activeMap();
    this.gGrid.innerHTML = '';
    this.gLines.innerHTML = '';
    this.gUnits.innerHTML = '';

    if (!map) {
      this.svg.style.display = 'none';
      this.empty.style.display = 'flex';
      this.empty.innerHTML = '';
      this.empty.appendChild(WB.el('div', { text: '还没有地图底图' }));
      this.empty.appendChild(WB.el('button', {
        class: 'btn primary', text: '导入地图图片', onclick: function () { WB.emit('action:importMap'); },
      }));
      this.empty.appendChild(WB.el('div', { class: 'muted tiny', text: '支持 PNG / JPG / WebP / SVG，可拖入图片文件' }));
      return;
    }
    this.svg.style.display = '';
    this.empty.style.display = 'none';

    /* 底图 */
    if (this.imgMapId !== map.id) {
      this.gImage.innerHTML = '';
      this.imgEl = WB.svgEl('image', {
        class: 'map-image', x: 0, y: 0, width: map.width, height: map.height,
        href: WB.api.mapUrl(WB.state.folder, map.file),
      });
      this.gImage.appendChild(this.imgEl);
      this.imgMapId = map.id;
      keepView = false;
    }

    /* 经纬网格 */
    if (this.opts.showGrid && WB.geo.isCalibrated(map)) this.drawGrid(map);

    /* 单位 */
    const placed = [];
    WB.tree.walk(WB.state.order.forces, function (u, parent) {
      const pl = u.placement && u.placement[map.id];
      if (pl) placed.push({ u: u, pl: pl, parent: parent });
    });
    const posOf = {};
    placed.forEach(function (p) { posOf[p.u.id] = p.pl; });

    if (this.opts.showLines) {
      placed.forEach(function (p) {
        if (!p.parent) return;
        const pp = posOf[p.parent.id];
        if (!pp) return;
        self.gLines.appendChild(WB.svgEl('line', {
          class: 'cmd-line',
          x1: pp.x * map.width, y1: pp.y * map.height,
          x2: p.pl.x * map.width, y2: p.pl.y * map.height,
        }));
      });
    }

    placed.forEach(function (p) {
      const g = WB.svgEl('g', {
        class: 'map-unit' + (WB.state.selectedId === p.u.id ? ' selected' : ''),
        'data-id': p.u.id,
        transform: 'translate(' + (p.pl.x * map.width) + ',' + (p.pl.y * map.height) + ') scale(' + self.opts.symScale + ')',
      });
      g.appendChild(WB.svgEl('circle', { class: 'sel-ring', r: 42 }));
      g.appendChild(WB.svgEl('g', {
        html: WB.symbols.group(p.u, { showName: self.opts.showNames, nameClass: 'map-label' }),
      }));
      self.gUnits.appendChild(g);
    });

    if (!keepView) this.fit(); else this.applyTransform();
  };

  MapView.prototype.drawGrid = function (map) {
    const k = cal(map);
    if (!k) return;
    const steps = [0.001, 0.005, 0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30];
    const lonSpan = Math.abs(k.seLon - k.nwLon);
    const latSpan = Math.abs(k.nwLat - k.seLat);
    const step = steps.find(function (s) { return Math.max(lonSpan, latSpan) / s <= 10; }) || 30;
    const minLon = Math.min(k.nwLon, k.seLon), maxLon = Math.max(k.nwLon, k.seLon);
    const minLat = Math.min(k.nwLat, k.seLat), maxLat = Math.max(k.nwLat, k.seLat);

    const self = this;
    function addLine(isLon, v) {
      const t = isLon ? (v - k.nwLon) / (k.seLon - k.nwLon) : (v - k.nwLat) / (k.seLat - k.nwLat);
      if (t < 0 || t > 1) return;
      if (isLon) {
        const x = t * map.width;
        self.gGrid.appendChild(WB.svgEl('line', { x1: x, y1: 0, x2: x, y2: map.height }));
        self.gGrid.appendChild(WB.svgEl('text', { x: x + 3, y: 12, text: v.toFixed(step < 0.1 ? 2 : (step < 1 ? 1 : 0)) + '°' }));
      } else {
        const y = t * map.height;
        self.gGrid.appendChild(WB.svgEl('line', { x1: 0, y1: y, x2: map.width, y2: y }));
        self.gGrid.appendChild(WB.svgEl('text', { x: 3, y: y - 3, text: v.toFixed(step < 0.1 ? 2 : (step < 1 ? 1 : 0)) + '°' }));
      }
    }
    for (let v = Math.ceil(minLon / step) * step; v <= maxLon; v += step) addLine(true, +v.toFixed(6));
    for (let v = Math.ceil(minLat / step) * step; v <= maxLat; v += step) addLine(false, +v.toFixed(6));
  };

  MapView.prototype.markSelected = function () {
    const id = WB.state.selectedId;
    Array.prototype.forEach.call(this.gUnits.children, function (g) {
      g.classList.toggle('selected', g.getAttribute('data-id') === id);
    });
  };

  /** 导出当前地图为 PNG */
  MapView.prototype.exportPNG = function (scale) {
    const map = this.activeMap();
    if (!map) { WB.toast('没有可导出的地图', 'err'); return Promise.resolve(); }
    scale = scale || 2;
    const self = this;
    const url = WB.api.mapUrl(WB.state.folder, map.file);
    return fetch(url).then(function (r) { return r.blob(); }).then(function (blob) {
      return new Promise(function (resolve) {
        const fr = new FileReader();
        fr.onload = function () { resolve(fr.result); };
        fr.readAsDataURL(blob);
      });
    }).then(function (dataUrl) {
      const clone = self.svg.cloneNode(true);
      const vp = clone.querySelector('g');
      if (vp) vp.setAttribute('transform', '');
      clone.setAttribute('viewBox', '0 0 ' + map.width + ' ' + map.height);
      clone.setAttribute('width', map.width);
      clone.setAttribute('height', map.height);
      const img = clone.querySelector('image');
      if (img) img.setAttribute('href', dataUrl);
      const st = WB.svgEl('style', { text: WB.theme.varsCss('svg') + WB.theme.svgCss() });
      clone.insertBefore(st, clone.firstChild);
      return WB.svgToPng(clone, map.width * scale, map.height * scale, (WB.state.project.name || 'map') + '-地图.png');
    });
  };

  /* ---------------- 标定对话框 ---------------- */
  function openCalibrate(map) {
    const c = map.calibration || (map.calibration = { enabled: false, nw: { lat: '', lon: '' }, se: { lat: '', lon: '' } });
    c.nw = c.nw || { lat: '', lon: '' };
    c.se = c.se || { lat: '', lon: '' };
    const nwLat = WB.el('input', { type: 'number', step: 'any', value: c.nw.lat, placeholder: '如 49.5' });
    const nwLon = WB.el('input', { type: 'number', step: 'any', value: c.nw.lon, placeholder: '如 8.2' });
    const seLat = WB.el('input', { type: 'number', step: 'any', value: c.se.lat, placeholder: '如 47.9' });
    const seLon = WB.el('input', { type: 'number', step: 'any', value: c.se.lon, placeholder: '如 11.6' });
    const enabled = WB.el('input', { type: 'checkbox', checked: c.enabled });

    const body = WB.el('div', null, [
      WB.el('div', { class: 'muted tiny', style: { marginBottom: '10px' }, text:
        '输入底图左上角（西北）与右下角（东南）的经纬度，程序即可把底图坐标换算成真实经纬度。' +
        '假设底图上北下南、左西右东。' }),
      WB.el('label', { class: 'check', style: { marginBottom: '10px' } }, [enabled, WB.el('span', { text: '启用经纬度标定' })]),
      WB.el('div', { class: 'grid2' }, [
        field('左上角 纬度 Lat', nwLat), field('左上角 经度 Lon', nwLon),
        field('右下角 纬度 Lat', seLat), field('右下角 经度 Lon', seLon),
      ]),
      WB.el('div', { class: 'muted tiny', text: '提示：纬度北纬为正、南纬为负；经度东经为正、西经为负。' }),
    ]);

    WB.modal({
      title: '地图标定 — ' + map.name,
      body: body,
      buttons: [
        { label: '取消' },
        {
          label: '确定', kind: 'primary',
          onClick: function () {
            c.enabled = enabled.checked;
            c.nw = { lat: nwLat.value, lon: nwLon.value };
            c.se = { lat: seLat.value, lon: seLon.value };
            WB.markDirty();
            WB.emit('map:changed');
            return true;
          },
        },
      ],
    });
  }
  function field(label, input) {
    return WB.el('label', { class: 'field' }, [WB.el('span', { text: label }), input]);
  }

  WB.mapview = {
    create: function (host) { return new MapView(host); },
    openCalibrate: openCalibrate,
  };
})();

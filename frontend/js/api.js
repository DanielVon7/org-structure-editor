/* 本地服务接口封装 */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});

  async function request(method, url, body) {
    const opt = { method: method, headers: {} };
    if (body !== undefined) {
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(body);
    }
    const res = await fetch(url, opt);
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = { error: text }; }
    if (!res.ok) throw new Error((data && data.error) || ('请求失败 ' + res.status));
    return data;
  }

  WB.api = {
    types: () => request('GET', '/api/types'),
    saveTypes: (payload) => request('PUT', '/api/types', payload),
    templates: () => request('GET', '/api/templates'),
    template: (id) => request('GET', '/api/templates/' + encodeURIComponent(id)),
    saveTemplate: (payload) => request('POST', '/api/templates', payload),
    deleteTemplate: (id) => request('DELETE', '/api/templates/' + encodeURIComponent(id)),
    listProjects: () => request('GET', '/api/projects'),
    createProject: (name, templates) => request('POST', '/api/projects', { name: name, templates: templates || [] }),
    load: (name) => request('GET', '/api/projects/' + encodeURIComponent(name)),
    save: (name, project, order) => request('PUT', '/api/projects/' + encodeURIComponent(name), { project: project, order: order }),
    rename: (name, newName) => request('POST', '/api/projects/' + encodeURIComponent(name) + '/rename', { name: newName }),
    remove: (name) => request('DELETE', '/api/projects/' + encodeURIComponent(name)),
    addMap: (name, payload) => request('POST', '/api/projects/' + encodeURIComponent(name) + '/maps', payload),
    deleteMap: (name, id) => request('DELETE', '/api/projects/' + encodeURIComponent(name) + '/maps/' + encodeURIComponent(id)),
    mapUrl: (folder, file) => '/files/' + encodeURIComponent(folder) + '/' + file.split('/').map(encodeURIComponent).join('/'),
    exportUrl: (name, kind) => '/api/projects/' + encodeURIComponent(name) + '/export/' + kind,
  };

  /** 触发浏览器下载（走后端生成的二进制文件） */
  WB.download = function (url) {
    const a = document.createElement('a');
    a.href = url;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 1500);
  };
})();

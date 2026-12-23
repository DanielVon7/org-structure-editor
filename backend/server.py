# -*- coding: utf-8 -*-
"""
组织架构编辑器本地服务（仅使用 Python 标准库，无需安装任何依赖）。

启动：  python backend/server.py [--port 8765] [--open]
浏览器打开 http://127.0.0.1:8765
"""
import argparse
import json
import mimetypes
import socket
import sys
import threading
import traceback
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import exporters  # noqa: E402
import store  # noqa: E402

FRONTEND = store.ROOT / "frontend"
MAX_BODY = 80 * 1024 * 1024

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")


class Handler(BaseHTTPRequestHandler):
    server_version = "ORBATEditor/1.0"
    protocol_version = "HTTP/1.1"

    # ---------------------------------------------------------- 基础工具
    def log_message(self, fmt, *args):
        if self.server.verbose:
            sys.stdout.write("  %s\n" % (fmt % args))

    def send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_bytes(self, data, ctype, filename=None, status=200):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        if filename:
            quoted = urllib.parse.quote(filename)
            self.send_header("Content-Disposition",
                             "attachment; filename*=UTF-8''%s" % quoted)
        self.end_headers()
        self.wfile.write(data)

    def send_file(self, path):
        try:
            data = path.read_bytes()
        except (FileNotFoundError, IsADirectoryError):
            return self.send_json({"error": "not found"}, 404)
        ctype = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
        if ctype.startswith(("text/", "application/javascript", "application/json")):
            ctype += "; charset=utf-8"
        self.send_bytes(data, ctype)

    def check_origin(self, method):
        """写操作只接受同源请求，防止别的网站借浏览器调用本服务（CSRF）。"""
        if method in ("GET", "HEAD"):
            return
        origin = self.headers.get("Origin")
        if not origin:
            return
        host = self.headers.get("Host") or ""
        if origin not in ("http://" + host, "https://" + host):
            raise store.ApiError("跨站请求被拒绝", 403)

    def read_body(self):
        raw_len = self.headers.get("Content-Length")
        try:
            length = int(raw_len) if raw_len is not None else 0
        except ValueError:
            raise store.ApiError("Content-Length 非法", 400)
        if length < 0:
            raise store.ApiError("Content-Length 非法", 400)
        if length > MAX_BODY:
            raise store.ApiError("请求体过大", 413)
        ctype = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if length and ctype != "application/json":
            raise store.ApiError("请求必须使用 application/json", 415)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            return json.loads(raw.decode("utf-8"))
        except Exception:
            raise store.ApiError("请求 JSON 格式错误")

    # ---------------------------------------------------------- 路由
    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def do_PUT(self):
        self.route("PUT")

    def do_DELETE(self):
        self.route("DELETE")

    def route(self, method):
        try:
            self.check_origin(method)
            parsed = urllib.parse.urlparse(self.path)
            parts = [urllib.parse.unquote(p) for p in parsed.path.strip("/").split("/") if p]
            if not parts:
                return self.send_file(FRONTEND / "index.html")
            head = parts[0]

            if head == "api":
                return self.route_api(method, parts[1:])
            if head == "files" and len(parts) >= 3:
                # /files/<项目>/maps/<文件名>
                d = store.project_dir(parts[1])
                rel = Path(*parts[2:])
                target = (d / rel).resolve()
                if d.resolve() not in target.parents:
                    raise store.ApiError("非法路径", 403)
                return self.send_file(target)
            # 静态资源
            rel = Path(*parts)
            target = (FRONTEND / rel).resolve()
            if FRONTEND.resolve() not in target.parents and target != FRONTEND.resolve():
                raise store.ApiError("非法路径", 403)
            if target.is_dir():
                return self.send_file(FRONTEND / "index.html")
            return self.send_file(target)
        except store.ApiError as e:
            self.send_json({"error": e.message}, e.status)
        except BrokenPipeError:
            pass
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            self.send_json({"error": "服务器内部错误：%s" % e}, 500)

    def route_api(self, method, parts):
        if not parts:
            raise store.ApiError("缺少接口路径", 404)
        res = parts[0]

        if res == "health":
            return self.send_json({"ok": True, "root": str(store.ROOT)})

        if res == "types":
            if method == "GET":
                return self.send_json(store.load_types())
            if method == "PUT":
                return self.send_json(store.save_types(self.read_body()))

        if res == "templates":
            if method == "GET" and len(parts) == 1:
                return self.send_json(store.list_templates())
            if method == "GET" and len(parts) == 2:
                return self.send_json(store.get_template(parts[1]))
            if method == "POST" and len(parts) == 1:
                return self.send_json(store.save_template(self.read_body()))
            if method == "DELETE" and len(parts) == 2:
                return self.send_json(store.delete_template(parts[1]))

        if res == "projects":
            if method == "GET" and len(parts) == 1:
                return self.send_json(store.list_projects())
            if method == "POST" and len(parts) == 1:
                body = self.read_body()
                return self.send_json(store.new_project(body.get("name"), body.get("templates") or []), 201)
            if len(parts) >= 2:
                name = parts[1]
                tail = parts[2:]
                if not tail:
                    if method == "GET":
                        return self.send_json(store.load_project(name))
                    if method == "PUT":
                        body = self.read_body()
                        return self.send_json(store.save_project(name, body.get("project") or {},
                                                                 body.get("order") or {}))
                    if method == "DELETE":
                        return self.send_json(store.delete_project(name))
                if tail == ["rename"] and method == "POST":
                    return self.send_json(store.rename_project(name, self.read_body().get("name")))
                if tail == ["maps"] and method == "POST":
                    body = self.read_body()
                    return self.send_json(store.add_map(
                        name, filename=body.get("filename"), data_url=body.get("dataUrl"),
                        path=body.get("path"), label=body.get("label")), 201)
                if len(tail) == 2 and tail[0] == "maps" and method == "DELETE":
                    return self.send_json(store.delete_map(name, tail[1]))
                if tail and tail[0] == "export" and method == "GET":
                    kind = tail[1] if len(tail) > 1 else ""
                    if kind == "excel":
                        data, ctype, fname = exporters.export_excel(name)
                    elif kind == "zip":
                        data, ctype, fname = exporters.export_zip(name)
                    elif kind == "html":
                        data, ctype, fname = exporters.build_offline_html(name)
                    else:
                        raise store.ApiError("未知导出类型", 404)
                    return self.send_bytes(data, ctype, fname)

        raise store.ApiError("未知接口：%s %s" % (method, "/".join(parts)), 404)


def pick_port(preferred):
    for port in range(preferred, preferred + 40):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    raise SystemExit("找不到可用端口")


def main():
    ap = argparse.ArgumentParser(description="组织架构编辑器本地服务")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--open", action="store_true", help="启动后自动打开浏览器")
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args()

    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

    store.PROJECTS.mkdir(parents=True, exist_ok=True)
    port = pick_port(args.port)
    httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    httpd.verbose = args.verbose
    url = "http://127.0.0.1:%d" % port
    print("=" * 56)
    print("  组织架构编辑器已启动")
    print("  访问地址： %s" % url)
    print("  数据目录： %s" % store.PROJECTS)
    print("  按 Ctrl+C 停止服务")
    print("=" * 56)
    if args.open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n服务已停止")


if __name__ == "__main__":
    main()

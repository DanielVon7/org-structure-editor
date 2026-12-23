# -*- coding: utf-8 -*-
"""
数据存取层：所有军队数据以 JSON 文本文件形式保存在 data/projects/<项目名>/ 下。

目录结构：
    data/projects/<项目名>/
        project.json   项目元信息（主题、地图列表、视图设置）
        order.json     编制数据（部队 → 单位树）
        maps/          地图底图文件
"""
import base64
import io
import json
import re
import shutil
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
PROJECTS = DATA / "projects"
TEMPLATES = DATA / "templates"
TYPES_FILE = DATA / "types.json"

MAX_MAP_BYTES = 60 * 1024 * 1024
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg"}

RESERVED_WIN = {"CON", "PRN", "AUX", "NUL"} | {"COM%d" % i for i in range(1, 10)} | {"LPT%d" % i for i in range(1, 10)}
BUILTIN_TEMPLATES = {"nato", "russia", "usa", "japan", "uk", "china"}
TID_RE = re.compile(r"^[0-9A-Za-z_\-一-鿿]{1,60}$")


class ApiError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.message = message
        self.status = status


def now_iso():
    return time.strftime("%Y-%m-%d %H:%M:%S")


def safe_name(name):
    """项目名清洗：禁止路径穿越与非法字符。"""
    name = (name or "").strip()
    if not name:
        raise ApiError("项目名不能为空")
    name = re.sub(r'[\\/:*?"<>|\x00-\x1f]', "_", name)
    name = name.strip(". ")
    if not name or name in (".", ".."):
        raise ApiError("项目名非法")
    if len(name) > 60:
        name = name[:60]
    if name.split(".")[0].upper() in RESERVED_WIN:
        raise ApiError("名称不能使用 Windows 保留名：%s" % name)
    return name


def safe_template_id(tid):
    """模板编号只允许字母数字下划线连字符与中文，杜绝路径穿越。"""
    tid = (tid or "").strip()
    if not TID_RE.match(tid):
        raise ApiError("模板编号非法：%s" % tid, 400)
    return tid


def project_dir(name):
    d = PROJECTS / safe_name(name)
    if not d.is_dir():
        raise ApiError("项目不存在：%s" % name, 404)
    return d


def read_json(path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        if default is None:
            raise ApiError("文件缺失：%s" % path.name, 404)
        return default
    except json.JSONDecodeError as e:
        raise ApiError("JSON 解析失败 %s：%s" % (path.name, e), 500)


def write_json(path, obj):
    """原子写入：先写临时文件再替换，避免中途断电损坏数据。"""
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


# ---------------------------------------------------------------- 类型字典 / 模板
def load_types():
    return read_json(TYPES_FILE)


def save_types(payload):
    """保存全局默认类型字典（新项目以此为起点）。"""
    if not isinstance(payload, dict):
        raise ApiError("类型字典格式非法")
    for key in ("branches", "sides", "levels", "symbols"):
        if key in payload and not isinstance(payload[key], list):
            raise ApiError("类型字典字段 %s 必须是数组" % key)
    cur = read_json(TYPES_FILE, {})
    for key in ("branches", "sides", "levels", "symbols", "readiness", "_说明"):
        if key in payload:
            cur[key] = payload[key]
    write_json(TYPES_FILE, cur)
    return cur


def list_templates():
    out = []
    if TEMPLATES.is_dir():
        for p in sorted(TEMPLATES.glob("*.json")):
            try:
                t = json.loads(p.read_text(encoding="utf-8-sig"))
            except Exception:
                continue
            out.append({
                "id": t.get("id") or p.stem,
                "label": t.get("label", p.stem),
                "country": t.get("country", ""),
                "side": t.get("side", "blue"),
                "description": t.get("description", ""),
                "unitCount": _count_units(t.get("units", [])),
                "builtin": (t.get("id") or p.stem) in BUILTIN_TEMPLATES,
            })
    return out


def get_template(tid):
    tid = safe_template_id(tid)
    p = TEMPLATES / ("%s.json" % tid)
    if not p.is_file():
        raise ApiError("模板不存在：%s" % tid, 404)
    return read_json(p)


def save_template(payload):
    """把当前选中部队另存为模板。"""
    label = safe_name(payload.get("label"))
    tid = payload.get("id") or label
    tid = safe_template_id(re.sub(r"[^0-9A-Za-z_\-一-鿿]", "_", tid))
    if tid in BUILTIN_TEMPLATES:
        raise ApiError("内置模板不能覆盖：%s，请换一个名称" % tid, 409)
    units = payload.get("units", [])
    if not isinstance(units, list):
        raise ApiError("模板内容非法")
    tpl = {
        "id": tid,
        "label": label,
        "country": payload.get("country", ""),
        "side": payload.get("side", "blue"),
        "description": payload.get("description", ""),
        "units": units,
    }
    TEMPLATES.mkdir(parents=True, exist_ok=True)
    write_json(TEMPLATES / ("%s.json" % tid), tpl)
    return {"id": tid, "label": label}


def delete_template(tid):
    tid = safe_template_id(tid)
    if tid in BUILTIN_TEMPLATES:
        raise ApiError("内置模板不能删除：%s" % tid, 409)
    p = TEMPLATES / ("%s.json" % tid)
    if not p.is_file():
        raise ApiError("模板不存在", 404)
    p.unlink()
    return {"ok": True}


def _count_units(units):
    return sum(1 + _count_units(u.get("children", [])) for u in units)


# ---------------------------------------------------------------- 项目
def list_projects():
    PROJECTS.mkdir(parents=True, exist_ok=True)
    out = []
    for d in sorted(PROJECTS.iterdir()):
        if not d.is_dir():
            continue
        pj = d / "project.json"
        if not pj.is_file():
            continue
        try:
            meta = json.loads(pj.read_text(encoding="utf-8-sig"))
        except Exception:
            continue
        try:
            order = json.loads((d / "order.json").read_text(encoding="utf-8-sig"))
            forces = order.get("forces", [])
            unit_count = sum(_count_units(f.get("units", [])) for f in forces)
        except Exception:
            forces, unit_count = [], 0
        out.append({
            "name": meta.get("name", d.name),
            "folder": d.name,
            "updatedAt": meta.get("updatedAt", ""),
            "createdAt": meta.get("createdAt", ""),
            "forceCount": len(forces),
            "unitCount": unit_count,
            "mapCount": len(meta.get("maps", [])),
        })
    out.sort(key=lambda x: x.get("updatedAt") or "", reverse=True)
    return out


def new_project(name, template_ids=None):
    name = safe_name(name)
    d = PROJECTS / name
    if d.exists():
        raise ApiError("同名项目已存在：%s" % name, 409)
    tpls = [get_template(tid) for tid in (template_ids or [])]   # 先全部校验，失败不会留下空目录
    (d / "maps").mkdir(parents=True, exist_ok=True)
    forces = []
    for t in tpls:
        forces.append({
            "id": "f_" + uuid.uuid4().hex[:8],
            "name": t.get("label", ""),
            "country": t.get("country", ""),
            "side": t.get("side", "blue"),
            "notes": t.get("description", ""),
            "collapsed": False,
            "units": _stamp_ids(t.get("units", [])),
        })
    meta = {
        "name": name,
        "version": 1,
        "createdAt": now_iso(),
        "updatedAt": now_iso(),
        "theme": {"preset": "light", "custom": {}},
        "view": {"layout": "down", "chartZoom": 1},
        "maps": [],
        "activeMapId": "",
    }
    order = {"version": 1, "forces": forces}
    write_json(d / "project.json", meta)
    write_json(d / "order.json", order)
    return load_project(name)


def _stamp_ids(units):
    out = []
    for u in units:
        node = dict(u)
        node["id"] = "u_" + uuid.uuid4().hex[:8]
        node.setdefault("collapsed", False)
        node["children"] = _stamp_ids(node.get("children", []))
        out.append(node)
    return out


def load_project(name):
    d = project_dir(name)
    meta = read_json(d / "project.json", {})
    order = read_json(d / "order.json", {"version": 1, "forces": []})
    meta.setdefault("maps", [])
    meta.setdefault("theme", {"preset": "light", "custom": {}})
    meta.setdefault("view", {"layout": "down", "chartZoom": 1})
    meta["folder"] = d.name
    return {"project": meta, "order": order}


def save_project(name, project, order):
    d = project_dir(name)
    if not isinstance(order, dict) or not isinstance(order.get("forces"), list):
        raise ApiError("编制数据格式非法")
    old = read_json(d / "project.json", {})
    meta = dict(old)
    for k in ("name", "theme", "view", "maps", "activeMapId", "types"):
        if k in project:
            meta[k] = project[k]
    meta["name"] = safe_name(project.get("name", meta.get("name", d.name)))
    meta["version"] = 1
    meta["createdAt"] = old.get("createdAt") or now_iso()
    meta["updatedAt"] = now_iso()
    # 地图条目必须仍对应实际文件
    maps = []
    for m in meta.get("maps", []):
        if not isinstance(m, dict):
            continue
        f = m.get("file", "")
        if f and (d / f).is_file():
            maps.append(m)
    meta["maps"] = maps
    write_json(d / "project.json", meta)
    order["version"] = 1
    write_json(d / "order.json", order)
    return {"name": meta["name"], "updatedAt": meta["updatedAt"], "mapCount": len(maps)}


def rename_project(name, new_name):
    d = project_dir(name)
    new_name = safe_name(new_name)
    target = PROJECTS / new_name
    if target.exists():
        raise ApiError("同名项目已存在：%s" % new_name, 409)
    d.rename(target)
    meta = read_json(target / "project.json", {})
    meta["name"] = new_name
    meta["updatedAt"] = now_iso()
    write_json(target / "project.json", meta)
    return {"name": new_name}


def delete_project(name):
    d = project_dir(name)
    shutil.rmtree(d)
    return {"ok": True}


# ---------------------------------------------------------------- 地图文件
def add_map(name, filename=None, data_url=None, path=None, label=None):
    """导入地图底图：支持上传（base64 dataURL）或从服务器本地路径复制。"""
    d = project_dir(name)
    maps_dir = d / "maps"
    maps_dir.mkdir(exist_ok=True)

    if path:
        src = Path(path)
        if not src.is_file():
            raise ApiError("找不到文件：%s" % path, 404)
        if src.suffix.lower() not in IMAGE_EXT:
            raise ApiError("不支持的图片格式：%s" % src.suffix)
        if src.stat().st_size > MAX_MAP_BYTES:
            raise ApiError("图片过大（上限 60MB）")
        raw = src.read_bytes()
        orig = src.name
    elif data_url:
        if "," not in data_url:
            raise ApiError("图片数据格式非法")
        head, b64 = data_url.split(",", 1)
        m = re.search(r"image/([a-zA-Z0-9+.-]+)", head)
        ext = "." + (m.group(1).lower().replace("jpeg", "jpg") if m else "png")
        if ext == ".svg+xml":
            ext = ".svg"
        if ext not in IMAGE_EXT:
            raise ApiError("不支持的图片格式：%s" % ext)
        try:
            raw = base64.b64decode(b64)
        except Exception:
            raise ApiError("图片数据解码失败")
        if len(raw) > MAX_MAP_BYTES:
            raise ApiError("图片过大（上限 60MB）")
        orig = filename or ("map" + ext)
        if Path(orig).suffix.lower() not in IMAGE_EXT:
            orig = Path(orig).stem + ext
    else:
        raise ApiError("缺少图片数据")

    mid = "m_" + uuid.uuid4().hex[:8]
    stored = "%s%s" % (mid, Path(orig).suffix.lower())
    size = image_size(maps_dir / stored, raw)
    if not size:
        raise ApiError("无法识别图片尺寸，请改用 PNG/JPG/WebP，或在 SVG 中写明 width/height")
    w, h = size
    (maps_dir / stored).write_bytes(raw)

    meta = read_json(d / "project.json", {})
    maps = meta.get("maps", [])
    entry = {
        "id": mid,
        "name": label or Path(orig).stem,
        "file": "maps/" + stored,
        "width": w,
        "height": h,
        "calibration": {"enabled": False, "nw": {"lat": "", "lon": ""}, "se": {"lat": "", "lon": ""}},
    }
    maps.append(entry)
    meta["maps"] = maps
    meta["activeMapId"] = mid
    meta["updatedAt"] = now_iso()
    write_json(d / "project.json", meta)
    return entry


def delete_map(name, map_id):
    d = project_dir(name)
    meta = read_json(d / "project.json", {})
    for m in meta.get("maps", []):
        if m.get("id") != map_id:
            continue
        f = (d / (m.get("file") or "")).resolve()
        if d.resolve() in f.parents and f.is_file():
            try:
                f.unlink()
            except OSError:
                pass
    maps = [m for m in meta.get("maps", []) if m.get("id") != map_id]
    meta["maps"] = maps
    if meta.get("activeMapId") == map_id:
        meta["activeMapId"] = maps[0]["id"] if maps else ""
    write_json(d / "project.json", meta)
    return {"maps": maps, "activeMapId": meta["activeMapId"]}


def svg_size(raw):
    """从 SVG 头部解析尺寸（width/height 或 viewBox），不解析 XML 实体以避免 XXE。"""
    head = raw[:16384].decode("utf-8", "ignore")
    m = re.search(r"<svg\b[^>]*>", head, re.I | re.S)
    if not m:
        return None
    tag = m.group(0)

    def num(attr):
        mm = re.search(r"(?<![-\w])" + attr + r"""\s*=\s*["']\s*([0-9]*\.?[0-9]+)\s*(?:px)?\s*["']""", tag, re.I)
        return float(mm.group(1)) if mm else None

    w, h = num("width"), num("height")
    if w and h and w > 0 and h > 0:
        return int(round(w)), int(round(h))
    vb = re.search(r"""viewBox\s*=\s*["']\s*(-?[0-9.]+)[,\s]+(-?[0-9.]+)[,\s]+([0-9.]+)[,\s]+([0-9.]+)\s*["']""", tag, re.I)
    if vb:
        vw, vh = float(vb.group(3)), float(vb.group(4))
        if vw > 0 and vh > 0:
            return int(round(vw)), int(round(vh))
    return None


def image_size(path, raw=None):
    """读取图片像素尺寸：优先 PIL，缺失时用纯 Python 解析文件头；识别不了返回 None。"""
    try:
        from PIL import Image
        src = io.BytesIO(raw) if raw is not None else path
        with Image.open(src) as im:
            return im.size[0], im.size[1]
    except Exception:
        pass
    try:
        raw = raw if raw is not None else Path(path).read_bytes()
        if raw[:8] == b"\x89PNG\r\n\x1a\n":
            return int.from_bytes(raw[16:20], "big"), int.from_bytes(raw[20:24], "big")
        if raw[:3] == b"GIF":
            return int.from_bytes(raw[6:8], "little"), int.from_bytes(raw[8:10], "little")
        if raw[:2] == b"BM":
            # 高度为负表示 top-down BMP，取绝对值
            return (abs(int.from_bytes(raw[18:22], "little", signed=True)),
                    abs(int.from_bytes(raw[22:26], "little", signed=True)))
        if raw[:2] == b"\xff\xd8":
            i = 2
            while i < len(raw) - 9:
                if raw[i] != 0xFF:
                    i += 1
                    continue
                marker = raw[i + 1]
                if marker in (0xC0, 0xC1, 0xC2):
                    h = int.from_bytes(raw[i + 5:i + 7], "big")
                    w = int.from_bytes(raw[i + 7:i + 9], "big")
                    return w, h
                seg = int.from_bytes(raw[i + 2:i + 4], "big")
                i += 2 + seg
        if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
            if raw[12:16] == b"VP8 ":
                return (int.from_bytes(raw[26:28], "little") & 0x3FFF,
                        int.from_bytes(raw[28:30], "little") & 0x3FFF)
            if raw[12:16] == b"VP8L":
                b = raw[21:25]
                bits = int.from_bytes(b, "little")
                return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
            if raw[12:16] == b"VP8X" and len(raw) >= 30:
                # 扩展 WebP（带透明通道 / 动图 / 元数据）：24 位小端存 宽-1、高-1
                return (int.from_bytes(raw[24:27], "little") + 1,
                        int.from_bytes(raw[27:30], "little") + 1)
        if b"<svg" in raw[:16384].lower():
            return svg_size(raw)
    except Exception:
        pass
    return None

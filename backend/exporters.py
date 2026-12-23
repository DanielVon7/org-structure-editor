# -*- coding: utf-8 -*-
"""导出功能：Excel 统计表、项目 ZIP、离线可查看 HTML。"""
import base64
import re
import io
import json
import mimetypes
import zipfile
from pathlib import Path

import store

FRONTEND = store.ROOT / "frontend"
MAX_EMBED_MAP = 15 * 1024 * 1024   # 离线 HTML 内嵌底图的体积上限


# ---------------------------------------------------------------- 汇总计算
def walk(units, parent_path="", depth=0):
    for u in units:
        path = (parent_path + " / " if parent_path else "") + str(u.get("name", ""))
        yield u, path, depth
        for item in walk(u.get("children", []), path, depth + 1):
            yield item


def safe_int(v):
    """人数/装备数可能是「约3000」「3000人」这类文本，导出时容错取整。"""
    if isinstance(v, bool):
        return 0
    if isinstance(v, (int, float)):
        return int(v)
    try:
        return int(float(str(v).strip().replace(",", "")))
    except (TypeError, ValueError):
        m = re.search(r"-?\d+(?:\.\d+)?", str(v or ""))
        return int(float(m.group(0))) if m else 0


FORMULA_PREFIX = ("=", "+", "-", "@", "\t", "\r")


def cell_text(v):
    """CSV 没有单元格类型，只能给 = + - @ 开头的文本加单引号前缀，防止 Excel 当公式执行。"""
    t = "" if v is None else str(v)
    if t[:1] in FORMULA_PREFIX:
        return "'" + t
    return t


def append_row(ws, values):
    """xlsx 追加一行：以 = + - @ 开头的文本强制按字符串写入（data_type='s'），
    既不让 Excel 当公式执行，也不会在单元格里留下可见的 ' 前缀。"""
    ws.append(values)
    row = ws.max_row
    for col, v in enumerate(values, start=1):
        if isinstance(v, str) and v[:1] in FORMULA_PREFIX:
            ws.cell(row=row, column=col).data_type = "s"


def subtree_stats(unit):
    """返回 (人数, 装备编制数, 装备实有数, 下属单位数)。"""
    p = safe_int(unit.get("personnel"))
    a = sum(safe_int(e.get("authorized")) for e in unit.get("equipment", []))
    h = sum(safe_int(e.get("onHand")) for e in unit.get("equipment", []))
    n = 0
    for c in unit.get("children", []):
        cp, ca, ch, cn = subtree_stats(c)
        p += cp
        a += ca
        h += ch
        n += 1 + cn
    return p, a, h, n


def type_label(types, level_id):
    for lv in types.get("levels", []):
        if lv["id"] == level_id:
            return lv["label"]
    return level_id or ""


def sym_label(types, sym_id):
    for s in types.get("symbols", []):
        if s["id"] == sym_id:
            return s["label"]
    return sym_id or ""


def branch_label(types, b_id):
    for b in types.get("branches", []):
        if b["id"] == b_id:
            return b["label"]
    return b_id or ""


def side_label(types, s_id):
    for s in types.get("sides", []):
        if s["id"] == s_id:
            return s["label"]
    return s_id or ""


# ---------------------------------------------------------------- Excel
def project_types(data):
    """项目自带字典优先，否则用全局默认字典。"""
    t = (data.get("project") or {}).get("types")
    if isinstance(t, dict) and t.get("levels"):
        merged = store.load_types()
        for k, v in t.items():
            if isinstance(v, list):
                merged[k] = v
        return merged
    return store.load_types()


def export_excel(name):
    data = store.load_project(name)
    types = project_types(data)
    order = data["order"]
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Font, PatternFill
        from openpyxl.utils import get_column_letter
    except ImportError:
        return export_csv(name, data, types)

    wb = Workbook()
    head_fill = PatternFill("solid", fgColor="DDE5F0")
    head_font = Font(bold=True)

    def style_header(ws, widths):
        for i, w in enumerate(widths, start=1):
            ws.column_dimensions[get_column_letter(i)].width = w
            c = ws.cell(row=1, column=i)
            c.fill = head_fill
            c.font = head_font
            c.alignment = Alignment(vertical="center")
        ws.freeze_panes = "A2"

    # ---- Sheet 1 编制总表
    ws = wb.active
    ws.title = "编制总表"
    headers = ["序号", "部队", "层级路径", "单位名称", "层级", "兵种符号", "军种", "阵营",
               "国家", "本级人数", "含下属总人数", "指挥官", "驻地", "战备",
               "装备编制数", "装备实有数", "下属单位数", "备注"]
    ws.append(headers)
    style_header(ws, [6, 20, 46, 24, 12, 12, 14, 8, 8, 10, 12, 12, 16, 10, 12, 12, 10, 40])
    idx = 0
    equip_totals = {}
    custom_rows = []
    for f in order.get("forces", []):
        for u, path, depth in walk(f.get("units", [])):
            idx += 1
            own_p = safe_int(u.get("personnel"))
            tot_p, tot_a, tot_h, sub_n = subtree_stats(u)
            own_a = sum(safe_int(e.get("authorized")) for e in u.get("equipment", []))
            own_h = sum(safe_int(e.get("onHand")) for e in u.get("equipment", []))
            append_row(ws, [
                idx, f.get("name", ""), path, u.get("name", ""),
                type_label(types, u.get("type")), sym_label(types, u.get("symbol")),
                branch_label(types, u.get("branch")),
                side_label(types, u.get("side") or f.get("side")),
                u.get("country") or f.get("country", ""), own_p, tot_p,
                u.get("commander", ""), u.get("garrison", ""), u.get("readiness", ""),
                own_a, own_h, sub_n, (u.get("notes", "") or "").replace("\n", " "),
            ])
            for c in u.get("custom", []) or []:
                if c.get("label") or c.get("value"):
                    custom_rows.append([f.get("name", ""), path,
                                        c.get("label", ""), c.get("value", "")])
            for e in u.get("equipment", []):
                key = e.get("name", "")
                if not key:
                    continue
                rec = equip_totals.setdefault(key, {"auth": 0, "onhand": 0, "units": 0})
                rec["auth"] += safe_int(e.get("authorized"))
                rec["onhand"] += safe_int(e.get("onHand"))
                rec["units"] += 1

    # ---- Sheet 2 自定义字段
    ws_custom = wb.create_sheet("自定义字段")
    ws_custom.append(["部队", "层级路径", "字段名", "值"])
    style_header(ws_custom, [20, 46, 20, 40])
    for row in custom_rows:
        append_row(ws_custom, row)

    # ---- Sheet 3 装备汇总
    ws2 = wb.create_sheet("装备汇总")
    ws2.append(["装备名称", "编制数合计", "实有数合计", "齐装率", "列装单位数"])
    style_header(ws2, [34, 14, 14, 10, 14])
    for key, rec in sorted(equip_totals.items(), key=lambda kv: -kv[1]["auth"]):
        rate = (rec["onhand"] / rec["auth"]) if rec["auth"] else 0
        append_row(ws2, [key, rec["auth"], rec["onhand"], round(rate, 4), rec["units"]])
        ws2.cell(row=ws2.max_row, column=4).number_format = "0.0%"

    # ---- Sheet 4 统计
    ws3 = wb.create_sheet("统计")
    ws3.append(["维度", "项目", "数值"])
    style_header(ws3, [16, 34, 16])
    by_force, by_branch, by_side = {}, {}, {}
    total_units = 0
    for f in order.get("forces", []):
        fp, fa, fh, fn = 0, 0, 0, 0
        for u, _p, _d in walk(f.get("units", [])):
            total_units += 1
            fp += safe_int(u.get("personnel"))
            b = branch_label(types, u.get("branch"))
            by_branch[b] = by_branch.get(b, 0) + safe_int(u.get("personnel"))
            s = side_label(types, u.get("side") or f.get("side"))
            by_side[s] = by_side.get(s, 0) + safe_int(u.get("personnel"))
        for u in f.get("units", []):
            _p, a, h, _n = subtree_stats(u)
            fa += a
            fh += h
        by_force[f.get("name", "")] = (fp, fa, fh)
    for k, (p, a, h) in by_force.items():
        append_row(ws3, ["按部队", k + " · 人数", p])
        append_row(ws3, ["按部队", k + " · 装备编制数", a])
        append_row(ws3, ["按部队", k + " · 装备实有数", h])
    for k, v in sorted(by_branch.items(), key=lambda kv: -kv[1]):
        append_row(ws3, ["按军种", k + " · 人数", v])
    for k, v in sorted(by_side.items(), key=lambda kv: -kv[1]):
        append_row(ws3, ["按阵营", k + " · 人数", v])
    append_row(ws3, ["合计", "单位总数", total_units])
    append_row(ws3, ["合计", "装备种类数", len(equip_totals)])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", \
        "%s-编制统计.xlsx" % name


def export_csv(name, data, types):
    """没有 openpyxl 时的降级方案：UTF-8 BOM 的 CSV，Excel 可直接打开。"""
    lines = ["部队,层级路径,单位名称,层级,军种,阵营,人数,装备编制数,装备实有数,下属单位数"]
    for f in data["order"].get("forces", []):
        for u, path, _d in walk(f.get("units", [])):
            _p, a, h, n = subtree_stats(u)
            cells = [f.get("name", ""), path, u.get("name", ""), type_label(types, u.get("type")),
                     branch_label(types, u.get("branch")), side_label(types, u.get("side") or f.get("side")),
                     safe_int(u.get("personnel")), a, h, n]
            lines.append(",".join('"%s"' % cell_text(c).replace('"', '""') for c in cells))
    text = "\ufeff" + "\r\n".join(lines)
    return text.encode("utf-8"), "text/csv; charset=utf-8", "%s-编制统计.csv" % name


# ---------------------------------------------------------------- 离线 HTML
def build_offline_html(name):
    data = store.load_project(name)
    types = project_types(data)
    d = store.project_dir(name)

    maps = []
    notes = []
    for m in data["project"].get("maps", []):
        f = d / m.get("file", "")
        if not f.is_file():
            continue
        if f.stat().st_size > MAX_EMBED_MAP:
            notes.append("地图「%s」超过 %d MB，未随离线文件导出（请在原项目中查看）"
                         % (m.get("name", ""), MAX_EMBED_MAP // (1024 * 1024)))
            continue
        mime = mimetypes.guess_type(str(f))[0] or "image/png"
        b64 = base64.b64encode(f.read_bytes()).decode("ascii")
        entry = dict(m)
        entry["dataUrl"] = "data:%s;base64,%s" % (mime, b64)
        maps.append(entry)

    css = "\n".join((FRONTEND / "css" / f).read_text(encoding="utf-8")
                    for f in ("theme.css", "app.css", "svg.css") if (FRONTEND / "css" / f).is_file())
    js_files = ["core.js", "symbols.js", "layout.js", "chart.js", "mapview.js",
                "outline.js", "theme.js", "exporter.js"]
    js = "\n".join((FRONTEND / "js" / f).read_text(encoding="utf-8")
                   for f in js_files if (FRONTEND / "js" / f).is_file())

    payload = {
        "types": types,
        "project": data["project"],
        "order": data["order"],
        "maps": maps,
        "notes": notes,
        "exportedAt": store.now_iso(),
    }
    tpl = (FRONTEND / "offline.html").read_text(encoding="utf-8")
    html = (tpl
            .replace("/*{{CSS}}*/", css.replace("</style", "<\\/style"))
            .replace("/*{{JS}}*/", js.replace("</script", "<\\/script"))
            .replace("/*{{DATA}}*/", json.dumps(payload, ensure_ascii=False).replace("</script", "<\\/script")))
    return html.encode("utf-8"), "text/html; charset=utf-8", "%s-离线查看.html" % name


# ---------------------------------------------------------------- ZIP
def export_zip(name):
    d = store.project_dir(name)
    html_bytes, _mime, html_name = build_offline_html(name)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(d.rglob("*")):
            if p.is_file():
                z.write(p, arcname=str(Path(name) / p.relative_to(d)))
        z.writestr(str(Path(name) / html_name), html_bytes)
        z.writestr(str(Path(name) / "说明.txt"),
                   "项目：%s\n导出时间：%s\n\n"
                   "order.json   编制数据（可用记事本直接编辑）\n"
                   "project.json 项目设置（主题、地图列表）\n"
                   "maps/        地图底图文件\n"
                   "离线查看.html  双击即可查看，无需安装任何软件\n"
                   % (name, store.now_iso()))
    return buf.getvalue(), "application/zip", "%s-项目包.zip" % name

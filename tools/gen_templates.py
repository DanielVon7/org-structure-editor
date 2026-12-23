# -*- coding: utf-8 -*-
"""
内置编制模板生成器（一次性工具）。

运行后在 data/templates/ 下生成 6 个 JSON 模板文件。
生成后的 JSON 就是最终数据源，可以直接用记事本修改，不必再跑本脚本。

用法：  python tools/gen_templates.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "templates"


def u(name, level, symbol, branch=None, personnel=0, equip=None, children=None,
      garrison="", readiness="现役", notes="", custom=None):
    """构造一个单位节点。equip: [(名称, 编制数, 实有数)]"""
    branch = branch or {
        "navy_surface": "navy", "navy_sub": "navy", "aviation": "air", "uav": "air",
        "radar": "air", "space": "space", "missile": "missile", "logistics": "support",
        "medical": "support", "transport": "support", "airfield": "support", "mp": "support",
        "hq": "joint",
    }.get(symbol, "army")
    node = {
        "name": name,
        "type": level,
        "symbol": symbol,
        "branch": branch,
        "personnel": personnel,
        "commander": "",
        "garrison": garrison,
        "readiness": readiness,
        "equipment": [{"name": n, "authorized": a, "onHand": h} for (n, a, h) in (equip or [])],
        "custom": [{"label": k, "value": v} for (k, v) in (custom or [])],
        "notes": notes,
        "children": children or [],
    }
    return node


def leaf(name, level, symbol, personnel=0, equip=None, **kw):
    return u(name, level, symbol, personnel=personnel, equip=equip, **kw)


# ---------------------------------------------------------------- 北约
def nato():
    de_armor = u("德国第1装甲旅", "brigade", "armor", personnel=5000, garrison="德国 萨克森", children=[
        leaf("第101装甲营", "battalion", "armor", 520, [("豹2A7V 主战坦克", 44, 40), ("美洲狮 步战车", 12, 12)]),
        leaf("第102机步营", "battalion", "mechanized", 620, [("美洲狮 步战车", 44, 41), ("豹2A6 主战坦克", 14, 12)]),
        leaf("第103装甲炮兵营", "battalion", "artillery", 400, [("PzH2000 155mm自行榴弹炮", 18, 17), ("MARS II 火箭炮", 4, 4)]),
        leaf("第104防空营", "battalion", "airdefense", 350, [("IRIS-T SLM 防空系统", 6, 6), ("猎豹 自行高炮", 12, 10)]),
        leaf("第105侦察营", "battalion", "recon", 300, [("Fennek 装甲侦察车", 24, 22), ("苍鹭 TP 无人机", 4, 4)]),
        leaf("第106工兵营", "battalion", "engineer", 380, [("科迪亚克 装甲工程车", 12, 12), ("架桥车", 6, 6)]),
        leaf("旅属后勤支援营", "battalion", "logistics", 450, [("MAN 战术卡车", 90, 86)]),
    ])
    us_abct = u("美国第2机步旅（ABCT）", "brigade", "mechanized", personnel=4700, garrison="德国 维尔塞克", children=[
        leaf("第1装甲营", "battalion", "armor", 420, [("M1A2 SEPv3 主战坦克", 44, 42), ("M2A3 步战车", 6, 6)]),
        leaf("第2装甲营", "battalion", "armor", 420, [("M1A2 SEPv3 主战坦克", 44, 44), ("M2A3 步战车", 6, 6)]),
        leaf("第3机步营", "battalion", "mechanized", 640, [("M2A3 步战车", 60, 57)]),
        leaf("第1骑兵中队", "battalion", "recon", 380, [("M3A3 骑兵战车", 24, 24), ("M1117 装甲车", 12, 11)]),
        leaf("第1装甲炮兵营", "battalion", "artillery", 420, [("M109A7 155mm自行榴弹炮", 18, 18)]),
        leaf("第1工兵营", "battalion", "engineer", 400, [("M1150 突击破障车", 8, 8), ("M9 装甲推土机", 12, 12)]),
        leaf("第1支援营", "battalion", "logistics", 500, [("M978 油罐车", 30, 28), ("FMTV 卡车", 120, 115)]),
        leaf("防空连", "company", "airdefense", 110, [("M-SHORAD 机动近程防空", 4, 4)]),
    ])
    air = u("联合空中作战中心", "command", "hq", branch="air", personnel=900, garrison="德国 拉姆施泰因", children=[
        leaf("第1战斗机中队", "squadron", "aviation", 220, [("F-35A 战斗机", 12, 12)], branch="air"),
        leaf("第2战斗机中队", "squadron", "aviation", 220, [("欧洲战斗机 EF-2000", 12, 11)], branch="air"),
        leaf("预警机中队", "squadron", "radar", 180, [("E-3A 预警机", 4, 4)], branch="air"),
        leaf("空中加油中队", "squadron", "transport", 160, [("A330 MRTT 加油机", 4, 4)], branch="air"),
    ])
    navy = u("常设北约海事群（SNMG1）", "navalsquadron", "navy_surface", personnel=1300, garrison="北海", children=[
        leaf("德国 萨克森级护卫舰 F219", "ship", "navy_surface", 240, [("标准-2 舰空导弹", 32, 32), ("鱼叉 反舰导弹", 8, 8)]),
        leaf("荷兰 七省级护卫舰 F802", "ship", "navy_surface", 200, [("标准-2 舰空导弹", 32, 32)]),
        leaf("英国 23型护卫舰 F231", "ship", "navy_surface", 185, [("鱼叉 反舰导弹", 8, 8), ("战斧 巡航导弹", 16, 16)]),
        leaf("丹麦 尼尔斯·尤尔级护卫舰 F361", "ship", "navy_surface", 130, [("鱼叉 反舰导弹", 8, 8)]),
        leaf("荷兰 补给舰 A832", "ship", "logistics", 190, [("舰载补给物资（吨）", 6000, 6000)]),
    ])
    corps = u("多国陆军军", "corps", "hq", personnel=1800, garrison="德国 哈瑙", children=[de_armor, us_abct, leaf(
        "多国后勤旅", "brigade", "logistics", 2600, [("重型运输车", 160, 150), ("野战医院", 2, 2)])])
    return {
        "id": "nato",
        "label": "北约联合部队",
        "country": "NATO",
        "side": "blue",
        "description": "北约多国联合特遣部队典型编成：多国陆军军 + 联合空中作战中心 + 常设海事群。",
        "units": [
            u("联合特遣部队司令部", "command", "hq", personnel=600, garrison="比利时 蒙斯",
              notes="示例编制：北约指挥链为 军事委员会 → 战略司令部 → 战区/联合特遣部队 → 军 → 旅。",
              children=[corps, air, navy]),
        ],
    }


# ---------------------------------------------------------------- 俄罗斯
def russia():
    def btg(n):
        return u("第%d营级战斗群（BTG）" % n, "battalion", "mechanized", personnel=800, readiness="缺编",
                 equip=[("T-72B3 主战坦克", 10, 9), ("BMP-2 步战车", 30, 27), ("BTR-82A 装甲车", 12, 12),
                        ("2S19 152mm自行榴弹炮", 6, 5), ("120mm 迫击炮", 6, 6), ("铠甲-S1 弹炮合一", 2, 2)],
                 custom=[("编成来源", "摩步营 + 坦克连 + 炮兵营 + 防空连 + 工兵连 + 后勤连")],
                 notes="俄军营级战斗群：约700-900人，以摩步营为基干，加强坦克、炮兵、防空与后勤分队。",
                 children=[
                     leaf("摩步连 ×3", "company", "mechanized", 120, [("BMP-2 步战车", 10, 9)]),
                     leaf("坦克连", "company", "armor", 60, [("T-72B3 主战坦克", 10, 9)]),
                     leaf("自行火炮连", "company", "artillery", 90, [("2S19 152mm自行榴弹炮", 6, 5)]),
                     leaf("防空连", "company", "airdefense", 60, [("铠甲-S1 弹炮合一", 2, 2)]),
                     leaf("工兵连", "company", "engineer", 70, [("装甲工程车", 4, 4)]),
                     leaf("后勤连", "company", "logistics", 80, [("乌拉尔 卡车", 24, 22)]),
                     leaf("无人机排", "platoon", "uav", 25, [("海雕-10 无人机", 4, 4)]),
                 ])

    tank_reg = u("第1近卫坦克团", "regiment", "armor", personnel=1400, children=[
        leaf("第1坦克营", "battalion", "armor", 280, [("T-90M 主战坦克", 31, 29)]),
        leaf("第2坦克营", "battalion", "armor", 280, [("T-90M 主战坦克", 31, 30)]),
        leaf("第3摩步营", "battalion", "mechanized", 420, [("BMP-3 步战车", 30, 28)]),
        leaf("团属炮兵营", "battalion", "artillery", 300, [("2S19 152mm自行榴弹炮", 18, 17)]),
        leaf("防空导弹连", "company", "airdefense", 90, [("铠甲-S1 弹炮合一", 4, 4)]),
    ])
    mr_reg = u("第2近卫摩步团", "regiment", "mechanized", personnel=1600, children=[
        leaf("第1摩步营", "battalion", "mechanized", 420, [("BMP-3 步战车", 30, 29)]),
        leaf("第2摩步营", "battalion", "mechanized", 420, [("BMP-3 步战车", 30, 30)]),
        leaf("第3摩步营", "battalion", "mechanized", 420, [("BMP-3 步战车", 30, 26)]),
        leaf("坦克营", "battalion", "armor", 280, [("T-90M 主战坦克", 31, 28)]),
        leaf("团属炮兵营", "battalion", "artillery", 300, [("2S19 152mm自行榴弹炮", 18, 16)]),
    ])
    tank_div = u("第4近卫坦克师", "division", "armor", personnel=12000, garrison="莫斯科州 纳罗-福明斯克", children=[
        tank_reg, mr_reg,
        leaf("第275自行火炮团", "regiment", "artillery", 1200, [("2S19 152mm自行榴弹炮", 36, 34), ("2S7 203mm自行榴弹炮", 12, 10)]),
        leaf("第49防空导弹团", "regiment", "airdefense", 800, [("S-400 防空系统", 2, 2), ("铠甲-S1 弹炮合一", 6, 6)]),
        leaf("师属侦察营", "battalion", "recon", 300, [("BTR-82A 装甲车", 20, 19)]),
        leaf("师属工兵营", "battalion", "engineer", 350, [("装甲工程车", 16, 15)]),
        leaf("师属后勤保障营", "battalion", "logistics", 500, [("卡玛兹 卡车", 150, 140)]),
    ])
    mr_div = u("第2近卫摩步师", "division", "mechanized", personnel=13000, garrison="列宁格勒州", children=[
        u("第1近卫摩步团", "regiment", "mechanized", personnel=1600, children=[
            leaf("摩步营 ×3", "battalion", "mechanized", 420, [("BMP-3 步战车", 30, 27)]),
            leaf("坦克营", "battalion", "armor", 280, [("T-80BVM 主战坦克", 31, 28)]),
        ]),
        u("第2近卫摩步团", "regiment", "mechanized", personnel=1600, children=[
            leaf("摩步营 ×3", "battalion", "mechanized", 420, [("BMP-3 步战车", 30, 28)]),
            leaf("坦克营", "battalion", "armor", 280, [("T-80BVM 主战坦克", 31, 29)]),
        ]),
        leaf("自行火炮团", "regiment", "artillery", 1200, [("2S19 152mm自行榴弹炮", 36, 33)]),
        leaf("防空导弹团", "regiment", "airdefense", 800, [("S-300PM2 防空系统", 2, 2), ("铠甲-S1 弹炮合一", 6, 6)]),
        leaf("师属侦察营", "battalion", "recon", 300, [("BTR-82A 装甲车", 20, 18)]),
        leaf("师属后勤保障营", "battalion", "logistics", 500, [("卡玛兹 卡车", 150, 138)]),
    ])
    mr_brig = u("第27近卫摩步旅", "brigade", "mechanized", personnel=3800, garrison="列宁格勒州", children=[
        btg(1), btg(2), btg(3),
        leaf("旅属炮兵营", "battalion", "artillery", 320, [("2S19 152mm自行榴弹炮", 18, 17)]),
        leaf("旅属防空导弹营", "battalion", "airdefense", 260, [("铠甲-S1 弹炮合一", 6, 6), ("道尔-M2", 4, 4)]),
        leaf("旅属侦察连", "company", "recon", 110, [("BTR-82A 装甲车", 10, 10)]),
    ])
    army = u("第1近卫坦克集团军", "army", "armor", personnel=48000, garrison="莫斯科", children=[
        tank_div, mr_div, mr_brig,
        leaf("第336火箭炮旅", "brigade", "rocket", 1800, [("BM-21 冰雹 122mm火箭炮", 18, 17), ("龙卷风-G 火箭炮", 12, 12)]),
        leaf("第112导弹旅", "brigade", "missile", 900, [("伊斯坎德尔-M 战术导弹", 12, 12)], branch="missile"),
        leaf("第49防空导弹旅", "brigade", "airdefense", 1200, [("S-300PM2 防空系统", 4, 4), ("铠甲-S1 弹炮合一", 8, 8)]),
        leaf("集团军属工兵旅", "brigade", "engineer", 1500, [("装甲工程车", 30, 28)]),
        leaf("集团军属后勤旅", "brigade", "logistics", 2400, [("卡玛兹 卡车", 320, 300)]),
    ])
    fleet = u("北方舰队", "fleet", "navy_surface", personnel=38000, garrison="北莫尔斯克", children=[
        u("核潜艇大队", "navalsquadron", "navy_sub", personnel=1200, children=[
            leaf("885型 亚森级攻击核潜艇 ×2", "ship", "navy_sub", 170, [("533mm 鱼雷", 30, 30), ("口径 巡航导弹", 16, 16)]),
            leaf("955型 北风之神级战略核潜艇 ×3", "ship", "navy_sub", 180, [("布拉瓦 潜射弹道导弹", 16, 16)]),
        ]),
        u("驱逐舰大队", "navalsquadron", "navy_surface", personnel=900, children=[
            leaf("22350型 戈尔什科夫海军上将号", "ship", "navy_surface", 210, [("口径 巡航导弹", 16, 16), ("锆石 高超音速导弹", 8, 8)]),
            leaf("22350型 卡萨托诺夫海军上将号", "ship", "navy_surface", 210, [("口径 巡航导弹", 16, 16)]),
            leaf("1155型 北莫尔斯克号大型反潜舰", "ship", "navy_surface", 300, [("反潜导弹", 8, 8)]),
        ]),
        u("舰队航空兵大队", "navalsquadron", "aviation", branch="air", personnel=800, children=[
            leaf("伊尔-38N 反潜巡逻机中队", "squadron", "aviation", 200, [("伊尔-38N 反潜巡逻机", 6, 5)]),
            leaf("图-142 远程反潜机中队", "squadron", "aviation", 240, [("图-142 远程反潜机", 4, 4)]),
        ]),
    ])
    air = u("第6空防集团军", "airforce", "aviation", personnel=22000, garrison="圣彼得堡", children=[
        u("第1歼击机航空兵师", "airdivision", "aviation", personnel=3200, children=[
            u("第47歼击机航空兵团", "wing", "aviation", personnel=900, children=[
                leaf("第1中队", "squadron", "aviation", 200, [("苏-35S 战斗机", 12, 12)]),
                leaf("第2中队", "squadron", "aviation", 200, [("苏-30SM 战斗机", 12, 11)]),
            ]),
            u("第2歼击机航空兵团", "wing", "aviation", personnel=900, children=[
                leaf("第1中队", "squadron", "aviation", 200, [("苏-34 战斗轰炸机", 12, 12)]),
                leaf("第2中队", "squadron", "aviation", 200, [("苏-34 战斗轰炸机", 12, 11)]),
            ]),
            leaf("防空导弹团", "regiment", "airdefense", 700, [("S-400 防空系统", 2, 2)]),
        ]),
        u("第2轰炸机航空兵师", "airdivision", "aviation", personnel=2600, children=[
            leaf("图-95MS 战略轰炸机团", "wing", "aviation", 900, [("图-95MS 战略轰炸机", 12, 11), ("KH-101 巡航导弹", 96, 90)]),
            leaf("图-160 战略轰炸机大队", "group", "aviation", 500, [("图-160 战略轰炸机", 4, 4)]),
        ]),
    ])
    return {
        "id": "russia",
        "label": "俄罗斯武装力量（西部方向）",
        "country": "RUS",
        "side": "red",
        "description": "俄军典型编成：集团军 → 师/旅 → 营级战斗群（BTG），含北方舰队与空防集团军。",
        "units": [army, fleet, air],
    }


# ---------------------------------------------------------------- 美国
def usa():
    def abct(n, name):
        return u("%s（ABCT）" % name, "brigade", "armor", personnel=4700, children=[
            leaf("第1装甲营", "battalion", "armor", 420, [("M1A2 SEPv3 主战坦克", 44, 44), ("M2A3 步战车", 6, 6)]),
            leaf("第2装甲营", "battalion", "armor", 420, [("M1A2 SEPv3 主战坦克", 44, 43), ("M2A3 步战车", 6, 6)]),
            leaf("第3机步营", "battalion", "mechanized", 640, [("M2A3 步战车", 60, 58)]),
            leaf("骑兵中队（侦察）", "battalion", "recon", 380, [("M3A3 骑兵战车", 24, 24), ("M1117 装甲车", 12, 12)]),
            leaf("装甲炮兵营", "battalion", "artillery", 420, [("M109A7 155mm自行榴弹炮", 18, 18)]),
            leaf("工兵营", "battalion", "engineer", 400, [("M1150 突击破障车", 8, 8)]),
            leaf("旅支援营", "battalion", "logistics", 520, [("FMTV 卡车", 120, 118)]),
            leaf("防空连", "company", "airdefense", 110, [("M-SHORAD 机动近程防空", 4, 4)]),
            leaf("通信连", "company", "signal", 120, [("战术通信节点", 12, 12)]),
        ])

    def ibct(name):
        return u("%s（IBCT）" % name, "brigade", "infantry", personnel=4400, children=[
            leaf("第1步兵营", "battalion", "infantry", 800, [("M4A1 卡宾枪", 700, 690), ("标枪 反坦克导弹", 12, 12), ("M120 120mm迫击炮", 6, 6)]),
            leaf("第2步兵营", "battalion", "infantry", 800, [("M4A1 卡宾枪", 700, 685), ("标枪 反坦克导弹", 12, 12)]),
            leaf("第3步兵营", "battalion", "infantry", 800, [("M4A1 卡宾枪", 700, 695), ("标枪 反坦克导弹", 12, 12)]),
            leaf("侦察营", "battalion", "recon", 380, [("JLTV 轻型战术车", 24, 24), ("RQ-11 无人机", 12, 12)]),
            leaf("炮兵营", "battalion", "artillery", 420, [("M777A2 155mm牵引榴弹炮", 18, 18)]),
            leaf("工兵连", "company", "engineer", 150, [("反铲装载机", 6, 6)]),
            leaf("旅支援营", "battalion", "logistics", 520, [("FMTV 卡车", 100, 96)]),
            leaf("通信连", "company", "signal", 120, [("战术通信节点", 12, 12)]),
        ])

    def sbct(name):
        return u("%s（SBCT）" % name, "brigade", "mechanized", personnel=4500, children=[
            leaf("第1史崔克步兵营", "battalion", "mechanized", 700, [("M1126 史崔克装甲车", 44, 43)]),
            leaf("第2史崔克步兵营", "battalion", "mechanized", 700, [("M1126 史崔克装甲车", 44, 44)]),
            leaf("第3史崔克步兵营", "battalion", "mechanized", 700, [("M1126 史崔克装甲车", 44, 42)]),
            leaf("骑兵营（侦察）", "battalion", "recon", 380, [("M1128 机动火炮系统", 12, 12), ("M1126 史崔克装甲车", 40, 39)]),
            leaf("炮兵营", "battalion", "artillery", 420, [("M777A2 155mm牵引榴弹炮", 18, 18)]),
            leaf("反坦克连", "company", "armor", 130, [("M1134 反坦克导弹车", 9, 9)]),
            leaf("工兵连", "company", "engineer", 150, [("M1132 工程车", 8, 8)]),
            leaf("旅支援营", "battalion", "logistics", 520, [("FMTV 卡车", 110, 105)]),
            leaf("通信连", "company", "signal", 120, [("战术通信节点", 12, 12)]),
        ])

    div = u("第4机步师", "division", "mechanized", personnel=17500, garrison="科罗拉多州 卡森堡", children=[
        abct(1, "第1装甲旅级战斗队"),
        ibct("第2步兵旅级战斗队"),
        sbct("第3史崔克旅级战斗队"),
        leaf("师属炮兵旅", "brigade", "artillery", 2200, [("M142 海马斯 火箭炮", 18, 18), ("M109A7 155mm自行榴弹炮", 18, 17)]),
        leaf("师属航空旅", "brigade", "helicopter", 2600, [("AH-64E 阿帕奇", 24, 23), ("UH-60M 黑鹰", 30, 29), ("CH-47F 支奴干", 12, 12)]),
        leaf("师属工兵旅", "brigade", "engineer", 1600, [("M1150 突击破障车", 12, 12)]),
        leaf("师支援营", "battalion", "logistics", 900, [("FMTV 卡车", 200, 190)]),
    ])
    air = u("第8航空队", "airforce", "aviation", personnel=15000, garrison="路易斯安那州 巴克斯代尔", children=[
        u("第1战斗机联队", "wing", "aviation", personnel=2200, children=[
            leaf("第27中队", "squadron", "aviation", 240, [("F-22A 猛禽", 18, 18)]),
            leaf("第90中队", "squadron", "aviation", 240, [("F-15E 攻击鹰", 18, 17)]),
        ]),
        u("第2轰炸机联队", "wing", "aviation", personnel=2000, children=[
            leaf("B-2A 幽灵中队", "squadron", "aviation", 200, [("B-2A 战略轰炸机", 8, 8)]),
            leaf("B-52H 同温层堡垒中队", "squadron", "aviation", 260, [("B-52H 战略轰炸机", 12, 12)]),
        ]),
        u("第3空中机动联队", "wing", "transport", personnel=2400, children=[
            leaf("C-17A 中队", "squadron", "transport", 260, [("C-17A 运输机", 12, 12)]),
            leaf("KC-135R 加油中队", "squadron", "transport", 280, [("KC-135R 加油机", 16, 15)]),
        ]),
    ])
    fleet = u("第七舰队", "fleet", "navy_surface", personnel=20000, garrison="日本 横须贺", children=[
        u("第1航母打击群", "taskforce", "navy_surface", personnel=6500, garrison="", children=[
            leaf("尼米兹号航空母舰 CVN-68", "ship", "navy_surface", 3200,
                 [("F/A-18E/F 舰载战斗机", 44, 44), ("E-2D 预警机", 4, 4), ("EA-18G 电子战飞机", 5, 5)]),
            leaf("提康德罗加级巡洋舰 CG-67", "ship", "navy_surface", 380, [("MK41 垂直发射单元", 122, 122)]),
            leaf("阿利·伯克级驱逐舰 DDG-82", "ship", "navy_surface", 300, [("MK41 垂直发射单元", 96, 96)]),
            leaf("阿利·伯克级驱逐舰 DDG-85", "ship", "navy_surface", 300, [("MK41 垂直发射单元", 96, 96)]),
            leaf("洛杉矶级攻击核潜艇 SSN-773", "ship", "navy_sub", 140, [("战斧 巡航导弹", 12, 12), ("MK48 鱼雷", 26, 26)]),
            leaf("萨克拉门托级补给舰 AOE-8", "ship", "logistics", 600, [("舰载补给物资（吨）", 18000, 18000)]),
        ]),
    ])
    return {
        "id": "usa",
        "label": "美国武装力量（印太/欧洲方向）",
        "country": "USA",
        "side": "blue",
        "description": "美军典型编成：师 → 三种旅级战斗队（ABCT 重装 / IBCT 轻装 / SBCT 史崔克）+ 航空队 + 航母打击群。",
        "units": [div, air, fleet],
    }


# ---------------------------------------------------------------- 日本
def japan():
    div = u("第7师团", "division", "mechanized", personnel=7000, garrison="北海道 千岁", children=[
        u("第71普通科连队", "regiment", "infantry", personnel=1100, children=[
            leaf("第1普通科大队", "battalion", "infantry", 350, [("89式装甲战斗车", 16, 16)]),
            leaf("第2普通科大队", "battalion", "infantry", 350, [("89式装甲战斗车", 16, 16)]),
            leaf("第3普通科大队", "battalion", "infantry", 350, [("89式装甲战斗车", 16, 15)]),
        ]),
        u("第72普通科连队", "regiment", "infantry", personnel=1100, children=[
            leaf("第1普通科大队", "battalion", "infantry", 350, [("89式装甲战斗车", 16, 16)]),
            leaf("第2普通科大队", "battalion", "infantry", 350, [("89式装甲战斗车", 16, 16)]),
            leaf("第3普通科大队", "battalion", "infantry", 350, [("89式装甲战斗车", 16, 14)]),
        ]),
        u("第73普通科连队", "regiment", "infantry", personnel=1100, children=[
            leaf("第1普通科大队", "battalion", "infantry", 350, [("89式装甲战斗车", 16, 16)]),
            leaf("第2普通科大队", "battalion", "infantry", 350, [("89式装甲战斗车", 16, 15)]),
            leaf("第3普通科大队", "battalion", "infantry", 350, [("89式装甲战斗车", 16, 16)]),
        ]),
        leaf("第7战车连队", "regiment", "armor", 900, [("10式主战坦克", 30, 30), ("90式主战坦克", 30, 28)]),
        leaf("第7野战炮兵连队", "regiment", "artillery", 700, [("99式155mm自行榴弹炮", 18, 18), ("96式120mm自行迫击炮", 12, 12)]),
        leaf("第7高射特科连队", "regiment", "airdefense", 600, [("87式35mm自行高炮", 12, 12), ("03式中程防空导弹", 4, 4)]),
        leaf("第7侦察战斗大队", "battalion", "recon", 350, [("87式装甲侦察车", 16, 16)]),
        leaf("第7后方支援连队", "regiment", "logistics", 900, [("73式大型卡车", 120, 118)]),
        leaf("第7飞行队", "squadron", "helicopter", 200, [("UH-1J 直升机", 8, 8), ("OH-1 观测直升机", 4, 4)]),
    ])
    br = u("第9旅团", "brigade", "infantry", personnel=4000, garrison="青森县 青森", children=[
        leaf("第5普通科连队", "regiment", "infantry", 1100, [("89式装甲战斗车", 16, 16)]),
        leaf("第39普通科连队", "regiment", "infantry", 1100, [("轻型装甲机动车", 24, 24)]),
        leaf("第38普通科连队", "regiment", "infantry", 1100, [("轻型装甲机动车", 24, 24)]),
        leaf("第9后方支援连队", "regiment", "logistics", 700, [("73式大型卡车", 90, 88)]),
    ])
    gsdf = u("陆上自卫队", "command", "hq", personnel=150000, garrison="东京 练马", children=[
        div, br,
        leaf("第1混成团（冲绳）", "regiment", "infantry", 1800, [("轻型装甲机动车", 40, 40), ("96式120mm自行迫击炮", 8, 8)]),
        leaf("第15直升机团", "wing", "helicopter", 600, [("UH-60J 黑鹰", 12, 12), ("CH-47J 支奴干", 6, 6)]),
    ])
    msdf = u("护卫舰队", "flotilla", "navy_surface", personnel=9000, garrison="神奈川 横须贺", children=[
        u("第1护卫队群", "navalsquadron", "navy_surface", personnel=2000, children=[
            leaf("出云号直升机搭载型护卫舰 DDH-183", "ship", "navy_surface", 470, [("F-35B 舰载战斗机", 12, 8), ("SH-60K 反潜直升机", 14, 14)]),
            leaf("加贺号直升机搭载型护卫舰 DDH-184", "ship", "navy_surface", 470, [("F-35B 舰载战斗机", 12, 6), ("SH-60K 反潜直升机", 14, 14)]),
        ]),
        u("第2护卫队群", "navalsquadron", "navy_surface", personnel=1800, children=[
            leaf("爱宕号宙斯盾护卫舰 DDG-177", "ship", "navy_surface", 300, [("标准-2 舰空导弹", 96, 96)]),
            leaf("足柄号宙斯盾护卫舰 DDG-178", "ship", "navy_surface", 300, [("标准-2 舰空导弹", 96, 96)]),
            leaf("秋月号护卫舰 DD-115", "ship", "navy_surface", 200, [("鱼叉 反舰导弹", 8, 8)]),
        ]),
        u("第3护卫队群", "navalsquadron", "navy_surface", personnel=1800, children=[
            leaf("金刚号宙斯盾护卫舰 DDG-173", "ship", "navy_surface", 300, [("标准-2 舰空导弹", 96, 96)]),
            leaf("雾岛号宙斯盾护卫舰 DDG-174", "ship", "navy_surface", 300, [("标准-2 舰空导弹", 96, 96)]),
        ]),
        u("潜艇舰队", "flotilla", "navy_sub", personnel=2200, children=[
            leaf("苍龙级潜艇 ×2", "ship", "navy_sub", 180, [("89式鱼雷", 20, 20)]),
            leaf("亲潮级潜艇 ×4", "ship", "navy_sub", 180, [("89式鱼雷", 20, 20)]),
        ]),
    ])
    asdf = u("航空自卫队", "command", "hq", branch="air", personnel=47000, garrison="东京 府中", children=[
        u("第3航空团", "wing", "aviation", personnel=1600, garrison="青森 三泽", children=[
            leaf("第302飞行队", "squadron", "aviation", 220, [("F-15J 战斗机", 20, 20)]),
            leaf("第305飞行队", "squadron", "aviation", 220, [("F-15J 战斗机", 20, 19)]),
        ]),
        u("第1航空团", "wing", "aviation", personnel=1600, garrison="石川 小松", children=[
            leaf("第204飞行队", "squadron", "aviation", 220, [("F-15J 战斗机", 20, 20)]),
            leaf("第305飞行队（F-35A）", "squadron", "aviation", 220, [("F-35A 战斗机", 12, 10)]),
        ]),
        u("警戒管制群", "group", "radar", personnel=3000, children=[
            leaf("第1防空警戒管制群", "group", "radar", 800, [("固定式防空雷达", 6, 6)]),
            leaf("第2防空警戒管制群", "group", "radar", 800, [("固定式防空雷达", 6, 6)]),
        ]),
        u("航空救难群", "group", "helicopter", personnel=1200, children=[
            leaf("UH-60J 救难中队", "squadron", "helicopter", 200, [("UH-60J 直升机", 8, 8)]),
            leaf("U-125A 救难搜索中队", "squadron", "aviation", 150, [("U-125A 搜索机", 4, 4)]),
        ]),
    ])
    return {
        "id": "japan",
        "label": "日本自卫队",
        "country": "JPN",
        "side": "blue",
        "description": "日本自卫队典型编成：陆自师团/旅团 + 普通科连队，海自护卫舰队/护卫队群，空自航空团/飞行队。",
        "units": [gsdf, msdf, asdf],
    }


# ---------------------------------------------------------------- 英国
def uk():
    brig = u("第1装甲步兵旅", "brigade", "armor", personnel=5200, garrison="英国 约克郡", children=[
        leaf("女王皇家骑兵团", "regiment", "armor", 650, [("挑战者3 主战坦克", 44, 42), ("武士 步战车", 8, 8)]),
        leaf("第1营 威尔士近卫团", "battalion", "infantry", 700, [("L85A3 步枪", 600, 600), ("NLAW 反坦克导弹", 12, 12)]),
        leaf("第2营 约克郡团", "battalion", "infantry", 700, [("L85A3 步枪", 600, 590), ("NLAW 反坦克导弹", 12, 12)]),
        leaf("第1营 皇家骑兵团（侦察）", "regiment", "recon", 500, [("阿贾克斯 装甲侦察车", 24, 20), ("豺狼 装甲车", 24, 24)]),
        leaf("皇家炮兵第1团", "regiment", "artillery", 600, [("AS90 155mm自行榴弹炮", 18, 17), ("弓箭手 自行火炮", 6, 6)]),
        leaf("皇家工兵第21团", "regiment", "engineer", 550, [("泰坦 装甲工程车", 12, 11)]),
        leaf("皇家后勤团第1营", "battalion", "logistics", 600, [("MAN 战术卡车", 100, 96)]),
        leaf("皇家通信团第3营", "battalion", "signal", 300, [("战术通信节点", 10, 10)]),
    ])
    brig2 = u("第12装甲旅", "brigade", "mechanized", personnel=4600, garrison="英国 萨福克", children=[
        leaf("第1营 皇家坦克团", "regiment", "armor", 650, [("挑战者2 主战坦克", 44, 38)]),
        leaf("第1营 冷溪近卫团", "battalion", "infantry", 700, [("L85A3 步枪", 600, 600)]),
        leaf("第2营 皇家燧发枪团", "battalion", "infantry", 700, [("L85A3 步枪", 600, 595)]),
        leaf("第1营 皇家枪骑兵团（侦察）", "regiment", "recon", 500, [("豺狼 装甲车", 28, 28)]),
        leaf("皇家炮兵第4团", "regiment", "artillery", 600, [("AS90 155mm自行榴弹炮", 18, 16)]),
        leaf("皇家后勤团第2营", "battalion", "logistics", 600, [("MAN 战术卡车", 90, 88)]),
    ])
    div = u("第3师", "division", "mechanized", personnel=14000, garrison="英国 威尔特郡", children=[
        brig, brig2,
        leaf("第101后勤旅", "brigade", "logistics", 2400, [("MAN 战术卡车", 260, 250)]),
        leaf("第3师通信团", "regiment", "signal", 500, [("战术通信节点", 16, 16)]),
        leaf("第7防空群", "group", "airdefense", 500, [("星光 防空导弹", 12, 12)]),
    ])
    navy = u("英国航母打击群", "taskforce", "navy_surface", personnel=3200, garrison="英国 朴茨茅斯", children=[
        leaf("伊丽莎白女王号航空母舰 R08", "ship", "navy_surface", 1450, [("F-35B 舰载战斗机", 24, 18), ("梅林 反潜直升机", 12, 12)]),
        leaf("45型驱逐舰 无畏号 D32", "ship", "navy_surface", 190, [("紫菀 舰空导弹", 48, 48)]),
        leaf("45型驱逐舰 钻石号 D34", "ship", "navy_surface", 190, [("紫菀 舰空导弹", 48, 48)]),
        leaf("23型护卫舰 肯特号 F78", "ship", "navy_surface", 185, [("鱼叉 反舰导弹", 8, 8), ("战斧 巡航导弹", 16, 16)]),
        leaf("23型护卫舰 诺森伯兰号 F238", "ship", "navy_surface", 185, [("鱼叉 反舰导弹", 8, 8)]),
        leaf("机敏级攻击核潜艇 伏击号 S121", "ship", "navy_sub", 100, [("战斧 巡航导弹", 12, 12), ("旗鱼 鱼雷", 30, 30)]),
        leaf("潮汐级补给舰 春潮号 A136", "ship", "logistics", 280, [("舰载补给物资（吨）", 19000, 19000)]),
    ])
    air = u("第1战斗机大队", "group", "aviation", personnel=1800, garrison="英国 林肯郡", children=[
        leaf("第3中队", "squadron", "aviation", 220, [("台风 FGR4 战斗机", 12, 12)]),
        leaf("第617中队", "squadron", "aviation", 220, [("F-35B 战斗机", 12, 12)]),
        leaf("第1中队", "squadron", "aviation", 220, [("台风 FGR4 战斗机", 12, 11)]),
    ])
    air2 = u("第2大队（空运/加油）", "group", "transport", personnel=1500, garrison="英国 牛津郡", children=[
        leaf("第99中队", "squadron", "transport", 260, [("C-17A 运输机", 8, 8)]),
        leaf("第101中队", "squadron", "transport", 280, [("旅行者 加油机", 9, 9)]),
        leaf("第47中队", "squadron", "transport", 200, [("C-130J 运输机", 8, 8)]),
    ])
    return {
        "id": "uk",
        "label": "英国武装力量",
        "country": "GBR",
        "side": "blue",
        "description": "英军典型编成：师 → 装甲步兵旅（团/营混编）+ 航母打击群 + 战斗机大队。",
        "units": [div, navy, air, air2],
    }


# ---------------------------------------------------------------- 中国
def china():
    heavy = u("重型合成旅", "brigade", "armor", personnel=4500, garrison="江苏 徐州", children=[
        leaf("合成营（坦克）", "battalion", "armor", 500, [("99A 主战坦克", 28, 28), ("04A 步战车", 8, 8)]),
        leaf("合成营（机步）", "battalion", "mechanized", 600, [("04A 步战车", 30, 30), ("99A 主战坦克", 6, 6)]),
        leaf("合成营（炮兵）", "battalion", "artillery", 450, [("07式122mm自行榴弹炮", 18, 18), ("PHL-11 火箭炮", 6, 6)]),
        leaf("合成营（防空）", "battalion", "airdefense", 380, [("09式双35自行高炮", 12, 12), ("红旗-17 防空导弹", 4, 4)]),
        leaf("侦察营", "battalion", "recon", 320, [("08式轮式装甲车", 20, 20), ("无侦-7 无人机", 2, 2)]),
        leaf("作战支援营", "battalion", "engineer", 400, [("装甲工程车", 12, 12), ("架桥车", 6, 6)]),
        leaf("后勤保障营", "battalion", "logistics", 500, [("重型运输车", 110, 108)]),
    ])
    medium = u("中型合成旅", "brigade", "mechanized", personnel=4200, garrison="安徽 蚌埠", children=[
        leaf("合成营（机步）", "battalion", "mechanized", 600, [("08式轮式步战车", 30, 30), ("11式105mm突击炮", 6, 6)]),
        leaf("合成营（机步）", "battalion", "mechanized", 600, [("08式轮式步战车", 30, 29)]),
        leaf("合成营（炮兵）", "battalion", "artillery", 450, [("07式122mm自行榴弹炮", 18, 18)]),
        leaf("合成营（防空）", "battalion", "airdefense", 380, [("09式双35自行高炮", 12, 12)]),
        leaf("侦察营", "battalion", "recon", 320, [("08式轮式装甲车", 20, 20)]),
        leaf("后勤保障营", "battalion", "logistics", 500, [("中型运输车", 100, 98)]),
    ])
    light = u("轻型合成旅", "brigade", "infantry", personnel=3800, garrison="福建 福州", children=[
        leaf("合成营（轻装）", "battalion", "infantry", 650, [("猛士 突击车", 30, 30), ("120mm 迫击炮", 6, 6)]),
        leaf("合成营（轻装）", "battalion", "infantry", 650, [("猛士 突击车", 30, 30)]),
        leaf("合成营（炮兵）", "battalion", "artillery", 420, [("PCL-161 122mm车载榴弹炮", 18, 18)]),
        leaf("合成营（防空）", "battalion", "airdefense", 320, [("便携式防空导弹", 18, 18)]),
        leaf("侦察营", "battalion", "recon", 300, [("猛士 突击车", 20, 20)]),
        leaf("后勤保障营", "battalion", "logistics", 450, [("轻型运输车", 90, 88)]),
    ])
    army = u("第71集团军", "army", "mechanized", personnel=45000, garrison="江苏 徐州", children=[
        heavy, medium, light,
        leaf("陆航旅", "brigade", "helicopter", 1500, [("直-10 武装直升机", 12, 12), ("直-19 武装直升机", 12, 12), ("直-8 运输直升机", 6, 6)]),
        leaf("火箭炮旅", "brigade", "rocket", 1600, [("PHL-191 远程火箭炮", 18, 18)]),
        leaf("防空旅", "brigade", "airdefense", 1800, [("红旗-9B 防空系统", 6, 6), ("红旗-16 防空系统", 4, 4)]),
        leaf("特种作战旅", "brigade", "special", 1200, [("猛士 突击车", 40, 40)]),
        leaf("电子对抗旅", "brigade", "ew", 1000, [("电子对抗装备", 20, 20)]),
        leaf("工兵旅", "brigade", "engineer", 1400, [("装甲工程车", 24, 24)]),
        leaf("后勤保障旅", "brigade", "logistics", 2600, [("重型运输车", 300, 290)]),
    ])
    navy = u("东部战区海军", "flotilla", "navy_surface", personnel=28000, garrison="浙江 宁波", children=[
        u("驱逐舰支队", "navalsquadron", "navy_surface", personnel=2200, children=[
            leaf("055型驱逐舰 101 南昌舰", "ship", "navy_surface", 300, [("鹰击-21 反舰导弹", 16, 16), ("海红旗-9 舰空导弹", 64, 64)]),
            leaf("052D型驱逐舰 172 昆明舰", "ship", "navy_surface", 280, [("鹰击-18 反舰导弹", 8, 8), ("海红旗-9 舰空导弹", 56, 56)]),
            leaf("052D型驱逐舰 173 长沙舰", "ship", "navy_surface", 280, [("鹰击-18 反舰导弹", 8, 8), ("海红旗-9 舰空导弹", 56, 56)]),
            leaf("054A型护卫舰 546 盐城舰", "ship", "navy_surface", 200, [("鹰击-83 反舰导弹", 8, 8)]),
            leaf("054A型护卫舰 548 益阳舰", "ship", "navy_surface", 200, [("鹰击-83 反舰导弹", 8, 8)]),
        ]),
        u("潜艇支队", "navalsquadron", "navy_sub", personnel=900, children=[
            leaf("093B型攻击核潜艇 ×2", "ship", "navy_sub", 150, [("鱼-10 鱼雷", 24, 24), ("鹰击-18 潜射导弹", 12, 12)]),
        ]),
        u("海军航空兵师", "airdivision", "aviation", personnel=2400, children=[
            leaf("歼击机团", "wing", "aviation", 600, [("歼-16 战斗机", 12, 12)]),
            leaf("轰炸机团", "wing", "aviation", 700, [("轰-6K 轰炸机", 12, 12), ("鹰击-12 空射反舰导弹", 48, 48)]),
        ]),
    ])
    air = u("东部战区空军", "airforce", "aviation", personnel=30000, garrison="江苏 南京", children=[
        u("航空兵师", "airdivision", "aviation", personnel=3200, children=[
            leaf("歼-20 大队", "group", "aviation", 300, [("歼-20 战斗机", 12, 12)]),
            leaf("歼-16 大队", "group", "aviation", 300, [("歼-16 战斗机", 12, 12)]),
            leaf("歼-10C 大队", "group", "aviation", 300, [("歼-10C 战斗机", 12, 11)]),
        ]),
        u("轰炸机师", "airdivision", "aviation", personnel=2600, children=[
            leaf("轰-6K 大队", "group", "aviation", 400, [("轰-6K 轰炸机", 12, 12)]),
            leaf("轰-6N 大队", "group", "aviation", 400, [("轰-6N 轰炸机", 12, 10)]),
        ]),
        leaf("防空导弹旅", "brigade", "airdefense", 1500, [("红旗-9 防空系统", 6, 6)]),
        leaf("雷达旅", "brigade", "radar", 900, [("远程警戒雷达", 8, 8)]),
    ])
    return {
        "id": "china",
        "label": "中国人民解放军（东部方向）",
        "country": "CHN",
        "side": "red",
        "description": "解放军典型编成：集团军 → 合成旅 → 合成营，海军驱逐舰支队，空军航空兵师/轰炸机师。",
        "units": [army, navy, air],
    }


TEMPLATES = [nato(), russia(), usa(), japan(), uk(), china()]

NOTE = "本模板为典型编制参考示意（人员与装备数量为概略值），请按实际需求自行修改。"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for t in TEMPLATES:
        t["_note"] = NOTE
        p = OUT / ("%s.json" % t["id"])
        p.write_text(json.dumps(t, ensure_ascii=False, indent=2), encoding="utf-8")
        n = count(t["units"])
        print("生成 %-10s 单位数 %d" % (t["id"], n))


def count(units):
    return sum(1 + count(u.get("children", [])) for u in units)


if __name__ == "__main__":
    main()

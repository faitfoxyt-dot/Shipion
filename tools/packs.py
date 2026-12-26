import json, sys, os
src = sys.argv[1]; out = sys.argv[2]
d = {}
for id in ["mix","obychnye","neobychnye","smeshnye","absurd"]:
    p = os.path.join(src, id + ".txt")
    d[id] = open(p, encoding="utf-8").read() if os.path.exists(p) else ""
open(out, "w", encoding="utf-8").write("// Паки слов — копия assets/packs/*.txt из Android-версии. Не править руками.\nwindow.PACK_TEXT = " + json.dumps(d, ensure_ascii=False) + ";\n")

from pathlib import Path


def bundle():
    src = Path("src")
    html = (src / "index.html").read_text(encoding="utf-8")
    js = "\n".join(
        (src / file).read_text(encoding="utf-8")
        for file in ("engine.js", "io.js", "app.js")
    )
    assert "</script" not in js
    html = html.replace(
        "/*STYLE*/", (src / "style.css").read_text(encoding="utf-8")
    ).replace("/*SCRIPT*/", js)
    data = html.encode("utf-8")
    assert len(data) < 950000
    out = Path("dist")
    out.mkdir(exist_ok=True)
    (out / "FilterDetective.html").write_bytes(data)
    cache = Path("build")
    cache.mkdir(exist_ok=True)
    values = [str(x) for x in data] + ["0"]
    content = ",\n".join(
        ",".join(values[i : i + 48]) for i in range(0, len(values), 48)
    )
    (cache / "payload.h").write_text(
        "static const unsigned char payload[]={\n" + content + "\n};\n",
        encoding="ascii",
    )
    return out / "FilterDetective.html"


if __name__ == "__main__":
    print(bundle())

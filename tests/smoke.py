"""Exercise the bundled app, downloads, project round trip and sample charts."""

import base64, io, json, os, subprocess, sys, tempfile, zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops

pagefile = Path("dist/FilterDetective.html").resolve()
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as driver:
    out = Path(tmp)
    browser = (
        driver.webkit.launch(executable_path=os.environ.get("WEBKIT_BIN") or None)
        if os.getenv("WEBKIT")
        else driver.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None)
    )
    tab = browser.new_page(viewport={"width": 1370, "height": 910})
    tab.set_default_timeout(7000)
    errors = []
    tab.on("pageerror", lambda e: errors.append(str(e)))
    tab.on("console", lambda m: print(m.text[:300]) if m.type == "error" else None)
    tab.goto(pagefile.as_uri())

    def click(name):
        tab.click("#" + name)

    def check(expr):
        if errors:
            raise AssertionError(errors)
        assert tab.evaluate(expr), expr

    def wait(page, expression):
        for _ in range(200):
            if page.evaluate(expression):
                return
            page.wait_for_timeout(50)
        raise AssertionError(expression)

    def save(name):
        with tab.expect_download() as d:
            click(name)
        dst = out / d.value.suggested_filename
        d.value.save_as(dst)
        wait(tab, "!busy")
        return dst

    def load(name, path):
        with tab.expect_file_chooser() as choice:
            click(name)
        choice.value.set_files(path)
        wait(tab, "!busy")
        if errors:
            raise AssertionError(errors)

    def snap(name):
        if os.environ.get("SCREEN_DIR"):
            tab.screenshot(
                path=str(Path(os.environ["SCREEN_DIR"]) / (name + ".png")),
                full_page=True,
            )

    check("state.report.color_mae===.3527&&state.report.context_peak===0")
    snap("warm2")
    click("soft")
    print("Sample", tab.evaluate("state.report"))
    check(
        "state.report.context_peak===63.1667 && state.report.detail.kind==='box' && state.report.detail.amount===2"
    )
    snap("soft2")
    click("new")
    chart = save("getA")
    assert (
        ImageChops.difference(
            Image.open(chart).convert("RGB"), Image.open("samples/chart.png")
        ).getbbox()
        is None
    )
    load("putA", "samples/blur-A.png")
    probe = save("getB")
    load("putB", "samples/blur-B.png")
    check("state.report.detail.amount===2")
    snap("mine2")
    click("try")
    initial = tab.evaluate("measurement().mae")
    click("detail")
    print("Detail MAE", initial, tab.evaluate("measurement().mae"))
    check("measurement().mae<0.5")
    snap("apply2")
    click("heat")
    check("state.heat.width===1920")
    small = out / "small.png"
    Image.open(probe).resize((320, 200)).save(small)
    load("photo", small)
    load("target", probe)
    check("!reference()&&$('toast').classList.contains('error')")
    load("target", small)
    check('!!reference()&&pair==="match"')
    click("heat")
    tab.locator("#strength").evaluate(
        "e=>{e.value=70;e.dispatchEvent(new Event('input'))}"
    )
    check("state.strength===70")
    image = save("png")
    assert Image.open(image).size == (320, 200)
    click("more")
    snap("files2")
    py = save("outPy")
    dest = out / "py.png"
    subprocess.run([sys.executable, py, small, dest], check=True)
    err = ImageChops.difference(
        Image.open(image).convert("RGB"), Image.open(dest).convert("RGB")
    )
    assert max(v for _, v in err.getextrema()) <= 1
    with tab.expect_download() as d:
        load("outBatch", [small, small])
    z = out / "batch.zip"
    d.value.save_as(z)
    with zipfile.ZipFile(z) as f:
        assert not f.testzip() and len(f.namelist()) == 2
        assert Image.open(io.BytesIO(f.read(f.namelist()[0]))).size == (320, 200)
    report = json.loads(save("outReport").read_text())
    assert report["strength"] == 70 and report["detailEnabled"]
    cube = save("outCube")
    project = save("outProject")
    load("open", project)
    check(
        "state.mode==='project' && state.strength===70 && state.useDetail && !state.photo"
    )
    load("open", cube)
    check("state.mode==='cube' && state.table.length===4913")
    click("new")
    load("putA", small)
    check("!state.table&&$('toast').classList.contains('error')")
    tab.set_viewport_size({"width": 390, "height": 850})
    click("soft")
    check("document.body.scrollWidth<=390")
    snap("mob2")
    for bridge in ["window.chrome.webview", "window.webkit.messageHandlers.exportFile"]:
        p = browser.new_page()
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.add_init_script(
            (
                "window.webkit={messageHandlers:{}};"
                if "webkit" in bridge
                else "window.chrome ||= {};"
            )
            + bridge
            + '={postMessage:s=>{window.msg=s;window.saveDone("saved")}};'
        )
        p.goto(pagefile.as_uri())
        p.click("#quick")
        wait(p, "!!window.msg")
        name, body = p.evaluate("window.msg").split("|")
        assert name == "look.cube" and base64.b64decode(body).startswith(
            b"LUT_3D_SIZE 17"
        )
        p.close()
    assert not errors, errors
    print(
        "PASS: offline UI, photos, scores, exports, projects, batch ZIP and simulated message bridges."
    )
    browser.close()

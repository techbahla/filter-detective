"""Filter Detective. Learn a 17-point 3D color LUT and test where it breaks.

Use 8-bit opaque RGB PNGs in one fixed color pipeline. No profile conversion.
Run python detective.py --help for commands. All operations are local.
"""

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageStat

W, H, TILE, COLS, ROWS, N = 1920, 1080, 20, 96, 54, 17
WIDTHS = [160, 32, 16, 8, 4, 2]


def pixels(a):
    """Round nonnegative channel values consistently with the browser lab."""
    return np.clip(np.floor(a + 0.5), 0, 255).astype(np.uint8)


def load(path, chart=False):
    with Image.open(path) as im:
        if im.format != "PNG" or im.mode not in ("RGB", "RGBA") or im.is_animated:
            raise ValueError("Use a single RGB PNG in 8-bit mode.")
        if chart and im.size != (W, H):
            raise ValueError("Expected 1920 x 1080. Disable scaling or cropping.")
        if im.width * im.height > 25_000_000:
            raise ValueError("Use a PNG up to 25 megapixels.")
        with Path(path).open("rb") as file:
            bit_depth = file.read(25)[24]
        if bit_depth != 8:
            raise ValueError("Use 8 bits per channel. Re-export the PNG.")
        if (
            im.mode == "RGBA" and im.getextrema()[3][0] < 255
        ) or "transparency" in im.info:
            raise ValueError("Flatten transparency against an opaque background.")
        return np.asarray(im.convert("RGB"))


def save(path, a):
    path = Path(path)
    if path.suffix.lower() != ".png":
        raise ValueError("Choose a .png output file.")
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(a).save(path)


# 1. Build a known input. Red changes fastest in the flattened 3D table.
def colors():
    b, g, r = np.indices((N, N, N))
    grid = pixels(np.stack([r, g, b], axis=-1).reshape(-1, 3) * 255 / (N - 1))
    i = np.arange(COLS * ROWS - N**3)
    extra = np.column_stack(
        [73 * i + 5, 3 * i * i + 47 * i + 29, 53 * i + 91 + 113 * (i // 256)]
    )
    return np.vstack([grid, (extra % 256).astype(np.uint8)])


def chart():
    cells = colors().reshape(ROWS, COLS, 3)
    return cells.repeat(TILE, axis=0).repeat(TILE, axis=1)


# 2. Learn only from the grid. Keep the last 271 centers for validation.
def sample(image):
    tiles = image.reshape(ROWS, TILE, COLS, TILE, 3)
    return tiles[:, 8:12, :, 8:12, :].mean(axis=(1, 3)).reshape(-1, 3)


def predict(lut, rgb):
    """Trilinear interpolation. Inputs and outputs are in 0..255."""
    pos = np.asarray(rgb, dtype=float) * ((N - 1) / 255)
    lo = np.minimum(pos.astype(int), N - 2)
    frac = pos - lo
    out = np.zeros_like(pos)
    for corner in np.ndindex(2, 2, 2):
        weight = np.prod(np.where(corner, frac, 1 - frac), axis=-1)
        r, g, b = np.moveaxis(lo + corner, -1, 0)
        out += weight[..., None] * lut[b, g, r]
    return out


def analyze(image):
    centers = sample(image)
    lut = centers[: N**3].reshape(N, N, N, 3)
    test = colors()[N**3 :]
    errors = np.abs(predict(lut, test) - centers[N**3 :]).mean(axis=1)
    worst = int(np.argmax(errors.round(6)))
    report = dict(
        held_out=len(test),
        color_mae=round(float(errors.mean()), 4),
        worst_rgb=test[worst].tolist(),
        worst_mae=round(float(errors[worst]), 4),
    )
    return lut, report


# 3. Design a follow-up experiment around the most poorly predicted color.
def pairs(rgb):
    c = np.array(rgb, dtype=int)
    return np.array(
        [
            [c, np.where(c < 128, 255, 0)],
            [[64] * 3, [192] * 3],
            [[210, 100, 45], [45, 145, 210]],
            [np.clip(c - 32, 0, 255), np.clip(c + 32, 0, 255)],
        ],
        dtype=np.uint8,
    )


def probe(rgb):
    palette = pairs(rgb)
    # Four bands of six 320 px panels. First panel supplies two flat controls.
    flags = np.concatenate([(np.arange(320) // w) % 2 for w in WIDTHS])
    return palette[:, flags, :].repeat(270, axis=0)


def context(image):
    panels = image.reshape(4, 270, 6, 320, 3).astype(float)
    base = np.stack(
        [panels[:, 125:145, 0, x - 10 : x + 10].mean(axis=(1, 2)) for x in (80, 240)],
        axis=1,
    )
    scores = {}
    for j, width in enumerate(WIDTHS[1:], 1):
        idx = (np.arange(32, 288) // width) % 2
        actual = panels[:, 64:206, j, 32:288]
        error = np.abs(actual - base[:, None, idx, :])
        scores[str(width)] = round(float(error.mean()), 4)
    return dict(stripe_mae=scores, context_peak=max(scores.values()))


# 4. Write a simple red-fastest .cube and apply this project's own format.
def write_cube(path, lut):
    with Path(path).open("w", encoding="ascii") as f:
        f.write(f"LUT_3D_SIZE {N}\n")
        np.savetxt(f, lut.reshape(-1, 3) / 255, fmt="%.9f")


def read_cube(path):
    with Path(path).open(encoding="ascii") as f:
        if f.readline().strip() != f"LUT_3D_SIZE {N}":
            raise ValueError("Use a 17-point .cube created by this project.")
        table = np.loadtxt(f)
    if (
        table.shape != (N**3, 3)
        or not np.isfinite(table).all()
        or table.min() < 0
        or table.max() > 1
    ):
        raise ValueError("Invalid .cube values or length.")
    return table.reshape(N, N, N, 3) * 255


def apply_lut(lut, image):
    # Process strips to avoid allocating eight full-resolution copies.
    result = np.empty_like(image)
    for y in range(0, len(image), 32):
        result[y : y + 32] = pixels(predict(lut, image[y : y + 32]))
    return result


def compare(path1, path2):
    a, b = (Image.fromarray(load(p)) for p in (path1, path2))
    if a.size != b.size:
        raise ValueError("Use images with identical dimensions and alignment.")
    mean = ImageStat.Stat(ImageChops.difference(a, b)).mean
    return dict(image_mae=round(sum(mean) / 3, 4), rgb_mae=[round(v, 4) for v in mean])


# 5. Run experiments and save reproducible results.
def write_report(path, data):
    text = json.dumps(data, indent=2)
    Path(path).write_text(text + "\n", encoding="utf-8")
    print(text)


def fit(image, folder):
    folder = Path(folder)
    if any(
        (folder / item).exists()
        for item in ("look.cube", "probe.png", "fit.json", "check.json")
    ):
        raise ValueError("Choose a fresh output folder for each fit.")
    folder.mkdir(exist_ok=True, parents=True)
    lut, data = analyze(image)
    write_cube(folder / "look.cube", lut)
    save(folder / "probe.png", probe(data["worst_rgb"]))
    write_report(folder / "fit.json", data)
    return lut, data


def verify(folder, image):
    folder = Path(folder)
    info = json.loads((folder / "fit.json").read_text(encoding="utf-8"))
    data = dict(worst_rgb=info["worst_rgb"], **context(image))
    write_report(folder / "check.json", data)
    return data


def example(image, blur=False):
    """An invented warm grade, optionally followed by a five-pixel box blur."""
    a = image.astype(float)
    r, g, b = np.moveaxis(a, -1, 0)
    warm = pixels(
        np.stack(
            [0.92 * r + 0.04 * g + 9, 0.94 * g + 0.02 * r + 4, 0.84 * b + 0.06 * g + 3],
            axis=-1,
        )
    )
    if not blur:
        return warm
    padded = np.pad(warm, ((0, 0), (2, 2), (0, 0)), mode="edge").astype(float)
    return pixels(sum(padded[:, k : k + image.shape[1]] for k in range(5)) / 5)


def demo(root):
    root = Path(root)
    if root.exists() and any(root.iterdir()):
        raise ValueError("Choose a new or empty demo folder.")
    plain = chart()
    save(root / "chart.png", plain)
    for name, blur in [("warm", False), ("blur", True)]:
        target = root / name
        print(name.upper())
        graded = example(plain, blur)
        save(target / "graded.png", graded)
        lut, report = fit(graded, target)
        test = probe(report["worst_rgb"])
        actual = example(test, blur)
        save(target / "probe-graded.png", actual)
        verify(target, actual)
        save(target / "predicted.png", apply_lut(lut, test))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    tasks = parser.add_subparsers(dest="task", required=True)
    for name, args, help_text in [
        ("demo", "folder", "run warm and blur samples in a new folder"),
        ("chart", "output", "make an unfiltered PNG chart"),
        ("fit", "graded folder", "learn from a filtered chart and make a probe"),
        ("verify", "folder graded", "check the filtered probe for context effects"),
        ("apply", "cube source output", "apply our .cube to an RGB PNG"),
        ("compare", "reference prediction", "compare two aligned RGB PNGs"),
    ]:
        cmd = tasks.add_parser(name, help=help_text)
        for arg in args.split():
            cmd.add_argument(arg, type=Path)
    p = parser.parse_args()
    try:
        if p.task in ("chart", "apply") and p.output.exists():
            raise ValueError("Output already exists. Choose a new filename.")
        if p.task == "demo":
            demo(p.folder)
        elif p.task == "chart":
            save(p.output, chart())
        elif p.task == "fit":
            fit(load(p.graded, chart=True), p.folder)
        elif p.task == "verify":
            verify(p.folder, load(p.graded, chart=True))
        elif p.task == "apply":
            if p.source.resolve() == p.output.resolve():
                raise ValueError("Choose a new filename to preserve the original.")
            save(p.output, apply_lut(read_cube(p.cube), load(p.source)))
        else:
            print(json.dumps(compare(p.reference, p.prediction), indent=2))
    except (OSError, ValueError, KeyError, IndexError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()

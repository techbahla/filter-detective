"""Your first change. Edit my_filter, then run python lesson.py."""

import numpy as np
import detective as fd


def my_filter(image):
    # Work in floating point so values cannot wrap from 255 to 0.
    a = image.astype(float)
    a[:, :, 0] += 12  # red
    a[:, :, 2] *= 0.90  # blue
    return fd.pixels(a)


def experiment():
    filtered_a = my_filter(fd.chart())
    lut, report = fd.analyze(filtered_a)
    b = fd.probe(report["worst_rgb"])
    filtered_b = my_filter(b)
    print("Colour MAE:", report["color_mae"])
    print("Hardest input RGB:", report["worst_rgb"])
    print("Peak stripe error:", fd.context(filtered_b)["context_peak"])
    print(
        "Table output for [80, 100, 120]:",
        fd.pixels(fd.predict(lut, [80, 100, 120])).tolist(),
    )


if __name__ == "__main__":
    experiment()

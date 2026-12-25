"""Small checks independent of Resolve. Run python -m unittest -v."""

from pathlib import Path
import tempfile
import unittest

from PIL import Image, ImageFilter
import numpy as np
import detective as fd


class DetectiveTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.a = fd.chart()
        cls.warm = fd.example(cls.a)
        cls.lut, cls.report = fd.analyze(cls.warm)

    def test_distinct_patches(self):
        self.assertEqual(self.a.shape, (1080, 1920, 3))
        self.assertEqual(len(np.unique(fd.colors(), axis=0)), 5184)
        np.testing.assert_array_equal(fd.sample(self.a), fd.colors())

    def test_identity(self):
        lut, report = fd.analyze(self.a)
        self.assertLess(report["color_mae"], 0.51)
        np.testing.assert_array_equal(
            fd.predict(lut, [[0, 0, 0], [255, 255, 255]]), [[0, 0, 0], [255, 255, 255]]
        )

    def test_held_out_colors_do_not_train(self):
        changed = self.warm.copy()
        changed[-20:, -20:] = 0
        lut, report = fd.analyze(changed)
        np.testing.assert_array_equal(lut, self.lut)
        self.assertGreater(report["worst_mae"], self.report["worst_mae"])

    def test_channel_order(self):
        lut, _ = fd.analyze(self.a[:, :, ::-1])
        np.testing.assert_array_equal(fd.predict(lut, [[255, 0, 0]]), [[0, 0, 255]])

    def test_adaptive_probe(self):
        rgb = self.report["worst_rgb"]
        self.assertEqual(rgb, [131, 123, 193])
        np.testing.assert_array_equal(fd.probe(rgb)[0, 0], rgb)
        self.assertEqual(self.report["color_mae"], 0.3527)

    def test_spatial_effect(self):
        lut, report = fd.analyze(fd.example(self.a, blur=True))
        np.testing.assert_array_equal(lut, self.lut)
        b = fd.probe(report["worst_rgb"])
        self.assertEqual(fd.context(fd.example(b))["context_peak"], 0)
        self.assertAlmostEqual(
            fd.context(fd.example(b, True))["context_peak"], 63.1667, places=3
        )

    def test_cube_round_trip_against_pillow(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "a.cube"
            fd.write_cube(path, self.lut)
            lut = fd.read_cube(path)
            np.testing.assert_allclose(lut, self.lut, atol=2e-7)
            ramp = np.random.default_rng(7).integers(
                0, 256, (33, 63, 3), dtype=np.uint8
            )
            other = ImageFilter.Color3DLUT(17, (lut.ravel() / 255).tolist())
            pred = Image.fromarray(ramp).filter(other)
            np.testing.assert_allclose(fd.apply_lut(lut, ramp), np.array(pred), atol=1)

    def test_reject_invalid_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "small.png"
            Image.new("RGB", (8, 8)).save(path)
            with self.assertRaisesRegex(ValueError, "1920"):
                fd.load(path, chart=True)
            Image.new("RGBA", (8, 8)).save(path)
            with self.assertRaisesRegex(ValueError, "transparency"):
                fd.load(path)
            path.write_text("LUT_3D_SIZE 17\n0 0 0\n", encoding="ascii")
            with self.assertRaisesRegex(ValueError, "Invalid"):
                fd.read_cube(path)


if __name__ == "__main__":
    unittest.main()

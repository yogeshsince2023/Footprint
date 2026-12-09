"""Regression checks for the optional OpenCV sketch reader."""

import unittest

import cv2
import numpy as np
from read_furniture import detect


class FurnitureTest(unittest.TestCase):
    def candidates(self, kind, rects):
        image = np.full((400, 400), 255, np.uint8)
        for x, y, u, v in rects:
            cv2.rectangle(image, (x, y), (u, v), 0, 2)
        model = {
            "rooms": [
                {
                    "id": "room",
                    "type": kind,
                    "polygon": [[0, 0], [4000, 0], [4000, 4000], [0, 4000]],
                }
            ]
        }
        return detect(image, model, {"room": [0, 0, 400, 400]})

    def test_symbols(self):
        for room, kind, boxes in [
            ("bedroom", "bed", [(90, 50, 250, 250), (100, 60, 160, 95), (175, 60, 235, 95)]),
            ("living", "sofa", [(60, 50, 280, 140), (70, 60, 270, 80)]),
            ("dining", "table", [(100, 120, 260, 210), (120, 60, 160, 100), (180, 230, 220, 270)]),
        ]:
            with self.subTest(room=room):
                result = self.candidates(room, boxes)
                self.assertEqual([item["kind"] for item in result], [kind])
                self.assertAlmostEqual(result[0]["rect"][1], 4000 - 10 * boxes[0][3], delta=30)

    def test_ambiguous_box(self):
        self.assertEqual(self.candidates("bedroom", [(90, 50, 250, 250)]), [])


if __name__ == "__main__":
    unittest.main()

"""Regression checks for the optional OpenCV sketch reader."""

import unittest

import cv2
import numpy as np
from read_furniture import detect


class FurnitureTest(unittest.TestCase):
    def candidates(self, kind, rects, transform=None):
        image = np.full((400, 400), 255, np.uint8)
        for x, y, u, v in rects:
            cv2.rectangle(image, (x, y), (u, v), 0, 2)
        if transform:
            image = transform(image)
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

    def test_photo_variations(self):
        def broken(image):
            image[130:132, :] = 255
            return image

        for transform in (
            lambda a: cv2.GaussianBlur(a, (5, 5), 1),
            lambda a: cv2.imdecode(cv2.imencode(".jpg", a, [cv2.IMWRITE_JPEG_QUALITY, 35])[1], 0),
            lambda a: cv2.warpAffine(
                a, cv2.getRotationMatrix2D((200, 200), 3, 1), (400, 400), borderValue=255
            ),
            lambda a: np.clip(
                a.astype(float) * 0.65 + np.random.default_rng(1).normal(0, 9, a.shape), 0, 255
            ).astype(np.uint8),
            broken,
        ):
            pieces = self.candidates(
                "bedroom", [(90, 50, 250, 250), (100, 60, 160, 95), (175, 60, 235, 95)], transform
            )
            self.assertEqual([p["kind"] for p in pieces], ["bed"])

    def test_ambiguous_box(self):
        self.assertEqual(self.candidates("bedroom", [(90, 50, 250, 250)]), [])


if __name__ == "__main__":
    unittest.main()

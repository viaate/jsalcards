from __future__ import annotations

import unittest

from road_reports.shapes import clip, decode, encode, miles, simplify, tidy


class Shapes(unittest.TestCase):
    def test_a_line_comes_back_as_it_was_stored(self) -> None:
        shape = [[(-94.57857, 39.09973), (-94.6, 39.11)], [(-95.0, 38.5)]]
        self.assertEqual(decode(encode(shape)), shape)
        self.assertEqual(decode(encode([])), [])

    def test_the_text_is_the_well_known_form(self) -> None:
        # The example in the published description of the form.
        line = [(-120.2, 38.5), (-120.95, 40.7), (-126.453, 43.252)]
        self.assertEqual(encode([line]), "_p~iF~ps|U_ulLnnqC_mqNvxq`@")

    def test_points_on_a_straight_line_are_dropped_and_corners_stay(self) -> None:
        line = [(-94.0, 39.0), (-94.05, 39.0), (-94.1, 39.0), (-94.1, 39.1)]
        self.assertEqual(simplify(line), [(-94.0, 39.0), (-94.1, 39.0), (-94.1, 39.1)])

    def test_heights_and_empty_lines_are_left_out(self) -> None:
        self.assertEqual(
            tidy([[[-94.0, 39.0, 250.0], [-94.1, 39.2, 251.0]], []]),
            [[(-94.0, 39.0), (-94.1, 39.2)]],
        )

    def test_miles(self) -> None:
        self.assertAlmostEqual(miles([[(-94.0, 39.0), (-94.0, 40.0)]]), 69.09, places=1)
        self.assertEqual(miles([[(-94.0, 39.0)]]), 0)

    def test_only_the_part_in_the_box_is_kept(self) -> None:
        box = (-95.0, 38.0, -94.0, 39.0)
        inside = clip([[(-96.0, 38.5), (-93.0, 38.5)]], box)
        self.assertEqual(len(inside), 1)
        self.assertAlmostEqual(inside[0][0][0], -95.0)
        self.assertAlmostEqual(inside[0][1][0], -94.0)
        self.assertEqual(clip([[(-96.0, 40.0), (-93.0, 40.0)]], box), [])

    def test_a_single_point_is_in_the_box_or_not(self) -> None:
        box = (-95.0, 38.0, -94.0, 39.0)
        self.assertTrue(clip([[(-94.5, 38.5)]], box))
        self.assertFalse(clip([[(-93.5, 38.5)]], box))

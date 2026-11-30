"""Unit tests for the LIB-204 filter logic: wrenlib.search on its own, with no app and no data files."""
import unittest

from wrenlib.models import Book, BookRow
from wrenlib.search import Criteria, parse_criteria
from wrenlib.web import ParamError


def row(title="Untitled", author="Anon", genre="fiction", fmt="book"):
    return BookRow(book=Book("X1", title, author, genre, fmt, 2020), copies=1, available=1, on_loan=0, overdue=0)


def matches(query, **book):
    return parse_criteria(query).matches(row(**book))


class TestParseCriteria(unittest.TestCase):
    def test_nothing_sent_means_no_filter(self):
        self.assertEqual(parse_criteria({}), Criteria())

    def test_blank_values_mean_no_filter(self):
        self.assertEqual(parse_criteria({"q": "   ", "genre": "", "format": " "}), Criteria())

    def test_text_is_folded_and_split_into_words(self):
        self.assertEqual(parse_criteria({"q": "  Inés   CALDERÓN "}).words, ("ines", "calderon"))

    def test_length_limit_counts_after_trimming(self):
        self.assertEqual(parse_criteria({"q": "  " + "a" * 100 + "  "}).words, ("a" * 100,))
        with self.assertRaises(ParamError) as cm:
            parse_criteria({"q": "a" * 101})
        self.assertEqual(cm.exception.param, "q")

    def test_dropdowns_take_codes(self):
        self.assertEqual(parse_criteria({"genre": "mystery", "format": "large_print"}),
                         Criteria(genre="mystery", format="large_print"))

    def test_words_and_labels_are_not_codes(self):
        for name, value in (("genre", "crime"), ("genre", "Mystery"), ("format", "print"), ("format", "audio")):
            with self.assertRaises(ParamError, msg=f"{name}={value}") as cm:
                parse_criteria({name: value})
            self.assertEqual(cm.exception.param, name)


class TestMatching(unittest.TestCase):
    def test_empty_criteria_matches_every_row(self):
        self.assertTrue(Criteria().matches(row()))

    def test_a_word_in_the_title_or_the_author(self):
        self.assertTrue(matches({"q": "orchard"}, title="The Salt Orchard"))
        self.assertTrue(matches({"q": "holt"}, author="Maren Holt"))
        self.assertFalse(matches({"q": "orchard"}, title="Empires of Salt"))

    def test_case_and_accents_are_ignored_on_both_sides(self):
        for q in ("calderon", "CALDERÓN", "Calderón"):
            self.assertTrue(matches({"q": q}, author="Inés Calderón"), q)
        self.assertTrue(matches({"q": "zoë"}, author="Zoe Hart"))

    def test_every_word_must_appear_somewhere(self):
        self.assertTrue(matches({"q": "calderon saffron"}, title="Saffron and Smoke", author="Inés Calderón"))
        self.assertTrue(matches({"q": "smoke saffron"}, title="Saffron and Smoke"))
        self.assertFalse(matches({"q": "saffron orchard"}, title="Saffron and Smoke"))

    def test_a_word_may_be_part_of_a_longer_word(self):
        self.assertTrue(matches({"q": "harb"}, title="Death at Harbour Gate"))

    def test_genre_format_and_year_are_not_searched_as_text(self):
        self.assertFalse(matches({"q": "mystery"}, title="Cold Water", genre="mystery"))
        self.assertFalse(matches({"q": "audiobook"}, title="Cold Water", fmt="audiobook"))

    def test_both_dropdowns_must_match(self):
        query = {"genre": "mystery", "format": "audiobook"}
        self.assertTrue(matches(query, genre="mystery", fmt="audiobook"))
        self.assertFalse(matches(query, genre="mystery", fmt="book"))
        self.assertFalse(matches(query, genre="poetry", fmt="audiobook"))

    def test_text_and_dropdowns_combine_with_and(self):
        query = {"q": "glass", "genre": "mystery"}
        self.assertTrue(matches(query, title="Glass Harbour", genre="mystery"))
        self.assertFalse(matches(query, title="Glass Harbour", genre="poetry"))
        self.assertFalse(matches(query, title="Iron Harbour", genre="mystery"))


if __name__ == "__main__":
    unittest.main()

"""Part 2: the text search and the two dropdowns on GET /books, as the README's answers define them."""
import unittest

from checks.support import TABLE_ORDER, assert_bad_param, books, case, every_page, get, ids, tiny_app


class TestTextSearch(unittest.TestCase):
    def setUp(self):
        self.app = tiny_app()

    def test_a_title_word_matches_in_any_case(self):
        for q in ("Orchard", "orchard", "ORCHARD", "oRcHaRd"):
            with case(q=q):
                self.assertEqual(ids(books(self.app, q=q)), ["T01"])

    def test_the_author_is_searched_too(self):
        self.assertEqual(ids(books(self.app, q="ortiz")), ["T04", "T08"])
        self.assertEqual(ids(books(self.app, q="Tom Weller")), ["T01"])

    def test_accents_in_the_data_are_ignored(self):
        for q in ("calderon", "CALDERON", "ines"):
            with case(q=q):
                self.assertEqual(ids(books(self.app, q=q)), ["T03", "T09"])
        self.assertEqual(ids(books(self.app, q="etude")), ["T05"])

    def test_accents_in_the_query_are_ignored(self):
        for q in ("Calderón", "CALDERÓN", "Inés"):
            with case(q=q):
                self.assertEqual(ids(books(self.app, q=q)), ["T03", "T09"])
        for q in ("zoe", "Zoë", "ZOË"):
            with case(q=q):
                self.assertEqual(ids(books(self.app, q=q)), ["T05", "T02"])

    def test_every_word_must_appear_in_the_title_or_the_author(self):
        expected = {
            "calderon saffron": ["T09"],
            "saffron calderon": ["T09"],
            "harbour calderon": ["T03"],
            "harbour orchard": [],
            "glass lena": ["T04", "T08"],
        }
        for q, want in expected.items():
            with case(q=q):
                self.assertEqual(ids(books(self.app, q=q)), want)

    def test_part_of_a_word_matches(self):
        self.assertEqual(ids(books(self.app, q="harb")), ["T07", "T03", "T04", "T08", "T10"])

    def test_only_the_title_and_the_author_are_searched(self):
        self.assertEqual(ids(books(self.app, q="mystery")), ["T05"])  # in a title; not the genre code
        for q in ("2016", "audiobook", "large_print", "quay", "Mill Lane"):
            with case(q=q):
                self.assertEqual(ids(books(self.app, q=q)), [])

    def test_blank_search_means_no_search(self):
        for q in ("", "   "):
            with case(q=q):
                body = books(self.app, q=q)
                self.assertEqual((ids(body), body["total"]), (TABLE_ORDER, 9))

    def test_spaces_around_and_between_words_do_not_count(self):
        self.assertEqual(ids(books(self.app, q="  orchard  ")), ["T01"])
        self.assertEqual(ids(books(self.app, q="calderon    saffron")), ["T09"])

    def test_search_never_reveals_a_title_held_only_in_the_vault(self):
        for q in ("charts", "hidden", "omar said"):
            with case(q=q):
                body = books(self.app, q=q)
                self.assertEqual((body["items"], body["total"]), ([], 0))

    def test_search_text_up_to_100_characters_is_accepted(self):
        self.assertEqual(books(self.app, q="x" * 100)["total"], 0)
        self.assertEqual(books(self.app, q="  " + "x" * 100 + "  ")["total"], 0)

    def test_search_text_over_100_characters_is_a_400(self):
        assert_bad_param(self, get(self.app, "/books", q="x" * 101), "q")


class TestDropdowns(unittest.TestCase):
    def setUp(self):
        self.app = tiny_app()

    def test_genre_dropdown(self):
        self.assertEqual(ids(books(self.app, genre="mystery")), ["T07", "T03", "T04", "T08"])
        self.assertEqual(ids(books(self.app, genre="history")), ["T10"])

    def test_format_dropdown(self):
        self.assertEqual(ids(books(self.app, format="audiobook")), ["T03", "T01"])
        self.assertEqual(ids(books(self.app, format="large_print")), ["T04"])

    def test_both_dropdowns_must_match(self):
        expected = {("mystery", "audiobook"): ["T03"], ("fiction", "audiobook"): ["T01"], ("poetry", "dvd"): []}
        for (genre, fmt), want in expected.items():
            with case(genre=genre, format=fmt):
                self.assertEqual(ids(books(self.app, genre=genre, format=fmt)), want)

    def test_dropdowns_search_and_branch_picker_all_combine_with_and(self):
        self.assertEqual(ids(books(self.app, genre="mystery", q="glass")), ["T04", "T08"])
        self.assertEqual(ids(books(self.app, genre="mystery", q="glass", branch="mill")), ["T04"])
        self.assertEqual(ids(books(self.app, genre="mystery", q="glass", branch="quay")), ["T08"])
        self.assertEqual(ids(books(self.app, format="book", q="harb")), ["T07", "T08"])
        self.assertEqual(ids(books(self.app, format="book", branch="mill")), ["T09", "T02"])

    def test_blank_dropdown_means_any(self):
        for query in ({"genre": ""}, {"format": ""}, {"genre": "", "format": "", "q": ""}):
            with case(**query):
                self.assertEqual(ids(books(self.app, **query)), TABLE_ORDER)

    def test_unknown_genre_is_a_400(self):
        for genre in ("romance", "crime", "Kids"):
            with case(genre=genre):
                assert_bad_param(self, get(self.app, "/books", genre=genre), "genre")

    def test_unknown_format_is_a_400(self):
        for fmt in ("vinyl", "print", "audio"):
            with case(format=fmt):
                assert_bad_param(self, get(self.app, "/books", format=fmt), "format")


class TestPagesAndOrder(unittest.TestCase):
    def setUp(self):
        self.app = tiny_app()

    def test_total_counts_every_match_not_one_page(self):
        body = books(self.app, q="harb", page_size=2)
        self.assertEqual((len(body["items"]), body["total"]), (2, 5))

    def test_matches_beyond_the_first_unfiltered_page_are_found(self):
        self.assertEqual(ids(books(self.app, q="glass", page_size=2)), ["T04", "T08"])
        self.assertEqual(ids(books(self.app, format="dvd", page_size=2)), ["T10"])

    def test_pages_cover_every_match_exactly_once(self):
        items = every_page(self.app, page_size=2, q="harb")
        self.assertEqual([item["id"] for item in items], ["T07", "T03", "T04", "T08", "T10"])

    def test_filtered_rows_keep_the_table_order(self):
        for query in ({"q": "harb"}, {"genre": "mystery"}, {"q": "calderon"}, {"format": "book"}):
            with case(**query):
                got = [item["id"] for item in every_page(self.app, page_size=3, **query)]
                self.assertEqual(got, [i for i in TABLE_ORDER if i in set(got)])

    def test_the_same_request_gives_the_same_answer(self):
        first = books(self.app, q="harb", page=2, page_size=2)
        self.assertEqual(books(self.app, q="harb", page=2, page_size=2), first)
        self.assertEqual(books(tiny_app(), q="harb", page=2, page_size=2), first)

    def test_a_page_past_the_end_is_empty(self):
        body = books(self.app, q="harb", page=4, page_size=2)
        self.assertEqual((body["items"], body["total"], body["page"]), ([], 5, 4))


if __name__ == "__main__":
    unittest.main()

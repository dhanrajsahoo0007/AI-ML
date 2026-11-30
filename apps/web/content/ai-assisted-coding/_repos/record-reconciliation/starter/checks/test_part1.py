import unittest

from recon.normalise import normalise_address, normalise_email, normalise_name, normalise_phone
from checks.support import case


class TestEmail(unittest.TestCase):
    def test_trimmed_and_lowercase(self):
        for raw, want in [("  Priya.Raman@Example.ORG ", "priya.raman@example.org"),
                          ("\tSAM.REYES@EXAMPLE.NET\n", "sam.reyes@example.net"),
                          ("ana.lima@example.com", "ana.lima@example.com")]:
            with case(raw=raw):
                self.assertEqual(normalise_email(raw), want)

    def test_dots_and_plus_tags_are_kept(self):
        self.assertEqual(normalise_email("Sam.Reyes+Billing@example.com"), "sam.reyes+billing@example.com")
        self.assertNotEqual(normalise_email("samreyes@example.com"), normalise_email("sam.reyes@example.com"))

    def test_nothing_usable_is_none(self):
        for raw in ["", "   ", "n/a", "a@b@example.com", "no email given"]:
            with case(raw=raw):
                self.assertIsNone(normalise_email(raw))


class TestPhone(unittest.TestCase):
    def test_uk_numbers_in_every_format(self):
        for raw in ["+44 7700 900123", "+447700900123", "07700 900123", "07700900123", "0044 7700 900123",
                    "+44 (0)7700 900123", "(07700) 900123", "07700-900-123", " 07700 900123 "]:
            with case(raw=raw):
                self.assertEqual(normalise_phone(raw), "+447700900123")

    def test_landlines(self):
        for raw in ["020 7946 0123", "(020) 7946 0123", "+44 20 7946 0123", "+44 (0)20 7946 0123", "0044 20 7946 0123"]:
            with case(raw=raw):
                self.assertEqual(normalise_phone(raw), "+442079460123")

    def test_other_countries(self):
        for raw in ["+1 (415) 555-0134", "001 415 555 0134", "+14155550134"]:
            with case(raw=raw):
                self.assertEqual(normalise_phone(raw), "+14155550134")

    def test_numbers_we_cannot_place_are_none(self):
        for raw in ["", "   ", "n/a", "7700 900123", "447700900123", "0123", "+44 7700"]:
            with case(raw=raw):
                self.assertIsNone(normalise_phone(raw))


class TestName(unittest.TestCase):
    SAME = [
        ["Robert Hale", "robert hale", "  ROBERT   HALE ", "Hale, Robert", "HALE, Robert", "HALE Robert",
         "Mr Robert Hale", "Mr. Robert Hale", "Dr Robert Hale"],
        ["Zoë Lindqvist", "Zoe Lindqvist", "ZOË LINDQVIST", "Lindqvist, Zoe"],
        ["Siobhan O'Neill", "Siobhan ONeill", "O'NEILL, Siobhan"],
        ["Grace Ng-Baptiste", "Grace Ng Baptiste", "NG-BAPTISTE, Grace"],
        ["Agnès Duarte", "Agnes Duarte", "Mrs Agnès Duarte"],
    ]
    DIFFERENT = [
        ("Robert Hale", "Ruth Hale"),
        ("R. Hale", "Robert Hale"),
        ("Lena Marsh", "Leon Marsh"),
        ("Robert Hale", "Robert Hales"),
        ("Robert Hale", "Robert"),
    ]

    def test_ways_of_writing_one_name_agree(self):
        for forms in self.SAME:
            first = normalise_name(forms[0])
            self.assertIsNotNone(first, forms[0])
            for form in forms[1:]:
                with case(a=forms[0], b=form):
                    self.assertEqual(normalise_name(form), first)

    def test_different_names_stay_different(self):
        for a, b in self.DIFFERENT:
            with case(a=a, b=b):
                self.assertNotEqual(normalise_name(a), normalise_name(b))

    def test_nothing_usable_is_none(self):
        for raw in ["", "   ", " . ", "Mr"]:
            with case(raw=raw):
                self.assertIsNone(normalise_name(raw))


class TestAddress(unittest.TestCase):
    SAME = [
        ["14 Tarrant Rd, Wenlow", "14 TARRANT ROAD, WENLOW", "14 Tarrant Rd., Wenlow", "14  tarrant road wenlow"],
        ["Flat 2, 9 Quarry Ln, Harnley", "flat 2 9 quarry lane harnley", "Apt 2, 9 Quarry Lane, Harnley"],
        ["3 St Elwen Cl, Wenlow", "3 Saint Elwen Close, Wenlow", "3 ST. ELWEN CLOSE, WENLOW"],
        ["12 Mill St, Wenlow", "12 Mill Street, Wenlow", "12 MILL ST., WENLOW"],
        ["5 Orchard Ave, Pellbrook", "5 Orchard Avenue, Pellbrook", "5 orchard av pellbrook"],
        ["21 Dove Cres, Marrowby", "21 Dove Crescent, Marrowby"],
    ]
    DIFFERENT = [
        ("14 Tarrant Road, Wenlow", "41 Tarrant Road, Wenlow"),
        ("12 Mill Street, Wenlow", "12 Mill Road, Wenlow"),
        ("12 Mill Street, Wenlow", "12 Mill Street, Harnley"),
        ("Flat 2, 9 Quarry Lane, Harnley", "Flat 3, 9 Quarry Lane, Harnley"),
        ("3 Saint Elwen Close, Wenlow", "3 Elwen Close, Wenlow"),
    ]

    def test_ways_of_writing_one_address_agree(self):
        for forms in self.SAME:
            first = normalise_address(forms[0])
            self.assertIsNotNone(first, forms[0])
            for form in forms[1:]:
                with case(a=forms[0], b=form):
                    self.assertEqual(normalise_address(form), first)

    def test_different_addresses_stay_different(self):
        for a, b in self.DIFFERENT:
            with case(a=a, b=b):
                self.assertNotEqual(normalise_address(a), normalise_address(b))

    def test_nothing_usable_is_none(self):
        for raw in ["", "   ", " , "]:
            with case(raw=raw):
                self.assertIsNone(normalise_address(raw))


if __name__ == "__main__":
    unittest.main()

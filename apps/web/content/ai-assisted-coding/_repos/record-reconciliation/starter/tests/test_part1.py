import unittest

from recon.normalise import normalise_address, normalise_email, normalise_name, normalise_phone


class TestNormalise(unittest.TestCase):
    def test_email_is_lowercase(self):
        self.assertEqual(normalise_email("Ana.Lima@Example.COM"), "ana.lima@example.com")

    def test_phone_with_and_without_the_country_code(self):
        self.assertEqual(normalise_phone("+44 7700 900123"), "+447700900123")
        self.assertEqual(normalise_phone("07700 900123"), "+447700900123")

    def test_name_order_and_case_do_not_matter(self):
        self.assertEqual(normalise_name("Hale, Robert"), normalise_name("robert  HALE"))

    def test_address_abbreviations(self):
        self.assertEqual(normalise_address("14 Tarrant Rd, Wenlow"), normalise_address("14 Tarrant Road, Wenlow"))


if __name__ == "__main__":
    unittest.main()

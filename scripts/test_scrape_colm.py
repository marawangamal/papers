import csv
import tempfile
import unittest
from unittest.mock import Mock

from bs4 import BeautifulSoup

if __package__:
    from .scrape_colm import Scraper
else:
    from scrape_colm import Scraper


def html(text):
    return BeautifulSoup(text, "html.parser")


VOLUME = """
<span class="paper-count">1 paper</span>
<li class="conference"><a title="paper title" href="/one">One</a></li>
<li class="workshop"><a title="paper title" href="/other">Other</a></li>
"""
PAPER = """
<h1 class="paper-title">One &amp; Two</h1>
<p class="paper-authors">Jane Doe, João Silva</p>
<p class="paper-abstract"><p>Code at https://github.com/Org/a<em>b</em>c.</p></p>
<div class="paper-actions">
    <a href="/one-Supplemental-Conference.zip">Supplement</a>
    <a href="/one-Paper-Conference.pdf">Paper</a>
</div>
"""


class ColmTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.scraper = Scraper(tmp.name)
        self.scraper.delay = 0
        self.scraper.fetch = Mock()

    def rows(self, filename):
        with (self.scraper.output_dir / filename).open(encoding="utf-8") as f:
            return list(csv.DictReader(f))

    def test_discover_years(self):
        self.scraper.fetch.return_value = html("""
            <ul class="proceedings-list">
                <li><a href="/paper_files/paper/2025">Second</a></li>
                <li><a href="/paper_files/paper/2024">First</a></li>
            </ul>
        """)
        self.assertEqual(self.scraper.available_years(), [2024, 2025])

    def test_export_once(self):
        self.scraper.fetch.side_effect = [html(VOLUME), html(PAPER)]
        self.scraper.scrape_year(2024)
        self.scraper.scrape_year(2024)
        self.assertEqual(len(self.rows("venues.csv")), 1)
        (paper,) = self.rows("papers.csv")
        self.assertEqual(paper["title"], "One & Two")
        self.assertEqual(paper["authors"], "Jane Doe|João Silva")
        self.assertEqual(paper["venue_abbrev"], "COLM")
        self.assertEqual(paper["venue_year"], "2024")
        self.assertEqual(paper["abstract"], "Code at https://github.com/Org/a_b_c.")
        self.assertEqual(paper["code_url"], "https://github.com/Org/a_b_c")
        self.assertEqual(
            paper["pdf_url"], "https://proceedings.colm.cc/one-Paper-Conference.pdf"
        )

    def test_fail_before_writing_incomplete_year(self):
        self.scraper.fetch.return_value = html(VOLUME.replace("1 paper", "2 papers"))
        with self.assertRaisesRegex(ValueError, "found 1 links"):
            self.scraper.scrape_year(2025)
        self.scraper.fetch.side_effect = [html(VOLUME), html("<p>Missing PDF</p>")]
        with self.assertRaisesRegex(ValueError, "Incomplete paper"):
            self.scraper.scrape_year(2025)
        self.assertEqual(self.rows("papers.csv"), [])
        self.assertEqual(self.rows("venues.csv"), [])

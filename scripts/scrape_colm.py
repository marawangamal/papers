"""Export the main conference papers from the official COLM proceedings."""

import argparse
import csv
import re
import time
from pathlib import Path
from urllib.parse import urljoin

from bs4 import BeautifulSoup
from requests.adapters import HTTPAdapter
from tqdm import tqdm
from urllib3.util.retry import Retry

if __package__:
    from .base import ConferenceScraper
else:
    from base import ConferenceScraper

BASE_URL = "https://proceedings.colm.cc"
CODE_URL = re.compile(
    r"https?://(?:github\.com|gitlab\.com|huggingface\.co|bitbucket\.org)/[\w.-]+/[^\s<>)}\]]+",
    re.IGNORECASE,
)


class Scraper(ConferenceScraper):
    def __init__(self, output_dir="dumps/colm"):
        Path(output_dir).mkdir(parents=True, exist_ok=True)
        super().__init__(output_dir)
        retries = Retry(
            total=3, backoff_factor=1, status_forcelist=(429, 500, 502, 503, 504)
        )
        self.session.mount(BASE_URL, HTTPAdapter(max_retries=retries))

    def fetch(self, path):
        response = self.session.get(urljoin(BASE_URL, path), timeout=30)
        response.raise_for_status()
        return BeautifulSoup(response.text, "html.parser")

    def available_years(self):
        index = self.fetch("/")
        links = index.select('.proceedings-list a[href^="/paper_files/paper/"]')
        years = {int(link["href"].rstrip("/").split("/")[-1]) for link in links}
        if not years:
            raise ValueError("No COLM proceedings found")
        return sorted(years)

    def get_paper(self, path, year):
        page = self.fetch(path)
        title = page.select_one(".paper-title")
        authors = page.select_one(".paper-authors")
        abstract = page.select_one(".paper-abstract")
        pdf = page.select_one('.paper-actions a[href$="-Paper-Conference.pdf"]')
        if not pdf or any(
            not tag or not tag.get_text(strip=True)
            for tag in (title, authors, abstract)
        ):
            raise ValueError(f"Incomplete paper metadata at {path}")

        # COLM renders underscores inside some repository names as Markdown emphasis.
        for em in abstract.find_all("em"):
            if re.search(r"\w$", str(em.previous_sibling or "")):
                em.replace_with(f"_{em.get_text()}_")
        abstract = abstract.get_text().strip()
        code = CODE_URL.search(abstract)
        return {
            "title": title.get_text().strip(),
            "authors": authors.get_text().strip().split(", "),
            "abstract": abstract,
            "venue_abbrev": "COLM",
            "venue_year": year,
            "pdf_url": urljoin(BASE_URL, pdf["href"]),
            "code_url": code.group().rstrip(".,;:") if code else None,
        }

    def scrape_year(self, year):
        with (self.output_dir / "venues.csv").open(encoding="utf-8") as f:
            if any(
                row["abbrev"] == "COLM" and int(row["year"]) == year
                for row in csv.DictReader(f)
            ):
                print(f"Skipping COLM {year}, already exported")
                return

        page = self.fetch(f"/paper_files/paper/{year}")
        links = page.select('li.conference a[title="paper title"]')
        count = page.select_one(".paper-count")
        if not count:
            raise ValueError(f"Missing paper count for COLM {year}")
        expected = int(count.get_text(strip=True).split()[0].replace(",", ""))
        if not links or len(links) != expected:
            raise ValueError(
                f"COLM {year} lists {expected} papers but found {len(links)} links"
            )

        # Fetch the whole year before appending to the CSVs so a failed request is retryable.
        papers = []
        for link in tqdm(links, desc=f"COLM {year}", unit="paper"):
            time.sleep(self.delay)
            papers.append(self.get_paper(link["href"], year))

        if len({paper["title"].lower() for paper in papers}) != expected:
            raise ValueError(f"Duplicate paper titles in COLM {year}")
        for paper in papers:
            self.save_paper(paper)
        self.save_venue(
            {"title": "Conference on Language Modeling", "abbrev": "COLM", "year": year}
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--years", nargs="+", type=int, help="Defaults to all published years"
    )
    parser.add_argument("--output-dir", default="dumps/colm")
    args = parser.parse_args()

    scraper = Scraper(args.output_dir)
    for year in args.years or scraper.available_years():
        scraper.scrape_year(year)

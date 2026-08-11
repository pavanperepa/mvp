import asyncio
import ipaddress
import socket
from dataclasses import dataclass
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup


class ScrapeError(RuntimeError):
    pass


@dataclass
class ScrapedPage:
    url: str
    title: str
    site_name: str
    description: str
    headings: list[str]
    paragraphs: list[str]
    links: list[str]
    anchors: list[str]
    contact_text: str = ""

    @property
    def text(self) -> str:
        return " ".join([self.title, self.site_name, self.description, *self.headings, *self.paragraphs])


class WebScraper:
    relevant_terms = {
        "about": 100, "services": 95, "capabilities": 90, "expertise": 90,
        "markets": 85, "industries": 85, "solutions": 80, "work": 75, "projects": 75,
        "portfolio": 75, "case-studies": 75, "customers": 70,
    }

    def __init__(self, max_pages: int = 5):
        self.max_pages = min(max(max_pages, 1), 5)

    async def scrape(self, start_url: str) -> list[ScrapedPage]:
        await ensure_public_url(start_url)
        headers = {"User-Agent": "ScoutProfileBot/0.1 (+public profile extraction)"}
        async with httpx.AsyncClient(headers=headers, timeout=12, follow_redirects=True) as client:
            first = await self.fetch(client, start_url)
            links = self._rank_links(first, start_url)[: self.max_pages - 1]
            results = await asyncio.gather(*(self.fetch(client, url) for url in links), return_exceptions=True)
            return [first, *(result for result in results if isinstance(result, ScrapedPage))]

    async def fetch(self, client: httpx.AsyncClient, url: str) -> ScrapedPage:
        response = await client.get(url)
        response.raise_for_status()
        if "text/html" not in response.headers.get("content-type", ""):
            raise ScrapeError(f"Unsupported content type at {url}")
        return self.parse(str(response.url), response.text)

    @staticmethod
    def parse(url: str, html: str) -> ScrapedPage:
        soup = BeautifulSoup(html, "html.parser")
        links = _unique(
            urljoin(url, str(node.get("href"))) for node in soup.select("a[href]")
            if not str(node.get("href")).startswith(("#", "mailto:", "tel:", "javascript:"))
        )
        for node in soup(["script", "style", "noscript", "svg"]):
            node.decompose()
        # Office addresses almost always live in the footer, so keep that text for
        # location mining before it is stripped out of the main content.
        contact_text = " ".join(
            node.get_text(" ", strip=True) for node in soup.select("footer, address, [class*=address], [class*=contact]")
        )[:5000]
        for node in soup(["nav", "footer"]):
            node.decompose()
        meta = soup.find("meta", attrs={"name": "description"})
        site_meta = soup.find("meta", attrs={"property": "og:site_name"})
        title = soup.title.get_text(" ", strip=True) if soup.title else ""
        site_name = str(site_meta.get("content", "")).strip() if site_meta else ""
        description = str(meta.get("content", "")).strip() if meta else ""
        headings = _unique(node.get_text(" ", strip=True) for node in soup.select("h1, h2, h3"))[:50]
        paragraphs = _unique(
            text for node in soup.select("main p, article p, section p, body p")
            if len(text := node.get_text(" ", strip=True)) >= 35
        )[:100]
        anchors = _unique(node.get_text(" ", strip=True) for node in soup.select("a[href]") if node.get_text(" ", strip=True))
        return ScrapedPage(url, title, site_name, description, headings, paragraphs, links, anchors, contact_text)

    def _rank_links(self, page: ScrapedPage, start_url: str) -> list[str]:
        source_host = _host(start_url)
        ranked: list[tuple[int, str]] = []
        for link in page.links:
            parsed = urlparse(link)
            if _host(link) != source_host or link.rstrip("/") == start_url.rstrip("/"):
                continue
            path = parsed.path.lower()
            segments = [segment for segment in path.split("/") if segment]
            if segments and len(segments[0]) == 2:
                continue
            score = max((weight for term, weight in self.relevant_terms.items() if term in path), default=0)
            if not score and len(segments) == 1:
                score = 60
            if score:
                ranked.append((score, link.split("#", 1)[0]))
        selected: list[str] = []
        categories: set[str] = set()
        for _, url in sorted(ranked, key=lambda item: -item[0]):
            category = next((segment for segment in urlparse(url).path.split("/") if segment), url)
            if category in categories:
                continue
            categories.add(category)
            selected.append(url)
        return selected


async def ensure_public_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ScrapeError("Only public HTTP(S) URLs are supported")
    try:
        records = await asyncio.to_thread(socket.getaddrinfo, parsed.hostname, None)
    except socket.gaierror as exc:
        raise ScrapeError("Website hostname could not be resolved") from exc
    if any(not ipaddress.ip_address(record[4][0]).is_global for record in records):
        raise ScrapeError("Private or local network URLs are not allowed")


def _host(url: str) -> str:
    return (urlparse(url).hostname or "").lower().removeprefix("www.")


def _unique(values) -> list[str]:
    return list(dict.fromkeys(value.strip() for value in values if value and value.strip()))

import re
from typing import Literal, Protocol
from urllib.parse import urlparse

import yake

from app.models.profile import Profile
from app.schemas.intelligence import ProfileSignals
from app.services.scraper_service import ScrapedPage


class IntelligenceProvider(Protocol):
    async def extract_profile(self, pages: list[ScrapedPage], website_url: str) -> ProfileSignals: ...


class LocalIntelligenceProvider:
    """Extracts evidence-backed phrases without client rules or external model APIs."""

    def __init__(self) -> None:
        self.extractor = yake.KeywordExtractor(lan="en", n=3, dedupLim=0.8, top=40)

    async def extract_profile(self, pages: list[ScrapedPage], website_url: str) -> ProfileSignals:
        if not pages:
            raise ValueError("No readable website content was found")
        text = " ".join(page.text for page in pages)
        keywords = self._keywords(text)
        headings = self._headings(pages)
        services = self._service_phrases(pages, headings, keywords)
        industries = self._category_phrases(pages, keywords, ("industries", "markets", "sectors"), 8)
        capabilities = self._category_phrases(pages, keywords, ("capabilities", "expertise", "solutions"), 8)
        project_types = [phrase for phrase in keywords if any(word in phrase.lower() for word in ("project", "development", "program", "initiative"))][:8]
        target_customers = self._context_phrases(text, keywords, ("clients", "customers", "organizations", "partners", "serve"), 8)
        collaborators = self._context_phrases(text, keywords, ("collaborate", "partners", "consultants", "team", "together"), 8)
        return ProfileSignals(
            company_name=self._company_name(pages[0], website_url),
            summary=self._summary(pages),
            industries=industries,
            services=services,
            expertise=_unique([*services, *capabilities, *keywords[:5]])[:12],
            capabilities=capabilities,
            project_types=project_types,
            locations=self._locations(" ".join([*(page.contact_text for page in pages), text])),
            target_customers=target_customers,
            collaborator_types=collaborators,
            keywords=keywords[:20],
        )

    def _keywords(self, text: str) -> list[str]:
        values = []
        for phrase, _ in self.extractor.extract_keywords(text[:60000]):
            clean = re.sub(r"\s+", " ", phrase).strip(" -–—|:;,.()")
            if 3 <= len(clean) <= 60 and not clean.isdigit() and not clean.lower().startswith(("http", "www")):
                values.append(clean.title())
        return _unique(values)

    @staticmethod
    def _headings(pages: list[ScrapedPage]) -> list[str]:
        generic = {"about", "about us", "home", "learn more", "contact", "menu", "our work", "our people", "news"}
        return _unique(
            heading for page in pages for heading in page.headings
            if heading.lower().strip() not in generic
            and 1 <= len(heading.split()) <= 6
            and len(heading) <= 60
            and not any(character.isdigit() for character in heading)
        )

    @staticmethod
    def _service_phrases(pages: list[ScrapedPage], headings: list[str], keywords: list[str]) -> list[str]:
        generic_slugs = {"about", "about-us", "services", "capabilities", "solutions", "work", "projects", "portfolio", "home"}
        slugs = []
        contextual = []
        common = _common_headings(pages)
        for page in pages[1:]:
            segments = [segment for segment in urlparse(page.url).path.split("/") if segment]
            if segments and segments[0].lower() not in generic_slugs and len(segments[0]) > 2:
                slugs.append(segments[0].replace("-", " ").title())
            page_hint = f"{page.url} {page.title}".lower()
            if any(cue in page_hint for cue in ("service", "capabilit", "solution", "expertise")):
                for value in page.headings:
                    if value.lower() not in common:
                        contextual.extend(_heading_clauses(value))
        clean_context = [
            value for value in contextual
            if 1 <= len(value.split()) <= 5 and len(value) <= 55
            and value.lower() not in {"learn more", "read more", "contact us", "view all", "services", "projects", "markets"}
            and not any(character.isdigit() for character in value)
        ]
        keyword_headings = [phrase for phrase in keywords if any(phrase.lower() in heading.lower() for heading in headings)]
        return _unique([*slugs, *clean_context, *keyword_headings, *keywords])[:8]

    @staticmethod
    def _category_phrases(pages: list[ScrapedPage], keywords: list[str], cues: tuple[str, ...], limit: int) -> list[str]:
        common = _common_headings(pages)
        values = []
        for page in pages:
            hint = f"{page.url} {page.title}".lower()
            if any(cue in hint for cue in cues):
                values.extend(value for value in page.headings if value.lower() not in common)
                values.extend(page.anchors)
            elif any(any(cue in heading.lower() and heading.lower().strip() != cue for cue in cues) for heading in page.headings):
                values.extend(page.anchors)
        clean = [
            value for value in values
            if 1 <= len(value.split()) <= 5 and len(value) <= 55
            and value.lower() not in {"learn more", "read more", "contact us", "view all", "services", "projects", "markets", "market", "service"}
            and not any(character.isdigit() for character in value)
        ]
        contextual_keywords = [phrase for phrase in keywords if any(cue in phrase.lower() for cue in cues)]
        return _unique([*clean, *contextual_keywords, *keywords])[:limit]

    @staticmethod
    def _context_phrases(text: str, keywords: list[str], cues: tuple[str, ...], limit: int) -> list[str]:
        sentences = re.split(r"(?<=[.!?])\s+", text)
        context = " ".join(sentence for sentence in sentences if any(cue in sentence.lower() for cue in cues))
        matches = [phrase for phrase in keywords if phrase.lower() in context.lower()]
        return matches[:limit]

    @staticmethod
    def _company_name(page: ScrapedPage, website_url: str) -> str:
        generic = {"about", "about us", "home", "services", "who we are"}
        if page.site_name and page.site_name.lower() not in generic and "." not in page.site_name:
            return page.site_name[:200]
        parts = [part.strip() for part in re.split(r"\s*(?:[|–—]| - |::|:)\s*", page.title) if part.strip()]
        for candidate in parts:
            if candidate.lower() not in generic and ".com" not in candidate.lower():
                return candidate[:200]
        domain = urlparse(website_url).netloc.removeprefix("www.").split(".")[0]
        return re.sub(r"-(?:us|usa)$", "", domain, flags=re.IGNORECASE).replace("-", " ").title()

    @staticmethod
    def _summary(pages: list[ScrapedPage]) -> str:
        values = [page.description for page in pages if page.description]
        values.extend(paragraph for page in pages for paragraph in page.paragraphs)
        return next((re.sub(r"\s+", " ", value).strip()[:1000] for value in values if len(value.strip()) >= 60), "")

    @staticmethod
    def _locations(text: str) -> list[str]:
        state_codes = "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC"
        return _unique(re.findall(rf"\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)*,\s(?:{state_codes}))\b", text))[:8]


def _unique(values) -> list[str]:
    return list(dict.fromkeys(value.strip() for value in values if value and value.strip()))


def _common_headings(pages: list[ScrapedPage]) -> set[str]:
    counts: dict[str, int] = {}
    for page in pages:
        for value in set(heading.lower() for heading in page.headings):
            counts[value] = counts.get(value, 0) + 1
    return {value for value, count in counts.items() if count >= 2}


def _heading_clauses(value: str) -> list[str]:
    return [clause.strip() for clause in re.split(r"[.!?]+", value) if 1 <= len(clause.strip().split()) <= 6]

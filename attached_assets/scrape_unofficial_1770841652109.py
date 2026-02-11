#!/usr/bin/env python3
"""
Scraper for unofficial SXSW events from rsvpatx.com.

Fetches the main event listing, then follows each RSVP link to extract
event details from Eventbrite, Luma, Splashthat, and other platforms.
Each event is saved as a Markdown file in sxsw_unofficial/.
"""

import os
import re
import json
import time
import unicodedata
from pathlib import Path
from urllib.parse import urlparse

import requests
from bs4 import BeautifulSoup

OUTPUT_DIR = Path(__file__).parent / "sxsw_unofficial"
RSVP_LIST_URL = "https://rsvpatx.com/rsvp-list"

# Respectful delay between requests (seconds)
REQUEST_DELAY = 2.0

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

SESSION = requests.Session()
SESSION.headers.update(HEADERS)


def slugify(text: str) -> str:
    """Convert text to a filesystem-safe slug."""
    text = unicodedata.normalize("NFKD", text)
    text = text.encode("ascii", "ignore").decode("ascii")
    text = re.sub(r"[^\w\s-]", "", text.lower())
    text = re.sub(r"[-\s]+", "-", text).strip("-")
    return text[:120]


def escape_yaml(text: str) -> str:
    """Escape special characters for YAML string values."""
    return text.replace('"', '\\"').replace("\n", " ").strip()


def _clean_event(event: dict):
    """Remove garbage values that appear from JS-rendered page artifacts."""
    garbage_values = {"autocomplete", "search", "select", "enter", "click", ""}
    for key in ["location", "description", "date", "time", "organizer"]:
        val = event.get(key, "")
        if isinstance(val, str) and val.strip().lower() in garbage_values:
            event.pop(key, None)
    # Remove descriptions that are just addresses (very short with numbers)
    desc = event.get("description", "")
    if desc and len(desc) < 60 and re.match(r"^\d+\s+\w+", desc):
        # Looks like a street address, not a description — move to location if empty
        if not event.get("location"):
            event["location"] = desc
        event.pop("description", None)


def save_event_md(event: dict):
    """Save a single event dict as a Markdown file."""
    _clean_event(event)
    slug = slugify(event.get("title", "untitled"))
    if not slug:
        slug = "untitled"

    filepath = OUTPUT_DIR / f"{slug}.md"

    # Build YAML frontmatter
    lines = ["---"]
    lines.append(f'title: "{escape_yaml(event.get("title", ""))}"')
    if event.get("date"):
        lines.append(f'date: "{escape_yaml(event["date"])}"')
    if event.get("time"):
        lines.append(f'time: "{escape_yaml(event["time"])}"')
    if event.get("location"):
        lines.append(f'location: "{escape_yaml(event["location"])}"')
    if event.get("organizer"):
        lines.append(f'organizer: "{escape_yaml(event["organizer"])}"')
    if event.get("price"):
        lines.append(f'price: "{escape_yaml(event["price"])}"')
    if event.get("tags"):
        tag_list = json.dumps(event["tags"])
        lines.append(f"tags: {tag_list}")
    if event.get("rsvp_url"):
        lines.append(f'rsvp_url: "{event["rsvp_url"]}"')
    if event.get("platform"):
        lines.append(f'platform: "{event["platform"]}"')
    lines.append(f'source: "rsvpatx.com"')
    lines.append("---")
    lines.append("")

    # Title
    lines.append(f'# {event.get("title", "Untitled")}')
    lines.append("")

    # Metadata summary
    if event.get("date") or event.get("time"):
        dt = " | ".join(filter(None, [event.get("date"), event.get("time")]))
        lines.append(f"**When:** {dt}")
    if event.get("location"):
        lines.append(f'**Where:** {event["location"]}')
    if event.get("organizer"):
        lines.append(f'**Organizer:** {event["organizer"]}')
    if event.get("price"):
        lines.append(f'**Price:** {event["price"]}')
    if event.get("rsvp_url"):
        lines.append(f'**RSVP:** [{event["rsvp_url"]}]({event["rsvp_url"]})')
    lines.append("")

    # Description
    if event.get("description"):
        lines.append("## Description")
        lines.append("")
        lines.append(event["description"])
        lines.append("")

    # Tags
    if event.get("tags"):
        lines.append("## Tags")
        lines.append("")
        lines.append(", ".join(event["tags"]))
        lines.append("")

    filepath.write_text("\n".join(lines), encoding="utf-8")
    print(f"  Saved: {filepath.name}")


def detect_platform(url: str) -> str:
    """Detect which platform a URL belongs to."""
    domain = urlparse(url).netloc.lower()
    if "eventbrite" in domain:
        return "eventbrite"
    elif "luma" in domain or "lu.ma" in domain:
        return "luma"
    elif "splashthat" in domain:
        return "splashthat"
    elif "swoogo" in domain:
        return "swoogo"
    elif "docs.google.com" in domain or "forms.google" in domain:
        return "google_form"
    else:
        return "generic"


def fetch_page(url: str) -> BeautifulSoup | None:
    """Fetch a URL and return parsed BeautifulSoup, or None on failure."""
    try:
        resp = SESSION.get(url, timeout=20, allow_redirects=True)
        resp.raise_for_status()
        return BeautifulSoup(resp.text, "lxml")
    except requests.RequestException as e:
        print(f"    Failed to fetch {url}: {e}")
        return None


def scrape_eventbrite(url: str, event: dict):
    """Extract event details from an Eventbrite page.

    Eventbrite pages are heavily JS-rendered, so we prioritize JSON-LD
    structured data and meta tags over DOM scraping.
    """
    soup = fetch_page(url)
    if not soup:
        return

    # Prioritize JSON-LD (most reliable for Eventbrite)
    _extract_jsonld(soup, event)

    # Then meta tags
    _extract_meta_tags(soup, event)

    # Fallback to DOM scraping for anything still missing
    if not event.get("title"):
        title_el = soup.select_one("h1")
        if title_el:
            event["title"] = title_el.get_text(strip=True)

    # Organizer (often available in static HTML)
    if not event.get("organizer"):
        org_el = soup.select_one(
            "[class*='organizer'] [class*='name'], [class*='organizer'] a"
        )
        if org_el:
            text = org_el.get_text(strip=True)
            if text and text.lower() not in ("autocomplete", ""):
                event["organizer"] = text


def scrape_luma(url: str, event: dict):
    """Extract event details from a Luma (lu.ma) page."""
    soup = fetch_page(url)
    if not soup:
        return

    # Luma often has good meta tags
    _extract_meta_tags(soup, event)

    # Title
    if not event.get("title"):
        title_el = soup.select_one("h1, [class*='title']")
        if title_el:
            event["title"] = title_el.get_text(strip=True)

    # Description
    if not event.get("description"):
        desc_el = soup.select_one(
            "[class*='description'], [class*='content'], [class*='about']"
        )
        if desc_el:
            event["description"] = desc_el.get_text("\n", strip=True)

    # Try JSON-LD
    _extract_jsonld(soup, event)


def scrape_splashthat(url: str, event: dict):
    """Extract event details from a Splashthat page."""
    soup = fetch_page(url)
    if not soup:
        return

    _extract_meta_tags(soup, event)

    # Title
    if not event.get("title"):
        title_el = soup.select_one("h1, [class*='title'], [class*='event-name']")
        if title_el:
            event["title"] = title_el.get_text(strip=True)

    # Date
    date_el = soup.select_one("[class*='date'], [class*='when']")
    if date_el:
        event["date"] = date_el.get_text(strip=True)

    # Location
    loc_el = soup.select_one("[class*='location'], [class*='venue'], [class*='where']")
    if loc_el:
        event["location"] = loc_el.get_text(" ", strip=True)

    # Description
    if not event.get("description"):
        desc_el = soup.select_one(
            "[class*='description'], [class*='details'], [class*='about']"
        )
        if desc_el:
            event["description"] = desc_el.get_text("\n", strip=True)

    _extract_jsonld(soup, event)


def scrape_generic(url: str, event: dict):
    """Extract event details from a generic webpage using common patterns."""
    soup = fetch_page(url)
    if not soup:
        return

    # Try meta tags first (og:title, og:description, etc.)
    _extract_meta_tags(soup, event)

    # Title fallback
    if not event.get("title"):
        title_el = soup.select_one("h1")
        if title_el:
            event["title"] = title_el.get_text(strip=True)

    # Description fallback
    if not event.get("description"):
        # Try common description containers
        for sel in ["[class*='description']", "[class*='about']", "[class*='content']",
                     "article", "main", "[class*='detail']"]:
            desc_el = soup.select_one(sel)
            if desc_el:
                text = desc_el.get_text("\n", strip=True)
                if len(text) > 50:
                    event["description"] = text[:3000]  # Cap at reasonable length
                    break

    # Try JSON-LD
    _extract_jsonld(soup, event)


def _extract_meta_tags(soup: BeautifulSoup, event: dict):
    """Extract data from Open Graph and other meta tags."""
    # Title
    og_title = soup.find("meta", property="og:title")
    if og_title and og_title.get("content"):
        if not event.get("title"):
            event["title"] = og_title["content"].strip()

    # Description
    og_desc = soup.find("meta", property="og:description")
    if og_desc and og_desc.get("content"):
        if not event.get("description"):
            event["description"] = og_desc["content"].strip()

    # Also check standard meta description
    if not event.get("description"):
        meta_desc = soup.find("meta", attrs={"name": "description"})
        if meta_desc and meta_desc.get("content"):
            event["description"] = meta_desc["content"].strip()


def _extract_jsonld(soup: BeautifulSoup, event: dict):
    """Extract structured data from JSON-LD script tags."""
    scripts = soup.find_all("script", type="application/ld+json")
    for script in scripts:
        try:
            data = json.loads(script.string)
            # Handle both single objects and arrays
            items = data if isinstance(data, list) else [data]
            for item in items:
                if item.get("@type") in ("Event", "SocialEvent", "MusicEvent"):
                    if not event.get("title") and item.get("name"):
                        event["title"] = item["name"]
                    if not event.get("description") and item.get("description"):
                        event["description"] = item["description"]
                    if not event.get("date") and item.get("startDate"):
                        event["date"] = item["startDate"]
                    if not event.get("time"):
                        start = item.get("startDate", "")
                        end = item.get("endDate", "")
                        if "T" in start:
                            time_part = start.split("T")[1].split("+")[0].split("Z")[0]
                            event["time"] = time_part
                    if not event.get("location"):
                        loc = item.get("location", {})
                        if isinstance(loc, dict):
                            parts = []
                            if loc.get("name"):
                                parts.append(loc["name"])
                            addr = loc.get("address", {})
                            if isinstance(addr, dict):
                                for field in ["streetAddress", "addressLocality", "addressRegion"]:
                                    if addr.get(field):
                                        parts.append(addr[field])
                            elif isinstance(addr, str):
                                parts.append(addr)
                            if parts:
                                event["location"] = ", ".join(parts)
                    if not event.get("organizer"):
                        org = item.get("organizer", {})
                        if isinstance(org, dict) and org.get("name"):
                            event["organizer"] = org["name"]
                        elif isinstance(org, str):
                            event["organizer"] = org
                    # Offers / price
                    if not event.get("price"):
                        offers = item.get("offers", {})
                        if isinstance(offers, dict) and offers.get("price"):
                            price = offers["price"]
                            currency = offers.get("priceCurrency", "")
                            event["price"] = f"{currency} {price}".strip()
                        elif isinstance(offers, list) and offers:
                            prices = [
                                str(o.get("price", ""))
                                for o in offers if o.get("price") is not None
                            ]
                            if prices:
                                event["price"] = " / ".join(set(prices))
        except (json.JSONDecodeError, TypeError, AttributeError):
            continue


def get_event_listings() -> list[dict]:
    """
    Fetch the rsvpatx.com RSVP list page and extract all events
    with their names and RSVP URLs.

    The page is a Squarespace site where events are listed as <p> tags
    with bullet characters (•) followed by the event name and an RSVP <a> tag.
    Example: <p>• Event Name <a href="...">RSVP</a></p>
    """
    print(f"Fetching event listing from {RSVP_LIST_URL}...")
    soup = fetch_page(RSVP_LIST_URL)
    if not soup:
        print("Failed to fetch the RSVP list page.")
        return []

    events = []
    current_date_context = ""

    # The page uses <p> tags with bullet points (•) for event entries.
    # Date headers appear as standalone <p> or heading tags like "March 7, 2025 (Friday)"
    all_paragraphs = soup.find_all(["p", "h2", "h3", "h4"])

    for el in all_paragraphs:
        text = el.get_text(strip=True)
        if not text:
            continue

        # Check if this is a date header (e.g., "March 7, 2025 (Friday)" or "Added 2/3/26:")
        date_match = re.search(
            r"(March|February|January)\s+\d{1,2},?\s+\d{4}", text, re.IGNORECASE
        )
        if date_match and len(text) < 60 and "•" not in text:
            current_date_context = date_match.group(0)
            continue

        added_match = re.match(r"Added\s+(\d{1,2}/\d{1,2}/\d{2,4})", text)
        if added_match:
            # "Added" dates are when the event was added to the list, NOT the event date.
            # Don't use these as event dates.
            continue

        # Check if this paragraph contains a bullet-pointed event
        if "•" not in text:
            continue

        # Find the RSVP link in this element
        link = el.find("a", href=True)
        if not link:
            continue

        href = link.get("href", "").strip()
        if not href or href.startswith("#") or href.startswith("javascript:"):
            continue

        # Skip purely internal navigation links (but keep rsvpatx RSVP forms)
        parsed = urlparse(href)
        if parsed.netloc and "rsvpatx.com" in parsed.netloc:
            if "/rsvp/" not in parsed.path and "/event/" not in parsed.path:
                continue

        # Extract event name: the text content minus the bullet and the link text
        # The structure is: "• Event Name RSVP" where RSVP is the link text
        event_name = text
        link_text = link.get_text(strip=True)
        # Remove the link text (usually "RSVP") from the event name
        if link_text:
            event_name = event_name.replace(link_text, "")
        # Clean up
        event_name = event_name.strip().strip("•–-·").strip()

        if not event_name or len(event_name) < 3:
            continue

        event = {
            "title": event_name,
            "rsvp_url": href,
            "platform": detect_platform(href),
        }
        if current_date_context:
            event["date"] = current_date_context

        events.append(event)

    # Also check <li> tags as a fallback (some sections may use lists)
    for li in soup.find_all("li"):
        text = li.get_text(strip=True)
        if not text or len(text) < 5:
            continue
        link = li.find("a", href=True)
        if not link:
            continue
        href = link.get("href", "").strip()
        if not href or href.startswith("#"):
            continue
        # Only include if it looks like an event (has RSVP-like link)
        link_text = link.get_text(strip=True).lower()
        if "rsvp" not in link_text and "register" not in link_text and "ticket" not in link_text:
            continue
        event_name = text
        for rm in ["RSVP", "rsvp", "Register", "Tickets"]:
            event_name = event_name.replace(rm, "")
        event_name = event_name.strip().strip("•–-·").strip()
        if event_name and len(event_name) >= 3:
            events.append({
                "title": event_name,
                "rsvp_url": href,
                "platform": detect_platform(href),
            })

    # Deduplicate by URL
    seen_urls = set()
    unique_events = []
    for ev in events:
        if ev["rsvp_url"] not in seen_urls:
            seen_urls.add(ev["rsvp_url"])
            unique_events.append(ev)

    return unique_events


def scrape_event_details(event: dict):
    """Fetch and parse the RSVP link for a single event to add details."""
    url = event.get("rsvp_url", "")
    if not url:
        return

    platform = event.get("platform", "generic")

    scrapers = {
        "eventbrite": scrape_eventbrite,
        "luma": scrape_luma,
        "splashthat": scrape_splashthat,
        "generic": scrape_generic,
        "swoogo": scrape_generic,
        "google_form": lambda u, e: None,  # Can't extract much from Google Forms
    }

    scraper = scrapers.get(platform, scrape_generic)
    scraper(url, event)


def scrape_all_events():
    """Main entry point: list events, scrape details, save .md files."""
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    print("Starting RSVPatx unofficial events scraper")
    print(f"Target: {RSVP_LIST_URL}")
    print(f"Output: {OUTPUT_DIR}/")
    print()

    events = get_event_listings()
    print(f"Found {len(events)} events on the listing page.\n")

    if not events:
        print("No events found. The page structure may have changed.")
        return

    for i, event in enumerate(events, 1):
        print(f"[{i}/{len(events)}] {event['title']}")
        print(f"    Platform: {event['platform']} | URL: {event['rsvp_url']}")

        scrape_event_details(event)
        save_event_md(event)
        time.sleep(REQUEST_DELAY)

    print(f"\nDone! {len(events)} events saved to {OUTPUT_DIR}/")


if __name__ == "__main__":
    scrape_all_events()

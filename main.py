#!/usr/bin/env python3
"""
Wikipedia Page Verification Tool

This script verifies Wikipedia pages for compliance with Wikipedia policies,
checks links, and analyzes content quality using AI.

Developed by: Your Name
Version: 1.0
"""

import os
from dotenv import load_dotenv

load_dotenv()

# ============================================================================
# Configuration
# ============================================================================

USER_AGENT = os.getenv("USER_AGENT", "WikipediaVerifierBot/1.0 (https://example.com; contact@example.com)")
REQUEST_TIMEOUT = int(os.getenv("REQUEST_TIMEOUT", "15"))
MAX_EXTERNAL_LINKS = int(os.getenv("MAX_EXTERNAL_LINKS", "100"))
GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY", "")

# ============================================================================

import re
import json
import concurrent.futures
import sys
import argparse
import warnings
from urllib.parse import urlparse, urljoin
from datetime import datetime
from typing import Dict, List, Set, Tuple, Optional, Any

# Suppress insecure request warnings
import urllib3
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

import webbrowser
import wikipediaapi
import requests
from google import genai
from google.genai import types as genai_types
from bs4 import BeautifulSoup
from colorama import init, Fore, Style

# Initialize colorama for cross-platform colored output
init(autoreset=True)

# ============================================================================
# Wikipedia Policy Definitions
# ============================================================================

WIKIPEDIA_POLICIES = {
    "neutral_point_of_view": {
        "name": "Neutral Point of View (NPOV)",
        "description": "All content must be written from a neutral point of view, representing significant views fairly, proportionately, and without bias.",
        "reference": "https://en.wikipedia.org/wiki/Wikipedia:NPOV",
        "check_prompt": """
        Evaluate the following Wikipedia article text for neutrality (NPOV).
        Look for:
        1. Promotional or advertising language
        2. Loaded or biased terms
        3. Undue weight given to fringe perspectives
        4. POV-pushing language
        5. Editorializing statements

        Respond with:
        - SCORE: 1-10 (10 = completely neutral)
        - ISSUES: List specific neutrality issues found, if any
        - RECOMMENDATIONS: How to improve neutrality
        """
    },
    "verifiability": {
        "name": "Verifiability",
        "description": "Material challenged or likely to be challenged, and all quotations, must be attributed to a reliable, published source.",
        "reference": "https://en.wikipedia.org/wiki/Wikipedia:Verifiability",
        "check_prompt": """
        Evaluate the following Wikipedia article text for verifiability.
        Look for:
        1. Unsourced or insufficiently sourced claims
        2. Statements that would likely be challenged but lack citations
        3. Quotations without proper attribution
        4. Reliance on questionable or unreliable sources
        5. Missing citation tags

        Respond with:
        - SCORE: 1-10 (10 = fully verified)
        - ISSUES: List specific verifiability issues found, if any
        - RECOMMENDATIONS: How to improve verifiability
        """
    },
    "no_original_research": {
        "name": "No Original Research (NOR)",
        "description": "Wikipedia does not publish original thought. All material must be attributable to a reliable, published source.",
        "reference": "https://en.wikipedia.org/wiki/Wikipedia:No_original_research",
        "check_prompt": """
        Evaluate the following Wikipedia article text for original research (NOR).
        Look for:
        1. Novel analysis or synthesis not directly stated by sources
        2. Personal opinions or interpretations
        3. Speculative or hypothetical statements
        4. New conclusions drawn from combining sources
        5. Unpublished ideas or theories

        Respond with:
        - SCORE: 1-10 (10 = no original research)
        - ISSUES: List specific original research issues found, if any
        - RECOMMENDATIONS: How to fix original research issues
        """
    },
    "notability": {
        "name": "Notability",
        "description": "The topic should have received significant coverage in reliable sources that are independent of the subject.",
        "reference": "https://en.wikipedia.org/wiki/Wikipedia:Notability",
        "check_prompt": """
        Evaluate the following Wikipedia article text for notability.
        Look for:
        1. Whether the topic has significant independent coverage
        2. Whether sources demonstrate notability
        3. Whether the article would likely survive an AfD (Articles for Deletion)
        4. Evidence of promotional or autobiographical content

        Respond with:
        - SCORE: 1-10 (10 = clearly notable)
        - ISSUES: List specific notability concerns, if any
        - RECOMMENDATIONS: Whether the article should be merged or kept
        """
    },
    "copyright": {
        "name": "Copyright Compliance",
        "description": "Content must not violate copyright. Text must be original or properly attributed and paraphrased.",
        "reference": "https://en.wikipedia.org/wiki/Wikipedia:Copyrights",
        "check_prompt": """
        Evaluate the following Wikipedia article text for copyright issues.
        Look for:
        1. Possible close paraphrasing
        2. Direct copying without attribution
        3. Excessive quotation
        4. Content that seems too closely mirroring a source

        Respond with:
        - SCORE: 1-10 (10 = no copyright issues)
        - ISSUES: List potential copyright concerns, if any
        - RECOMMENDATIONS: How to address copyright issues
        """
    }
}


# ============================================================================
# Wikipedia Data Fetcher
# ============================================================================

class WikipediaFetcher:
    """Fetch and parse Wikipedia page content."""

    def __init__(self, user_agent: str = USER_AGENT):
        self.user_agent = user_agent
        self.wiki_wp = wikipediaapi.Wikipedia(
            language='en',
            extract_format=wikipediaapi.ExtractFormat.WIKI,
            user_agent=user_agent
        )

    def get_page(self, title: str) -> Optional[Any]:
        """Fetch a Wikipedia page by title."""
        try:
            page = self.wiki_wp.page(title)
            if not page.exists():
                print(f"{Fore.RED}✗ Page '{title}' does not exist.{Style.RESET_ALL}")
                return None
            return page
        except Exception as e:
            print(f"{Fore.RED}✗ Error fetching page: {e}{Style.RESET_ALL}")
            return None

    def extract_sections(self, page) -> Dict[str, str]:
        """Extract sections with their text content."""
        sections = {}

        def extract_recursive(section, prefix=""):
            section_title = f"{prefix}{section.title}" if prefix else section.title
            if section.text.strip():
                sections[section_title] = section.text.strip()
            for subsection in section.sections:
                extract_recursive(subsection, f"{prefix}{section.title} / ")

        extract_recursive(page)
        return sections

    def extract_links(self, page) -> Tuple[Dict[str, List[str]], List[str]]:
        """Extract internal and external links from the page."""
        internal_links = {}
        external_links = []

        try:
            resp = requests.get(
                "https://en.wikipedia.org/w/api.php",
                params={"action": "parse", "page": page.title, "format": "json", "prop": "text"},
                headers={"User-Agent": self.user_agent},
                timeout=REQUEST_TIMEOUT,
            )
            data = resp.json()
        except Exception as e:
            print(f"{Fore.YELLOW}⚠ Could not fetch links via API: {e}{Style.RESET_ALL}")
            return internal_links, external_links

        html_text = data.get("parse", {}).get("text", {}).get("*", "")
        if html_text:
            soup = BeautifulSoup(html_text, 'html.parser')
            for a in soup.find_all('a', href=True):
                href = a['href']
                if href.startswith('/wiki/') and ':' not in href:
                    internal_links.setdefault(page.title, []).append(href)
                elif href.startswith('http'):
                    external_links.append(href)

        return internal_links, external_links


# ============================================================================
# Link Checker
# ============================================================================

class LinkChecker:
    """Check internal and external links for validity and health."""

    def __init__(self, timeout: int = REQUEST_TIMEOUT, verify_ssl: bool = True):
        self.timeout = timeout
        self.session = requests.Session()
        self.session.headers.update({
            'User-Agent': USER_AGENT
        })
        self.session.verify = verify_ssl
        self.wiki_internal = wikipediaapi.Wikipedia(language='en', user_agent=USER_AGENT)

    def check_external_link(self, url: str) -> Tuple[int, str]:
        """Check if an external URL is reachable and return status."""
        try:
            # Try HEAD request first for efficiency
            resp = self.session.head(url, timeout=self.timeout, allow_redirects=True)
            # Some servers block HEAD but allow GET
            if resp.status_code in [403, 405]:
                resp = self.session.get(url, timeout=self.timeout, allow_redirects=True, stream=True)
            return resp.status_code, self._get_status_message(resp.status_code)
        except requests.exceptions.Timeout:
            return 408, "Timeout"
        except requests.exceptions.ConnectionError:
            return 0, "Connection Error"
        except Exception:
            return 500, "Unknown Error"

    @staticmethod
    def _get_status_message(code: int) -> str:
        """Return status message for HTTP status code."""
        messages = {
            200: "OK",
            301: "Moved Permanently",
            302: "Found (Redirect)",
            303: "See Other",
            304: "Not Modified",
            400: "Bad Request",
            401: "Unauthorized",
            403: "Forbidden",
            404: "Not Found",
            408: "Timeout",
            410: "Gone",
            429: "Too Many Requests",
            500: "Internal Server Error",
            502: "Bad Gateway",
            503: "Service Unavailable",
            504: "Gateway Timeout"
        }
        return messages.get(code, f"HTTP {code}")

    def check_internal_link(self, title: str) -> bool:
        """Check if an internal Wikipedia page exists."""
        try:
            clean_title = title.replace('/wiki/', '').replace('_', ' ')
            return self.wiki_internal.page(clean_title).exists()
        except Exception:
            return False


# ============================================================================
# AI Verifier
# ============================================================================

class AIVerifier:
    """Use AI to verify Wikipedia content against policies."""

    def __init__(self, api_key: Optional[str] = None, model: str = "gemini-2.0-flash"):
        self.api_key = api_key or os.getenv('GOOGLE_API_KEY')
        if not self.api_key:
            raise ValueError(
                "Google API key not found. Set GOOGLE_API_KEY environment variable or pass api_key parameter."
            )
        self.client = genai.Client(api_key=self.api_key)
        self.model = model

    def verify_policy(self, text: str, policy_key: str, max_text_length: int = 5000) -> Dict[str, Any]:
        """
        Verify Wikipedia text against a specific policy.
        Args:
            text: Article text to verify
            policy_key: Key from WIKIPEDIA_POLICIES dictionary
            max_text_length: Maximum text length to send to AI
        Returns:
            Dictionary with verification results
        """
        policy = WIKIPEDIA_POLICIES.get(policy_key)
        if not policy:
            raise ValueError(f"Unknown policy key: {policy_key}")

        # Truncate text if too long
        if len(text) > max_text_length:
            text = text[:max_text_length] + "\n... (text truncated for length)"

        # Build messages
        messages = [
            {"role": "system", "content": f"""You are a Wikipedia policy expert. You evaluate Wikipedia articles for compliance with the {policy['name']} policy.

{policy['description']}

Respond in the following JSON format exactly:
{{
    "score": integer 1-10,
    "issues": ["issue1", "issue2"],
    "recommendations": "Your recommendations here"
}}

Be concise and specific. Only include issues that you are confident about. Do not include any other text outside the JSON."""},
            {"role": "user", "content": f"{policy['check_prompt']}\n\nArticle text to evaluate:\n\n{text}"}
        ]

        try:
            response = self.client.models.generate_content(
                model=self.model,
                contents=messages[1]["content"],
                config=genai_types.GenerateContentConfig(
                    system_instruction=messages[0]["content"],
                    temperature=0.3,
                    response_mime_type="application/json"
                )
            )
            result_text = response.text
            return self._parse_ai_response(result_text, policy_key)
        except Exception as e:
            print(f"{Fore.RED}✗ AI verification error for {policy_key}: {e}{Style.RESET_ALL}")
            return self._error_response(str(e))

    def _parse_ai_response(self, response_text: str, policy_key: str) -> Dict[str, Any]:
        """Parse and clean AI response."""
        try:
            # Strip potential markdown code blocks
            if "```json" in response_text:
                response_text = response_text.split("```json")[1].split("```")[0].strip()
            data = json.loads(response_text)
            return {
                "policy": policy_key,
                "score": data.get("score", 5),
                "issues": data.get("issues", ["Failed to parse AI response"]),
                "recommendations": data.get("recommendations", "No recommendations from AI"),
                "raw_response": response_text,
                "success": True
            }
        except json.JSONDecodeError:
            return {
                "policy": policy_key,
                "score": 5,
                "issues": ["Failed to parse AI response"],
                "recommendations": "Try again or check API response",
                "raw_response": response_text,
                "success": False
            }

    def _error_response(self, error_message: str) -> Dict[str, Any]:
        """Return error response when AI verification fails."""
        return {
            "policy": "unknown",
            "score": 0,
            "issues": [f"AI verification error: {error_message}"],
            "recommendations": "Check API key and try again",
            "raw_response": error_message,
            "success": False
        }

    def comprehensive_check(self, text: str) -> Dict[str, Any]:
        """Run comprehensive check across all policies."""
        results = {}
        for policy_key in WIKIPEDIA_POLICIES:
            print(f"  → Checking {WIKIPEDIA_POLICIES[policy_key]['name']}...")
            results[policy_key] = self.verify_policy(text, policy_key)
        return results


# ============================================================================
# Report Generator
# ============================================================================

class ReportGenerator:
    """Generate verification reports."""

    @staticmethod
    def generate_report(article_title: str, page, sections: Dict[str, str],
                        internal_links: Dict[str, List[str]], external_links: List[str],
                        ai_results: Dict[str, Any], link_results: Dict[str, Tuple[int, str]],
                        output_format: str = "text") -> str:
        """Generate verification report in specified format."""
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        overall_score = ReportGenerator._calculate_overall_score(ai_results)

        if output_format == "json":
            return ReportGenerator._generate_json_report(article_title, timestamp, overall_score,
                                                         sections, internal_links, external_links,
                                                         ai_results, link_results)
        elif output_format == "html":
            return ReportGenerator._generate_html_report(article_title, timestamp, overall_score,
                                                         sections, internal_links, external_links,
                                                         ai_results, link_results)
        else:
            return ReportGenerator._generate_text_report(article_title, timestamp, overall_score,
                                                        sections, internal_links, external_links,
                                                        ai_results, link_results)

    @staticmethod
    def _calculate_overall_score(ai_results: Dict[str, Any]) -> float:
        """Calculate overall compliance score."""
        total = 0
        count = 0
        for policy_key, result in ai_results.items():
            if result.get("success") and isinstance(result.get("score"), (int, float)):
                total += result["score"]
                count += 1
        return total / count if count > 0 else 0

    @staticmethod
    def _generate_text_report(article_title: str, timestamp: str, overall_score: float,
                              sections: Dict[str, str], internal_links: Dict[str, List[str]],
                              external_links: List[str], ai_results: Dict[str, Any],
                              link_results: Dict[str, Tuple[int, str]]) -> str:
        """Generate text-based report with color coding."""
        report = []
        report.append("\n" + "=" * 80)
        report.append(f"{Fore.CYAN}WIKIPEDIA PAGE VERIFICATION REPORT{Style.RESET_ALL}")
        report.append(f"{Fore.CYAN}Article: {article_title}{Style.RESET_ALL}")
        report.append(f"{Fore.CYAN}Generated: {timestamp}{Style.RESET_ALL}")
        report.append("=" * 80)

        # Compliance Overview
        report.append(f"\n{Fore.YELLOW}📋 COMPLIANCE OVERVIEW{Style.RESET_ALL}")
        report.append("-" * 40)
        grade = ReportGenerator._get_grade(overall_score)
        report.append(f"{Fore.MAGENTA}Overall Score:{Style.RESET_ALL} {overall_score:.1f}/10.0 ({grade})")

        # Policy Breakdown
        report.append(f"\n{Fore.YELLOW}📋 POLICY BREAKDOWN{Style.RESET_ALL}")
        report.append("-" * 40)
        for policy_key, result in ai_results.items():
            policy = WIKIPEDIA_POLICIES.get(policy_key, {"name": policy_key.replace("_", " ").title()})
            score = result.get("score", 0)
            color = Fore.RED if score < 5 else Fore.YELLOW if score < 8 else Fore.GREEN
            report.append(f"{color}{policy['name']}: {score}/10{Style.RESET_ALL}")

        # Issues
        report.append(f"\n{Fore.RED}⚠ ISSUES IDENTIFIED{Style.RESET_ALL}")
        report.append("-" * 40)
        found_issues = False
        for policy_key, result in ai_results.items():
            issues = result.get("issues", [])
            if issues and not isinstance(issues[0], str) and "No issues" in issues[0]:
                continue
            for issue in issues:
                if isinstance(issue, str) and issue.strip():
                    report.append(f"  • [{WIKIPEDIA_POLICIES[policy_key]['name']}] {issue.strip()}")
                    found_issues = True
        if not found_issues:
            report.append("  No significant issues found.")

        # Recommendations
        report.append(f"\n{Fore.BLUE}📝 RECOMMENDATIONS{Style.RESET_ALL}")
        report.append("-" * 40)
        for policy_key, result in ai_results.items():
            recommendations = result.get("recommendations", "")
            if recommendations and recommendations != "No recommendations from AI":
                report.append(f"  • {WIKIPEDIA_POLICIES[policy_key]['name']}: {recommendations}")

        # Content Analysis
        report.append(f"\n{Fore.YELLOW}📄 CONTENT ANALYSIS{Style.RESET_ALL}")
        report.append("-" * 40)
        total_sections = len(sections)
        report.append(f"  • Sections Analyzed: {total_sections}")
        for section in list(sections.keys())[:10]:
            report.append(f"    - {section}")

        # Links Analysis
        report.append(f"\n{Fore.YELLOW}🔗 LINKS ANALYSIS{Style.RESET_ALL}")
        report.append("-" * 40)
        report.append(f"  • Total External Links: {len(external_links)}")
        valid_links = sum(1 for status in link_results.values() if status[0] == 200)
        broken_links = sum(1 for status in link_results.values() if status[0] not in (200, 301, 302))
        report.append(f"  • Valid External Links: {valid_links}")
        report.append(f"  • Broken External Links: {broken_links}")

        if broken_links > 0:
            report.append(f"\n{Fore.YELLOW}🔗 BROKEN LINKS PREVIEW{Style.RESET_ALL}")
            report.append("-" * 40)
            broken_urls = [(url, status) for url, status in link_results.items() if status[0] not in (200, 301, 302)]
            for url, status in broken_urls[:10]:
                report.append(f"  • {url[:70]}... → {status[1]}")

        # Footer
        report.append("\n" + "=" * 80)
        report.append(f"{Fore.CYAN}DISCLAIMER: This is an automated AI-assisted analysis. Always verify{' '} important issues manually.{Style.RESET_ALL}")
        report.append("=" * 80 + "\n")
        return "\n".join(report)

    @staticmethod
    def _generate_json_report(article_title: str, timestamp: str, overall_score: float,
                              sections: Dict[str, str], internal_links: Dict[str, List[str]],
                              external_links: List[str], ai_results: Dict[str, Any],
                              link_results: Dict[str, Tuple[int, str]]) -> str:
        """Generate JSON-based report."""
        report_data = {
            "article_title": article_title,
            "generated": timestamp,
            "overall_score": overall_score,
            "grade": ReportGenerator._get_grade(overall_score),
            "ai_verification": ai_results,
            "content_analysis": {
                "total_sections": len(sections),
                "section_titles": list(sections.keys())
            },
            "links_analysis": {
                "total_external_links": len(external_links),
                "valid_external_links": sum(1 for status in link_results.values() if status[0] == 200),
                "broken_external_links": sum(1 for status in link_results.values() if status[0] not in (200, 301, 302)),
                "link_statuses": {url: {"status_code": status[0], "message": status[1]} for url, status in link_results.items()}
            },
            "internal_links": internal_links
        }
        return json.dumps(report_data, indent=2)

    @staticmethod
    def _generate_html_report(article_title: str, timestamp: str, overall_score: float,
                              sections: Dict[str, str], internal_links: Dict[str, List[str]],
                              external_links: List[str], ai_results: Dict[str, Any],
                              link_results: Dict[str, Tuple[int, str]]) -> str:
        grade = ReportGenerator._get_grade(overall_score)
        score_color = "#e53e3e" if overall_score < 5 else "#d69e2e" if overall_score < 8 else "#38a169"

        policy_rows = ""
        for policy_key, result in ai_results.items():
            policy = WIKIPEDIA_POLICIES.get(policy_key, {"name": policy_key.replace("_", " ").title()})
            score = result.get("score", 0)
            bar_color = "#e53e3e" if score < 5 else "#d69e2e" if score < 8 else "#38a169"
            policy_rows += f"""
            <tr>
              <td>{policy['name']}</td>
              <td>
                <div style="background:#e2e8f0;border-radius:4px;height:16px;width:100%">
                  <div style="background:{bar_color};width:{score * 10}%;height:16px;border-radius:4px"></div>
                </div>
              </td>
              <td style="color:{bar_color};font-weight:bold">{score}/10</td>
            </tr>"""

        issues_html = ""
        for policy_key, result in ai_results.items():
            for issue in result.get("issues", []):
                if isinstance(issue, str) and issue.strip():
                    policy_name = WIKIPEDIA_POLICIES.get(policy_key, {}).get("name", policy_key)
                    issues_html += f'<li><span class="tag">{policy_name}</span> {issue.strip()}</li>'
        if not issues_html:
            issues_html = "<li>No significant issues found.</li>"

        recs_html = ""
        for policy_key, result in ai_results.items():
            rec = result.get("recommendations", "")
            if rec and rec != "No recommendations from AI":
                policy_name = WIKIPEDIA_POLICIES.get(policy_key, {}).get("name", policy_key)
                recs_html += f'<li><strong>{policy_name}:</strong> {rec}</li>'

        valid_links = sum(1 for s in link_results.values() if s[0] == 200)
        broken_links = sum(1 for s in link_results.values() if s[0] not in (200, 301, 302))
        broken_rows = "".join(
            f'<tr><td style="word-break:break-all">{url}</td>'
            f'<td style="color:#e53e3e">{status[0]} {status[1]}</td></tr>'
            for url, status in link_results.items() if status[0] not in (200, 301, 302)
        )

        return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Wiki Verification: {article_title}</title>
  <style>
    *{{box-sizing:border-box;margin:0;padding:0}}
    body{{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f7fafc;color:#2d3748;line-height:1.6}}
    header{{background:#2b6cb0;color:#fff;padding:2rem}}
    header h1{{font-size:1.6rem;margin-bottom:.25rem}}
    header p{{opacity:.8;font-size:.9rem}}
    main{{max-width:960px;margin:2rem auto;padding:0 1rem}}
    .card{{background:#fff;border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,.1);padding:1.5rem;margin-bottom:1.5rem}}
    .card h2{{font-size:1.1rem;margin-bottom:1rem;color:#2b6cb0;border-bottom:2px solid #ebf8ff;padding-bottom:.5rem}}
    .score-banner{{display:flex;align-items:center;gap:1.5rem}}
    .score-circle{{width:90px;height:90px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;background:{score_color};color:#fff;flex-shrink:0}}
    .score-circle .num{{font-size:1.8rem;font-weight:700;line-height:1}}
    .score-circle .denom{{font-size:.75rem;opacity:.85}}
    .grade{{font-size:1.1rem;font-weight:600;color:{score_color}}}
    table{{width:100%;border-collapse:collapse;font-size:.9rem}}
    th{{text-align:left;padding:.5rem;background:#ebf8ff;color:#2b6cb0}}
    td{{padding:.5rem;border-bottom:1px solid #e2e8f0;vertical-align:middle}}
    ul{{list-style:none;padding:0}}
    ul li{{padding:.4rem 0;border-bottom:1px solid #f0f4f8;font-size:.9rem}}
    ul li:last-child{{border:none}}
    .tag{{display:inline-block;background:#ebf8ff;color:#2b6cb0;border-radius:3px;padding:1px 6px;font-size:.75rem;margin-right:.4rem}}
    .stat{{display:inline-block;margin-right:2rem;font-size:.95rem}}
    .stat strong{{font-size:1.3rem;display:block}}
    footer{{text-align:center;padding:2rem;color:#718096;font-size:.8rem}}
  </style>
</head>
<body>
<header>
  <h1>Wikipedia Verification Report</h1>
  <p>Article: <strong>{article_title}</strong> &nbsp;|&nbsp; Generated: {timestamp}</p>
  <p style="margin-top:.5rem;font-size:.85rem;opacity:.85">
    <a href="https://en.wikipedia.org/wiki/{article_title.replace(' ', '_')}" style="color:#bee3f8" target="_blank">Wikipedia Article</a>
    &nbsp;&nbsp;&middot;&nbsp;&nbsp;
    <a href="https://en.wikipedia.org/w/api.php?action=parse&amp;page={article_title.replace(' ', '_')}&amp;format=json&amp;prop=text" style="color:#bee3f8" target="_blank">Wikipedia API Source</a>
  </p>
</header>
<main>

  <div class="card">
    <h2>Overall Compliance</h2>
    <div class="score-banner">
      <div class="score-circle">
        <span class="num">{overall_score:.1f}</span>
        <span class="denom">/ 10</span>
      </div>
      <div>
        <div class="grade">{grade}</div>
        <p style="color:#718096;font-size:.9rem;margin-top:.25rem">Averaged across {len(ai_results)} policy checks</p>
      </div>
    </div>
  </div>

  <div class="card">
    <h2>Policy Breakdown</h2>
    <table>
      <thead><tr><th>Policy</th><th>Score Bar</th><th>Score</th></tr></thead>
      <tbody>{policy_rows}</tbody>
    </table>
  </div>

  <div class="card">
    <h2>Issues Identified</h2>
    <ul>{issues_html}</ul>
  </div>

  <div class="card">
    <h2>Recommendations</h2>
    <ul>{recs_html if recs_html else '<li>No recommendations.</li>'}</ul>
  </div>

  <div class="card">
    <h2>Content Analysis</h2>
    <span class="stat"><strong>{len(sections)}</strong> Sections</span>
    <span class="stat"><strong>{len(external_links)}</strong> External Links</span>
    <ul style="margin-top:1rem">
      {''.join(f'<li>{s}</li>' for s in list(sections.keys())[:10])}
    </ul>
  </div>

  <div class="card">
    <h2>Links Analysis</h2>
    <span class="stat"><strong style="color:#38a169">{valid_links}</strong> Valid</span>
    <span class="stat"><strong style="color:#e53e3e">{broken_links}</strong> Broken</span>
    {'<table style="margin-top:1rem"><thead><tr><th>URL</th><th>Status</th></tr></thead><tbody>' + broken_rows + '</tbody></table>' if broken_rows else ''}
  </div>

</main>
<footer>Automated AI-assisted analysis &mdash; always verify important issues manually.</footer>
</body>
</html>"""

    @staticmethod
    def _get_grade(score: float) -> str:
        """Convert numerical score to letter grade."""
        if score >= 9:
            return "A+ (Excellent)"
        elif score >= 8:
            return "A (Very Good)"
        elif score >= 7:
            return "B (Good)"
        elif score >= 6:
            return "C (Satisfactory)"
        elif score >= 5:
            return "D (Poor)"
        else:
            return "F (Failing)"


# ============================================================================
# Main Verification Function
# ============================================================================

def verify_wikipedia_page(article_title: str, output_format: str = "text",
                          check_all_links: bool = True, use_ai: bool = True,
                          ai_model: str = "gemini-2.0-flash") -> int:
    """
    Verify a Wikipedia page for compliance, links, and content.

    Args:
        article_title: Title of the Wikipedia article
        output_format: "text" or "json"
        check_all_links: Whether to check all external links
        use_ai: Whether to use AI for verification
        ai_model: OpenAI model to use

    Returns:
        0 on success, 1 on failure
    """
    print(f"{Fore.CYAN}🔍 Starting verification for '{article_title}'...{Style.RESET_ALL}\n")

    # Step 1: Fetch Wikipedia page
    print(f"{Fore.YELLOW}📥 Fetching Wikipedia page...{Style.RESET_ALL}")
    fetcher = WikipediaFetcher()
    page = fetcher.get_page(article_title)
    if not page:
        return 1
    print(f"{Fore.GREEN}✓ Page fetched successfully!{Style.RESET_ALL}")

    # Step 2: Extract content
    print(f"{Fore.YELLOW}📝 Extracting page content...{Style.RESET_ALL}")
    sections = fetcher.extract_sections(page)
    full_text = page.text
    print(f"{Fore.GREEN}✓ Extracted {len(sections)} sections!{Style.RESET_ALL}")

    # Step 3: Extract links
    print(f"{Fore.YELLOW}🔗 Extracting links...{Style.RESET_ALL}")
    internal_links, external_links = fetcher.extract_links(page)
    external_links = external_links[:MAX_EXTERNAL_LINKS]
    print(f"{Fore.GREEN}✓ Found {len(external_links)} external links and {len(internal_links)} internal link sections!{Style.RESET_ALL}")

    # Step 4: Check external links
    link_results = {}
    if check_all_links and external_links:
        print(f"{Fore.YELLOW}🔗 Checking external links...{Style.RESET_ALL}")
        checker = LinkChecker(verify_ssl=True)
        
        with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
            future_to_url = {executor.submit(checker.check_external_link, url): url for url in external_links}
            for i, future in enumerate(concurrent.futures.as_completed(future_to_url), 1):
                url = future_to_url[future]
                status_code, message = future.result()
                link_results[url] = (status_code, message)
                status_color = Fore.GREEN if status_code == 200 else Fore.RED
                print(f"  {status_color}[{i}/{len(external_links)}] {url[:60]}... → {message}{Style.RESET_ALL}")

        print(f"{Fore.GREEN}✓ Link checking complete!{Style.RESET_ALL}")

    # Step 5: AI verification
    ai_results = {}
    if use_ai:
        print(f"{Fore.YELLOW}🤖 Running AI policy verification...{Style.RESET_ALL}")
        try:
            verifier = AIVerifier(model=ai_model)
            ai_results = verifier.comprehensive_check(full_text)
            print(f"{Fore.GREEN}✓ AI verification complete!{Style.RESET_ALL}")
        except Exception as e:
            print(f"{Fore.RED}✗ AI verification failed: {e}{Style.RESET_ALL}")

    # Step 6: Generate report
    print(f"{Fore.YELLOW}📊 Generating report...{Style.RESET_ALL}")
    report = ReportGenerator.generate_report(
        article_title, page, sections, internal_links, external_links,
        ai_results, link_results, output_format
    )

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    ext = "html" if output_format == "html" else output_format
    os.makedirs("reports", exist_ok=True)
    filename = f"reports/wiki_verify_{article_title.replace(' ', '_')}_{timestamp}.{ext}"

    with open(filename, 'w', encoding='utf-8') as f:
        f.write(report)
    print(f"{Fore.GREEN}📁 Report saved to: {filename}{Style.RESET_ALL}")

    if output_format == "html":
        abs_path = os.path.abspath(filename)
        print(f"{Fore.CYAN}🌐 Opening report in browser...{Style.RESET_ALL}")
        webbrowser.open(f"file:///{abs_path.replace(os.sep, '/')}")
    else:
        print(report)

    return 0


# ============================================================================
# Main Entry Point
# ============================================================================

def main():
    parser = argparse.ArgumentParser(
        description="Verify Wikipedia pages for policy compliance, links, and content quality using AI.",
        epilog="Examples:\n"
               "  %(prog)s 'Artificial intelligence'\n"
               "  %(prog)s 'Python (programming language)' --format json\n"
               "  %(prog)s 'Climate change' --format text --no-ai\n"
               "  %(prog)s 'Earth' --no-links"
    )
    parser.add_argument("title", help="Wikipedia article title")
    parser.add_argument("--format", choices=["text", "json", "html"], default="html",
                        help="Output format (default: html)")
    parser.add_argument("--no-ai", action="store_true",
                        help="Disable AI verification")
    parser.add_argument("--no-links", action="store_true",
                        help="Disable external link checking")
    parser.add_argument("--model", default="gemini-2.0-flash",
                        help="Gemini model to use (default: gemini-2.0-flash)")

    args = parser.parse_args()

    # Validate Google API key if AI is enabled
    if not args.no_ai and not GOOGLE_API_KEY:
        print(f"{Fore.RED}✗ Error: GOOGLE_API_KEY environment variable not set.{Style.RESET_ALL}")
        print(f"{Fore.YELLOW}Tip: Set GOOGLE_API_KEY in your .env file (get a free key at https://aistudio.google.com){Style.RESET_ALL}")
        return 1

    return verify_wikipedia_page(
        article_title=args.title,
        output_format=args.format,
        check_all_links=not args.no_links,
        use_ai=not args.no_ai,
        ai_model=args.model
    )


if __name__ == "__main__":
    sys.exit(main())

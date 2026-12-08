# Smart Shop Filter

A standalone-capable **Manifest V3 Chrome Extension** and optional **FastAPI** ranking engine for **Amazon** (`amazon.in` / `amazon.com`) and **Flipkart** (`flipkart.com`). It removes sponsored ad clutter, filters by budget or delivery/discount criteria, deduplicates color/pack variants, and highlights the top organic picks with one-click quick-jump navigation.

## Key Features

* **Zero-Setup Standalone Architecture:** Automatically falls back to a native JavaScript Bayesian ranking engine inside `background.js` when the local FastAPI server is offline—no terminal setup required for everyday use.
* **Four Quality-Gated Filtering Modes:**
  * **Cheap & Best:** Balances Bayesian rating confidence against price for high-value picks.
  * **Highly Reviewed:** Prioritizes high rating reliability and review volume.
  * **Fast Delivery:** Spotlights quality items arriving Today, Tomorrow, or within 2 days.
  * **Best Discounts:** Filters for `40%+` discounts while enforcing rating thresholds to avoid low-rated clearance items.
* **Budget Presets & Custom Min–Max Range:** Includes one-click presets (`≤ 500`, `500–1k`, `1k–2k`) and custom `Min` / `Max` inputs with automatic currency detection (`₹` / `$`).
* **Bayesian Quality Tiering & Variant Deduplication:** Uses weighted ratings ($m = 100, C = 3.85$), stepped quality floors (`4.2★+` with `50+` reviews → `4.0★+`), and normalized title deduplication to block low-sample `5.0★` outliers and duplicate color listings.
* **Multi-Page Persistence & Quick-Jump Pills:** Retains active filters across paginated search results (`Page 1 → 2 → 3`) via `sessionStorage` and provides `#1–#5` quick-jump buttons to scroll directly to top picks.

---

## Architecture

```text
Amazon / Flipkart Search DOM (content.js)
        │  Extracts organic cards, ratings, reviews, currency, delivery & discounts
        ▼
Manifest V3 Service Worker (background.js)
        ├──► [Primary] FastAPI Ranking Service ([http://127.0.0.1:8000/rank](http://127.0.0.1:8000/rank))
        └──► [Fallback] Built-in Native JS Bayesian Ranking Engine (800ms timeout)
        │
        ▼
In-Page Spotlight & Navigation (content.js + styles.css)
        └──► Dims non-winners, badges Top K picks, persists state in sessionStorage
```

---

## Repository Structure

```text
smart-shop-filter/
├── extension/
│   ├── manifest.json       # Manifest V3 configuration & host permissions
│   ├── background.js       # Service worker with FastAPI bridge + standalone JS engine
│   ├── content.js          # DOM extraction, floating bar UI, and sessionStorage state
│   └── styles.css          # Floating pill bar, winner highlight, and badge styles
├── backend/
│   ├── main.py             # FastAPI ranking API with Pydantic validation
│   ├── requirements.txt    # Python dependencies
│   └── test_ranking.py     # Pytest unit tests for Bayesian scoring & filters
├── .gitignore
└── README.md
```

---

## Quick Start (Chrome Extension)

1. Clone this repository:
   ```bash
   git clone [https://github.com/Gowri213/smart-shop-filter.git](https://github.com/Gowri213/smart-shop-filter.git)
   ```
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `extension/` folder.
5. Search for any product on **Amazon** or **Flipkart** and use the floating filter bar at the bottom of the screen.

---

## Optional Backend & Unit Tests

If you want to run the Python FastAPI ranking backend locally or run the test suite:

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload
```

Run automated tests:

```bash
pytest
```

---

## Tech Stack

* **Extension:** JavaScript (ES6+), HTML5, CSS3, Chrome Extensions Manifest V3
* **Backend & Testing:** Python, FastAPI, Pydantic, Uvicorn, Pytest

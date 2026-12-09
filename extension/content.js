(() => {
  if (document.getElementById("cb-filter-bar")) return;

  const host = window.location.hostname;
  const isAmazon = host.includes("amazon.");
  const isFlipkart = host.includes("flipkart.");
  if (!isAmazon && !isFlipkart) return;

  const STORAGE_KEY = "cb_smart_filter_state";

  function detectCurrency() {
    if (isFlipkart) return "₹";
    const sampleText = document.body ? document.body.innerText.slice(0, 15000) : "";
    const inrCount = (sampleText.match(/₹\s?[\d,]+/g) || []).length;
    const usdCount = (sampleText.match(/\$\s?[\d,]+/g) || []).length;
    if (inrCount > 0 && inrCount >= usdCount) return "₹";
    if (usdCount > 0) return "$";
    return "₹";
  }

  let currencySymbol = detectCurrency();

  const bar = document.createElement("div");
  bar.id = "cb-filter-bar";
  bar.style.zIndex = "2147483647";
  bar.innerHTML = `
    <span class="cb-brand">⚡ Filter</span>
    <button type="button" class="cb-pill" data-mode="cheap_and_best">Cheap & Best</button>
    <button type="button" class="cb-pill" data-mode="highly_reviewed">Highly Reviewed</button>
    <button type="button" class="cb-pill" data-mode="fast_delivery">Fast Delivery</button>
    <button type="button" class="cb-pill" data-mode="best_discounts">Best Discounts</button>
    <button type="button" class="cb-preset" data-min="0" data-max="500">≤ ${currencySymbol}500</button>
    <button type="button" class="cb-preset" data-min="500" data-max="1000">${currencySymbol}500–1k</button>
    <button type="button" class="cb-preset" data-min="1000" data-max="2000">${currencySymbol}1k–2k</button>
    <input type="number" id="cb-min-budget" placeholder="Min ${currencySymbol}" min="0" />
    <input type="number" id="cb-max-budget" placeholder="Max ${currencySymbol}" min="1" />
    <button type="button" class="cb-pill" id="cb-range-btn">Go</button>
    <select id="cb-top-k" title="Number of top picks">
      <option value="3">Top 3</option>
      <option value="5" selected>Top 5</option>
      <option value="8">Top 8</option>
    </select>
    <button type="button" class="cb-reset" id="cb-reset-btn">Reset</button>
    <span id="cb-jumps"></span>
    <span id="cb-status"></span>
  `;
  document.body.appendChild(bar);

  function updateCurrencyLabels() {
    currencySymbol = detectCurrency();
    const presets = bar.querySelectorAll(".cb-preset");
    if (presets[0]) presets[0].textContent = `≤ ${currencySymbol}500`;
    if (presets[1]) presets[1].textContent = `${currencySymbol}500–1k`;
    if (presets[2]) presets[2].textContent = `${currencySymbol}1k–2k`;
    const minInp = document.getElementById("cb-min-budget");
    const maxInp = document.getElementById("cb-max-budget");
    if (minInp) minInp.placeholder = `Min ${currencySymbol}`;
    if (maxInp) maxInp.placeholder = `Max ${currencySymbol}`;
  }

  function parseDeliveryInfo(text) {
    if (/\b(today|same[- ]day)\b/i.test(text)) {
      return { delivery_days: 0, delivery_label: "Arrives Today" };
    }
    if (/\btomorrow\b/i.test(text)) {
      return { delivery_days: 1, delivery_label: "Arrives Tomorrow" };
    }
    const dateMatch = text.match(
      /(?:delivery|get it by)\s+(?:by\s+)?([A-Za-z]{3,9},?\s+\d{1,2}|\d{1,2}\s+[A-Za-z]{3,9})/i
    );
    if (dateMatch) {
      return { delivery_days: 2, delivery_label: `By ${dateMatch[1]}` };
    }
    return { delivery_days: null, delivery_label: null };
  }

  function parseDiscountPercent(text) {
    const m = text.match(/(\d{1,2})\s*%\s*off/i) || text.match(/-(\d{1,2})%/);
    return m ? parseInt(m[1], 10) : 0;
  }

  function extractFlipkartPopularReviews() {
    const map = [];
    const bodyText = document.body ? document.body.innerText : "";
    const sectionIdx = bodyText.indexOf("Reviews for Popular");
    if (sectionIdx === -1) return map;

    const section = bodyText.slice(sectionIdx, sectionIdx + 6000);
    const entryRegex =
      /\d+\.\s+([^\n]+?)\.\.\.\s*([1-4]\.\d|5\.0)([\d,]+)\s*Ratings&([\d,]+)\s*Reviews\s*₹([\d,]+)/g;
    let m;
    while ((m = entryRegex.exec(section)) !== null) {
      map.push({
        prefix: m[1].trim().toLowerCase().slice(0, 22),
        rating: parseFloat(m[2]),
        review_count: parseInt(m[3].replace(/,/g, ""), 10),
        price: parseFloat(m[5].replace(/,/g, "")),
      });
    }
    return map;
  }

  function extractAmazonTitle(card, text) {
    const titleEl = card.querySelector(
      "h2 span, h2 a span, h2, .p13n-sc-truncate, .octopus-pc-asin-title"
    );
    if (titleEl && titleEl.textContent.trim().length > 2) {
      return titleEl.textContent.trim();
    }
    const linkEl = card.querySelector('a[title], a[href*="/dp/"]');
    if (linkEl) {
      const attrTitle = linkEl.getAttribute("title");
      if (attrTitle && attrTitle.trim().length > 3) return attrTitle.trim();
      const linkText = linkEl.textContent.trim();
      if (linkText.length > 5 && !/^(₹|\$|see options)/i.test(linkText)) return linkText;
    }
    const img = card.querySelector("img[alt]");
    if (img && img.alt && img.alt.trim().length > 5) return img.alt.trim();
    return "";
  }

  function extractProducts(includeUnpriced = false) {
    updateCurrencyLabels();
    const items = [];

    if (isAmazon) {
      let cards = Array.from(
        document.querySelectorAll(
          'div[data-component-type="s-search-result"], div.s-result-item[data-asin]'
        )
      );
      if (cards.length < 3) {
        cards = Array.from(
          document.querySelectorAll(
            'div[data-asin]:not([data-asin=""]), div.zg-grid-general-faceout, div.octopus-pc-item'
          )
        );
      }

      cards.forEach((card, idx) => {
        if (card.closest("[data-cb-id]")) return;
        const asin = card.getAttribute("data-asin");
        const isBrowseCard =
          card.classList.contains("zg-grid-general-faceout") ||
          card.classList.contains("octopus-pc-item");
        if (!asin && !isBrowseCard) return;

        const text = card.innerText || "";
        const titleText = extractAmazonTitle(card, text);
        const priceOffscreen = card.querySelector(".a-price .a-offscreen");
        const priceWhole = card.querySelector(".a-price-whole");
        const sponsored =
          !!card.querySelector(".puis-sponsored-label-text") || /\bSponsored\b/i.test(text);

        let price = priceOffscreen
          ? parseFloat(priceOffscreen.textContent.replace(/[^0-9.]/g, ""))
          : 0;
        if (!price && priceWhole) {
          price = parseFloat(priceWhole.textContent.replace(/[^0-9]/g, "")) || 0;
        }
        if (!price) {
          const priceFallback = text.match(/(?:₹|\$)\s?([\d,]+(?:\.\d{1,2})?)/);
          price = priceFallback ? parseFloat(priceFallback[1].replace(/,/g, "")) : 0;
        }

        const ratingMatch = text.match(/([1-4]\.\d|5\.0)\s*out of 5 stars/i);
        const rating = ratingMatch ? parseFloat(ratingMatch[1]) : 0;

        let review_count = 0;
        const countMatch = text.match(/\(([\d,.]+)\s*([KkMm])?\)/);
        if (countMatch) {
          let num = parseFloat(countMatch[1].replace(/,/g, ""));
          const suffix = countMatch[2] ? countMatch[2].toLowerCase() : "";
          if (suffix === "k") num *= 1000;
          if (suffix === "m") num *= 1000000;
          review_count = Math.round(num);
        }

        const { delivery_days, delivery_label } = parseDeliveryInfo(text);
        const discount_percent = parseDiscountPercent(text);

        if (titleText && (price > 0 || (includeUnpriced && rating > 0))) {
          const uid = `cb-item-${idx}`;
          card.dataset.cbId = uid;
          items.push({
            id: uid,
            title: titleText.slice(0, 80),
            price: price > 0 ? price : 1,
            rating,
            review_count,
            is_sponsored: sponsored,
            currency: price > 0 ? currencySymbol : "See options • ",
            delivery_days,
            delivery_label,
            discount_percent,
          });
        }
      });
    } else if (isFlipkart) {
      let cards = Array.from(document.querySelectorAll("div[data-id]"));
      if (cards.length > 0 && cards.length < 10) {
        const innerCards = [];
        cards.forEach((row) => {
          const children = Array.from(row.querySelectorAll(":scope > div"));
          if (children.length >= 2) innerCards.push(...children);
          else innerCards.push(row);
        });
        if (innerCards.length > cards.length) cards = innerCards;
      }

      if (cards.length < 3) {
        const productLinks = Array.from(document.querySelectorAll('a[href*="/p/"]'));
        const browseCards = [];
        productLinks.forEach((link) => {
          let container = link.parentElement;
          for (let d = 0; d < 4 && container; d++) {
            const cText = container.innerText || "";
            const prices = cText.match(/₹\s?[\d,]+/g) || [];
            if (prices.length >= 1 && prices.length <= 4 && cText.length < 700) {
              browseCards.push(container);
              break;
            }
            container = container.parentElement;
          }
        });
        if (browseCards.length > cards.length) cards = browseCards;
      }

      const popularReviews = extractFlipkartPopularReviews();

      cards.forEach((card, idx) => {
        if (card.closest("[data-cb-id]")) return;
        const text = card.innerText || "";
        const allPrices = text.match(/₹\s?[\d,]+/g) || [];
        if (allPrices.length > 4) return;

        const priceMatch = text.match(/₹\s?([\d,]+)/);
        const ratingMatch = text.match(/\b([1-4]\.\d|5\.0)\b/);
        const countMatch = text.match(/\(([\d,]+)\)/);
        const sponsored = /Sponsored/i.test(text);

        const price = priceMatch ? parseFloat(priceMatch[1].replace(/,/g, "")) : 0;
        let rating = ratingMatch ? parseFloat(ratingMatch[1]) : 0;
        let review_count = countMatch ? parseInt(countMatch[1].replace(/,/g, ""), 10) : 0;
        const { delivery_days, delivery_label } = parseDeliveryInfo(text);
        const discount_percent = parseDiscountPercent(text);

        if (price > 0) {
          const lines = text
            .split("\n")
            .map((l) => l.trim())
            .filter((l) => l.length > 2 && !/^Sponsored$/i.test(l));
          const title = (lines.slice(0, 2).join(" ") || "Product").slice(0, 80);

          if (rating === 0 && popularReviews.length > 0) {
            const lowerTitle = title.toLowerCase();
            const matched = popularReviews.find(
              (pr) =>
                lowerTitle.includes(pr.prefix.slice(0, 14)) && Math.abs(pr.price - price) <= 5
            );
            if (matched) {
              rating = matched.rating;
              review_count = matched.review_count;
            }
          }

          const uid = `cb-item-${idx}`;
          card.dataset.cbId = uid;
          items.push({
            id: uid,
            title,
            price,
            rating,
            review_count,
            is_sponsored: sponsored,
            currency: "₹",
            delivery_days,
            delivery_label,
            discount_percent,
          });
        }
      });
    }
    return items;
  }

  function resetHighlights() {
    document.querySelectorAll("[data-cb-id]").forEach((el) => {
      el.classList.remove("cb-dimmed", "cb-winner");
      const oldBadge = el.querySelector(".cb-badge");
      if (oldBadge) oldBadge.remove();
    });
    document.getElementById("cb-status").textContent = "";
    document.getElementById("cb-jumps").innerHTML = "";
  }

  let activeMode = "cheap_and_best";
  let activeMin = null;
  let activeMax = null;

  function saveState(isActive) {
    try {
      if (!isActive) {
        sessionStorage.removeItem(STORAGE_KEY);
        return;
      }
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          mode: activeMode,
          min: activeMin,
          max: activeMax,
          minInput: document.getElementById("cb-min-budget").value,
          maxInput: document.getElementById("cb-max-budget").value,
          topK: document.getElementById("cb-top-k").value,
        })
      );
    } catch {}
  }

  function applyCustomRange() {
    const rawMin = parseFloat(document.getElementById("cb-min-budget").value);
    const rawMax = parseFloat(document.getElementById("cb-max-budget").value);
    let lo = !isNaN(rawMin) ? rawMin : null;
    let hi = !isNaN(rawMax) ? rawMax : null;
    if (lo !== null && hi !== null && lo > hi) [lo, hi] = [hi, lo];
    activeMin = lo;
    activeMax = hi;
    runFilter(activeMode, true);
  }

  function runFilter(mode = activeMode, autoScroll = true) {
    activeMode = mode;
    const statusEl = document.getElementById("cb-status");
    const jumpsEl = document.getElementById("cb-jumps");
    const hasBudget = activeMin !== null || activeMax !== null;
    const topK = parseInt(document.getElementById("cb-top-k")?.value || "5", 10);

    saveState(true);

    const products = extractProducts(!hasBudget);
    if (!products.length) {
      statusEl.textContent = "Search a product first.";
      return;
    }

    if (!chrome.runtime || !chrome.runtime.id) {
      statusEl.textContent = "Refresh page (F5).";
      return;
    }

    statusEl.textContent = "Filtering...";

    try {
      chrome.runtime.sendMessage(
        {
          type: "RANK_PRODUCTS",
          payload: {
            mode,
            min_budget: activeMin,
            max_budget: activeMax,
            top_k: topK,
            products,
          },
        },
        (response) => {
          if (chrome.runtime.lastError || !response || !response.ok) {
            statusEl.textContent = "Refresh page (F5).";
            return;
          }

          const data = response.data;
          resetHighlights();

          if (!data.top_picks || !data.top_picks.length) {
            statusEl.textContent = "No matches in range.";
            return;
          }

          const winnerIds = new Set(data.top_picks.map((p) => p.id));
          document.querySelectorAll("[data-cb-id]").forEach((el) => {
            if (!winnerIds.has(el.dataset.cbId)) el.classList.add("cb-dimmed");
          });

          data.top_picks.forEach((pick, index) => {
            const card = document.querySelector(`[data-cb-id="${pick.id}"]`);
            if (!card) return;
            card.classList.add("cb-winner");
            const badge = document.createElement("div");
            badge.className = "cb-badge";
            const cleanReason = pick.reason
              .replace("See options • ₹1", "See options")
              .replace("0.0★ (0) at ", "Popular pick at ");
            badge.textContent = `#${index + 1} • ${cleanReason}`;
            card.prepend(badge);

            const jumpBtn = document.createElement("button");
            jumpBtn.type = "button";
            jumpBtn.className = "cb-jump-btn";
            jumpBtn.textContent = `#${index + 1}`;
            jumpBtn.title = cleanReason;
            jumpBtn.addEventListener("click", () => {
              card.scrollIntoView({ behavior: "smooth", block: "center" });
            });
            jumpsEl.appendChild(jumpBtn);
          });

          if (autoScroll) {
            const firstWinner = document.querySelector(
              `[data-cb-id="${data.top_picks[0].id}"]`
            );
            if (firstWinner) {
              firstWinner.scrollIntoView({ behavior: "smooth", block: "center" });
            }
          }
          statusEl.textContent = `${data.top_picks.length}/${data.total_filtered}`;
        }
      );
    } catch {
      statusEl.textContent = "Refresh page (F5).";
    }
  }

  bar.querySelectorAll(".cb-pill[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.mode === "highly_reviewed") {
        activeMin = null;
        activeMax = null;
        document.getElementById("cb-min-budget").value = "";
        document.getElementById("cb-max-budget").value = "";
      }
      runFilter(btn.dataset.mode, true);
    });
  });

  bar.querySelectorAll(".cb-preset").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("cb-min-budget").value = "";
      document.getElementById("cb-max-budget").value = "";
      activeMin = parseFloat(btn.dataset.min);
      activeMax = parseFloat(btn.dataset.max);
      runFilter(activeMode, true);
    });
  });

  document.getElementById("cb-range-btn").addEventListener("click", applyCustomRange);
  ["cb-min-budget", "cb-max-budget"].forEach((id) => {
    document.getElementById(id).addEventListener("keydown", (e) => {
      if (e.key === "Enter") applyCustomRange();
    });
  });

  document.getElementById("cb-top-k").addEventListener("change", () => {
    runFilter(activeMode, false);
  });

  document.getElementById("cb-reset-btn").addEventListener("click", () => {
    document.getElementById("cb-min-budget").value = "";
    document.getElementById("cb-max-budget").value = "";
    activeMin = null;
    activeMax = null;
    saveState(false);
    resetHighlights();
  });

  function restoreSavedFilter() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
      if (saved) {
        activeMode = saved.mode || "cheap_and_best";
        activeMin = saved.min ?? null;
        activeMax = saved.max ?? null;
        if (saved.minInput) document.getElementById("cb-min-budget").value = saved.minInput;
        if (saved.maxInput) document.getElementById("cb-max-budget").value = saved.maxInput;
        if (saved.topK) document.getElementById("cb-top-k").value = saved.topK;
        runFilter(activeMode, false);
      }
    } catch {}
  }

  setTimeout(() => {
    updateCurrencyLabels();
    restoreSavedFilter();
  }, 1200);

  let lastUrl = window.location.href;
  setInterval(() => {
    if (window.location.href !== lastUrl) {
      lastUrl = window.location.href;
      setTimeout(restoreSavedFilter, 1200);
    }
  }, 800);
})();
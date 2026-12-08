function normalizeTitle(title) {
  let base = title.toLowerCase().replace(/\([^)]*\)/g, " ");
  base = base.replace(
    /\b(black|white|blue|red|green|grey|gray|pink|silver|gold|ivory|neon|purple|orange|maroon|beige|yellow|multicolor|pack of \d+)\b/g,
    " "
  );
  return base.replace(/[^a-z0-9]+/g, " ").trim().slice(0, 65);
}

function rankProductsLocal(req) {
  const targetPicks = Math.max(3, Math.min(15, req.top_k || 5));
  const organic = (req.products || []).filter((p) => !p.is_sponsored && p.price > 0);

  const hasTier = req.min_budget !== null || req.max_budget !== null;
  let filtered = organic;

  if (hasTier) {
    const lo = req.min_budget !== null ? req.min_budget : 0;
    const hi = req.max_budget !== null ? req.max_budget : Infinity;
    const priced = organic.filter((p) => p.price > 1);
    let matches = priced.filter((p) => p.price >= lo && p.price <= hi);
    if (matches.length < targetPicks && lo > 0) {
      matches = priced.filter((p) => p.price >= lo * 0.75 && p.price <= hi);
    }
    filtered = matches;
  }

  if (req.mode === "fast_delivery") {
    const fast = filtered.filter((p) => p.delivery_days !== null && p.delivery_days <= 2);
    if (fast.length >= Math.min(targetPicks, 3)) {
      filtered = fast;
    }
  } else if (req.mode === "best_discounts") {
    const discounted = filtered.filter((p) => (p.discount_percent || 0) >= 40);
    if (discounted.length >= Math.min(targetPicks, 3)) {
      filtered = discounted;
    }
  }

  if (!filtered.length) return { top_picks: [], total_filtered: 0, engine: "local-js" };

  const tier1 = filtered.filter((p) => p.rating >= 4.2 && p.review_count >= 50);
  const tier2 = filtered.filter((p) => p.rating >= 4.0 && p.review_count >= 20);
  const tier3 = filtered.filter((p) => p.rating >= 4.0);

  const pool =
    tier1.length >= targetPicks
      ? tier1
      : tier2.length >= targetPicks
      ? tier2
      : tier3.length >= targetPicks
      ? tier3
      : filtered;

  const m = 100.0;
  const C = 3.85;

  const scored = pool.map((p) => {
    let bayesian = 3.1;
    let confidence = 0.5;
    if (p.rating > 0) {
      bayesian = (p.review_count * p.rating + m * C) / (p.review_count + m);
      confidence = Math.log10(p.review_count + 10);
    }

    let score = 0;
    if (req.mode === "highly_reviewed") {
      score = Math.pow(bayesian, 3.5) * Math.pow(confidence, 1.8);
    } else if (req.mode === "fast_delivery") {
      const speedBoost =
        p.delivery_days === 0 ? 1.5 : p.delivery_days === 1 ? 1.3 : p.delivery_days === 2 ? 1.15 : 0.85;
      score = Math.pow(bayesian, 3.8) * Math.pow(confidence, 1.3) * speedBoost;
    } else if (req.mode === "best_discounts") {
      const dealBoost = 1.0 + Math.min(p.discount_percent || 0, 85) / 100.0;
      score = Math.pow(bayesian, 3.8) * Math.pow(confidence, 1.2) * dealBoost;
    } else if (hasTier || p.price <= 1) {
      score = Math.pow(bayesian, 4.0) * Math.pow(confidence, 1.4);
    } else {
      score = (Math.pow(bayesian, 4.0) * Math.pow(confidence, 1.2)) / Math.pow(Math.log10(p.price + 50), 0.6);
    }
    return { score, product: p };
  });

  scored.sort((a, b) => b.score - a.score);

  const seen = new Set();
  const chosen = [];
  const skipped = [];

  for (const { product } of scored) {
    const key = normalizeTitle(product.title);
    if (seen.has(key)) {
      skipped.push(product);
      continue;
    }
    seen.add(key);
    chosen.push(product);
    if (chosen.length === targetPicks) break;
  }

  if (chosen.length < Math.min(targetPicks, 3) && skipped.length) {
    for (const product of skipped) {
      chosen.push(product);
      if (chosen.length === Math.min(targetPicks, 3)) break;
    }
  }

  const top_picks = chosen.map((item) => {
    const priceStr = Number.isInteger(item.price)
      ? `${item.currency}${item.price.toLocaleString()}`
      : `${item.currency}${item.price.toFixed(2)}`;
    const extras = [];
    if (item.delivery_label) extras.push(item.delivery_label);
    if (item.discount_percent > 0) extras.push(`${item.discount_percent}% off`);
    const extraStr = extras.length ? ` • ${extras.join(" • ")}` : "";
    return {
      id: item.id,
      reason: `${item.rating.toFixed(1)}★ (${item.review_count.toLocaleString()}) at ${priceStr}${extraStr}`,
    };
  });

  return { top_picks, total_filtered: filtered.length, engine: "local-js" };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "RANK_PRODUCTS") {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);

    fetch("http://127.0.0.1:8000/rank", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(message.payload),
      signal: controller.signal,
    })
      .then((res) => {
        clearTimeout(timer);
        if (!res.ok) throw new Error("API error");
        return res.json();
      })
      .then((data) => sendResponse({ ok: true, data: { ...data, engine: "fastapi" } }))
      .catch(() => {
        clearTimeout(timer);
        const fallbackData = rankProductsLocal(message.payload);
        sendResponse({ ok: true, data: fallbackData });
      });

    return true;
  }
});
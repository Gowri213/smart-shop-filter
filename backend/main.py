import math
import re
from typing import List, Optional
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="Smart Shop Filter API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class Product(BaseModel):
    id: str
    title: str
    price: float
    rating: float
    review_count: int
    is_sponsored: bool = False
    currency: str = "₹"
    delivery_days: Optional[int] = None
    delivery_label: Optional[str] = None
    discount_percent: int = 0


class RankRequest(BaseModel):
    mode: str = "cheap_and_best"
    min_budget: Optional[float] = None
    max_budget: Optional[float] = None
    top_k: int = 5
    products: List[Product]


def normalize_title(title: str) -> str:
    base = title.lower()
    base = re.sub(r"\([^)]*\)", " ", base)
    base = re.sub(
        r"\b(black|white|blue|red|green|grey|gray|pink|silver|gold|ivory|neon|purple|orange|maroon|beige|yellow|multicolor|pack of \d+)\b",
        " ",
        base,
    )
    return re.sub(r"[^a-z0-9]+", " ", base).strip()[:65]


@app.post("/rank")
def rank_products(req: RankRequest):
    target_picks = max(3, min(15, req.top_k or 5))
    organic = [p for p in req.products if not p.is_sponsored and p.price > 0]

    has_tier = req.min_budget is not None or req.max_budget is not None
    filtered = organic
    if has_tier:
        lo = req.min_budget if req.min_budget is not None else 0
        hi = req.max_budget if req.max_budget is not None else float("inf")
        priced = [p for p in organic if p.price > 1]
        tier_matches = [p for p in priced if lo <= p.price <= hi]
        if len(tier_matches) < target_picks and lo > 0:
            tier_matches = [p for p in priced if (lo * 0.75) <= p.price <= hi]
        filtered = tier_matches

    if req.mode == "fast_delivery":
        fast = [p for p in filtered if p.delivery_days is not None and p.delivery_days <= 2]
        if len(fast) >= min(target_picks, 3):
            filtered = fast
    elif req.mode == "best_discounts":
        discounted = [p for p in filtered if p.discount_percent >= 40]
        if len(discounted) >= min(target_picks, 3):
            filtered = discounted

    if not filtered:
        return {"top_picks": [], "total_filtered": 0}

    tier_1 = [p for p in filtered if p.rating >= 4.2 and p.review_count >= 50]
    tier_2 = [p for p in filtered if p.rating >= 4.0 and p.review_count >= 20]
    tier_3 = [p for p in filtered if p.rating >= 4.0]

    if len(tier_1) >= target_picks:
        pool = tier_1
    elif len(tier_2) >= target_picks:
        pool = tier_2
    elif len(tier_3) >= target_picks:
        pool = tier_3
    else:
        pool = filtered

    scored = []
    m = 100.0
    C = 3.85

    for p in pool:
        if p.rating <= 0:
            bayesian = 3.1
            confidence = 0.5
        else:
            bayesian = ((p.review_count * p.rating) + (m * C)) / (p.review_count + m)
            confidence = math.log10(p.review_count + 10)

        if req.mode == "highly_reviewed":
            score = (bayesian ** 3.5) * (confidence ** 1.8)
        elif req.mode == "fast_delivery":
            speed_boost = (
                1.5
                if p.delivery_days == 0
                else 1.3
                if p.delivery_days == 1
                else 1.15
                if p.delivery_days == 2
                else 0.85
            )
            score = (bayesian ** 3.8) * (confidence ** 1.3) * speed_boost
        elif req.mode == "best_discounts":
            deal_boost = 1.0 + (min(p.discount_percent, 85) / 100.0)
            score = (bayesian ** 3.8) * (confidence ** 1.2) * deal_boost
        elif has_tier or p.price <= 1:
            score = (bayesian ** 4.0) * (confidence ** 1.4)
        else:
            score = ((bayesian ** 4.0) * (confidence ** 1.2)) / (math.log10(p.price + 50) ** 0.6)

        scored.append((score, p))

    scored.sort(key=lambda x: x[0], reverse=True)

    seen_models = set()
    chosen = []
    skipped_variants = []

    for _, item in scored:
        key = normalize_title(item.title)
        if key in seen_models:
            skipped_variants.append(item)
            continue
        seen_models.add(key)
        chosen.append(item)
        if len(chosen) == target_picks:
            break

    if len(chosen) < min(target_picks, 3) and skipped_variants:
        for item in skipped_variants:
            chosen.append(item)
            if len(chosen) == min(target_picks, 3):
                break

    top_picks = []
    for item in chosen:
        price_str = (
            f"{item.currency}{int(item.price):,}"
            if item.price.is_integer()
            else f"{item.currency}{item.price:,.2f}"
        )
        extras = []
        if item.delivery_label:
            extras.append(item.delivery_label)
        if item.discount_percent > 0:
            extras.append(f"{item.discount_percent}% off")
        extra_str = f" • {' • '.join(extras)}" if extras else ""
        reason = f"{item.rating:.1f}★ ({item.review_count:,}) at {price_str}{extra_str}"
        top_picks.append({"id": item.id, "reason": reason})

    return {"top_picks": top_picks, "total_filtered": len(filtered)}
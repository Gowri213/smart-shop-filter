from main import Product, RankRequest, rank_products


def test_bayesian_beats_low_sample_fluke():
    products = [
        Product(id="fluke", title="Unknown Earbuds", price=999, rating=5.0, review_count=2),
        Product(id="trusted", title="Sony WF-C500", price=1299, rating=4.3, review_count=4200),
        Product(id="sponsored", title="Ad Earbuds", price=899, rating=4.9, review_count=9000, is_sponsored=True),
    ]
    res = rank_products(RankRequest(mode="cheap_and_best", top_k=3, products=products))
    ids = [p["id"] for p in res["top_picks"]]
    assert "sponsored" not in ids
    assert ids[0] == "trusted"


def test_min_max_budget_range():
    products = [
        Product(id="too_cheap", title="Budget Cable", price=199, rating=4.5, review_count=800),
        Product(id="in_range", title="Midrange Mixer", price=1250, rating=4.4, review_count=600),
        Product(id="too_high", title="Pro Mixer", price=3499, rating=4.7, review_count=1500),
    ]
    res = rank_products(
        RankRequest(mode="cheap_and_best", min_budget=800, max_budget=1800, top_k=3, products=products)
    )
    ids = [p["id"] for p in res["top_picks"]]
    assert ids == ["in_range"]


def test_fast_delivery_and_best_discounts():
    products = [
        Product(
            id="slow_deal",
            title="Standard Kettle",
            price=999,
            rating=4.3,
            review_count=500,
            delivery_days=5,
            delivery_label="By 12 Dec",
            discount_percent=60,
        ),
        Product(
            id="fast_item",
            title="Express Kettle",
            price=1199,
            rating=4.3,
            review_count=700,
            delivery_days=1,
            delivery_label="Arrives Tomorrow",
            discount_percent=20,
        ),
    ]
    fast_res = rank_products(RankRequest(mode="fast_delivery", top_k=3, products=products))
    assert fast_res["top_picks"][0]["id"] == "fast_item"

    disc_res = rank_products(RankRequest(mode="best_discounts", top_k=3, products=products))
    assert disc_res["top_picks"][0]["id"] == "slow_deal"
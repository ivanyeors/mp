# Data flows

How data moves through mp, written for people and agents changing it.

| Doc | Covers |
|---|---|
| [inventory.md](inventory.md) | The stock ledger, on-hand and buildable views, every way stock is added, and how stock reaches the shop and the configurator |
| [purchases-to-inventory.md](purchases-to-inventory.md) | Every purchase channel that takes stock out (shop, Results, Staff orders, in-store) and how each avoids deducting twice |
| [settings.md](settings.md) | Which Admin Panel pages change which tables, and how a Costings price reaches Variants and Stripe |
| [analytics.md](analytics.md) | How a sale becomes a margin figure on Analytics: revenue, frozen COGS, sales with no cost, Singapore months, and the tabs |
| [marketing-consent.md](marketing-consent.md) | Where a Customer's marketing consent is written: every Consent source, its route, and the boxes where people give their email |
| [star-catch.md](star-catch.md) | How a Star catch round on the Explore page is started, replayed by the server, moved to a Customer after sign-in, and read back as the leaderboard |

These docs explain *why* and *when*. For *who reads or writes a table*, use the
generated data layer, which is rebuilt from the code on every
`./scripts/graphify update` and cannot go stale:

```bash
./scripts/graphify explain "inventory_transactions"          # every writer and reader, with lines
./scripts/graphify explain "/settings/costings"               # a page's actions, endpoints and tables
./scripts/graphify path "/shop/checkout" "inventory_transactions"
grep -A30 '^### product_variants$' graphify-out/DATA_LAYER.md
```

When you change a flow described here, update the doc in the same pull
request. A "Known gaps" entry that you fix should be deleted, not left behind.

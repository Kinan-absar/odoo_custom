# Odoo Beyond – Restaurant & Food Cost
Version 18.0.2.0.1 | Odoo 18 | LGPL-3

## What this addon does
Restaurant is a separate backend app built on standard Odoo records. Recipes are actual
mrp.bom records, not copies; the default recipe type is Kit. No custom stock posting
or accounting engine is introduced. Native kit delivery is responsible for component
deduction. Standard MOs are used only for batch production, such as sauces.

Menus: Overview, Recipes & Food Cost, Ingredients & Stock, Kitchen Preparation,
Stock Control, Consumption Movements, Refund Restocking, Waste & Scrap, Inventory Variance, Replenishment, Purchasing.

## Install
Extract the archive into your custom addons path, restart Odoo, update Apps List and
install "Odoo Beyond - Restaurant & Food Cost". On Odoo.sh commit the addon directory
to a development branch and install there. Dependencies are mrp, point_of_sale,
pos_mrp, purchase_stock, stock and web. Restaurant mode in POS is optional; activate it if needed.
Existing Odoo rights apply. Use an authorized internal user: Manufacturing access for
recipes and overview, Inventory access for stock, Inventory Manager for recording
counts/replenishment, Purchase access for purchasing, POS access for sales overview.
No new user groups, automatic user assignments, portal endpoints or elevated stock
posting are created. These menus are not intended for portal/light users.

## Setup and functional acceptance test (run on a fresh demo/test database)
1. Create Chicken (Goods, Track Inventory, kg), Bread (Goods, Track Inventory, Unit).
   Configure suppliers and Buy route for both. Set chicken cost 20 and bread cost 0.50.
   Receive 10 kg chicken and 50 bread into the exact stock location used by POS.
2. Create Sandwich as Goods, enable Available in POS, price 15; use Track Inventory
   for the initial integration test. Do not add a second competing kit BoM.
3. Open Restaurant > Recipes & Food Cost, create a Kit for Sandwich (yield 1 Unit)
   with 150 g chicken and 1 bread. Expected current ingredient cost 3.50, food
   cost 23.33% if the list price is tax-exclusive. The standard product cost of a
   prepared ingredient must reflect its own cost, not the sale price.
4. In POS configuration verify the source stock location, warehouse and inventory
   update timing. Open a session, sell 2 sandwiches, pay, synchronize and close
   session if inventory updates at closing. Inspect Inventory stock moves.
   Expected: 0.3 kg chicken and 2 bread outgoing and no separate finished-sandwich
   deduction. Chicken 9.7 kg and bread 48 units. **Do not deploy if this fails.**
5. Perform a full POS refund in test. Verify component movement behavior and
   accounting. A prepared restaurant kit refund must not add ingredients back to usable stock.
   If the original sale already deducted the ingredients, do not scrap them again.
6. Create Min/Max rules on ingredients and test replenishment with a vendor.
   Native RFQ timing depends on scheduler and trigger configuration.
7. Create a normal recipe for Sauce, e.g. yield 2 kg, then click Start Batch
   Preparation and complete a native MO. Confirm ingredient consumption and
   sauce output. Use sauce as a tracked component in sandwich recipe rather
   than repeating raw sauce ingredients. Record waste via native Scrap.
8. Record a physical count in Restaurant > Inventory Variance. The snapshot
   compares exact-location theoretical on-hand at recording to counted stock;
   it never applies a stock adjustment. Apply approved differences separately
   through native Physical Inventory. Count at a controlled cutoff.
9. Check stock valuation, POS accounting, permissions, multi-company isolation,
   POS offline re-sync, and partial refunds before going live.
10. Run Odoo test suite for this addon on an isolated database:
   odoo-bin -d restaurant_test -i odoo_beyond_restaurant --test-enable --stop-after-init

## Scope & limits
- Standard kit stock explosion must be verified on the actual Odoo build/config;
  this addon delegates physical moves to native Odoo and filters only restaurant refund lines.
- Recipe costs are current direct component standard costs, converted to stock
  units; no labor, overhead, discounts, taxes, deep nested kit cost rollup or
  historical cost snapshot. For prepared items use normal batch manufacturing
  and maintain their standard/valued product cost. Use a separate recipe for
  a product variant; conditional ingredient lines are not supported.
- For extra toppings use separate POS products with their own kit recipes.
  Dynamic removal/substitution of components and custom modifier UI are not implemented.
  Restaurant kit POS refunds now default to financial-only; see the release notes.
- Consumption list includes completed customer-direction stock moves with a
  restaurant kit BOM-line reference, including sales from channels besides POS.
  Return moves may appear separately if the native move retains that reference.
  Signed quantities yield net consumption per product in its inventory UoM.
  It is a move-level audit, not a historical food-cost report.
- Inventory variance is a point-in-time recorded physical-vs-book stock
  difference; not a full period actual-vs-theoretical usage P&L. For locations
  with sublocations count each exact storage location separately.
- Dashboard sales are net of POS tax only for orders denominated in company
  currency; company-wide counters respect existing user rights. No custom
  accounting entries are generated; configure native valuation and COGS.
- Runtime Odoo installation and POS integration are not verified in the build
  environment. Python syntax and XML/manifest structure are checked locally.
  Automated Odoo tests are supplied but need an Odoo server to run.


## Bulk restaurant data import (18.0.2.1.1)

Upgrade the installed addon, then open **Restaurant → Import Data** as an
inventory manager with appropriate product, purchase, manufacturing and POS
access. Download the blank workbook or use the prefilled Al Kabir workbook.

1. Keep existing menu items unchanged with **Keep**. Correct the item and
   choose **Update** to apply edits. **Skip** excludes the row, not archives it.
   New menu rows can use Update or a blank Action. Existing identifiers are
   matching keys only. Existing photos are preserved unless a filename is
   supplied on an Update row with the matching JPG/PNG/WebP in a ZIP.
2. Enter purchased ingredients once with their purchase quantity, unit, total
   price including VAT in SAR, and supplier name. Enter 15 or 0 in VAT rate
   (blank defaults to 15). Enter Make items with their stock unit only. Existing ingredients are matched by exact normalized name in the
   selected company; ambiguous and archived matches are rejected.
3. Enter one component per recipe row. Repeat the same output quantity and unit
   for each component. Use the exact names from the other sheets. Purchased
   ingredient gross prices are first divided by (1 + VAT rate / 100), then by
   the quantity in the purchase UoM; grams
   and millilitres convert to kg/L. Prepared items use normal manufacture BoMs;
   meals use kit BoMs. The importer does not import example rows.
4. Select the categories for new raw/prepared items and a default category for
   any new menu item lacking a category. Existing menu product category paths
   from the export are inventory categories, not POS categories. Existing POS
   category assignments remain intact; a new item gets a POS category only
   when its entered category leaf uniquely matches one.
5. Validate Workbook. Review errors, counts, suppliers, quote-based unit costs,
   recipes and warnings. Nothing is written by validation. For existing
   ingredients, explicitly opt into setting Buy/Make routes or updating inventory
   costs (the latter can trigger valuation); standard vendor prices are created
   or updated regardless, while other supplier tiers/dates are not changed.
   Existing differing restaurant BoMs require the replacement option. Other
   active/global or complex BoMs must be resolved manually. Unchanged BoMs
   are left alone.
6. Import All Validated Data. Revalidation checks file/options and matched
   records. All writes use the user's access rights and are one Odoo
   transaction. Correct errors, validate again, and retry if necessary.

No existing product is deleted or archived. The updated workbook accepts the
customer-facing selling price and supplier batch price INCLUDING VAT. Enter
15 or 0 (blank defaults to 15); prepared Make rows leave purchase VAT blank.
The importer stores the net selling price and the net purchase unit prices
and quote-based ingredient costs. It validates the net-price tax configuration
on changed menu products and purchased ingredients, warns when supplier VAT
differs from the product default, and does not modify tax records. Odoo
Product Price precision can cause a one-halala difference in the final POS
price; check preview warnings and actual POS prices. Existing Keep menu rows
remain unchanged. The old net-price workbook headers are rejected to avoid
double VAT deduction. Opening inventory, reordering min/max, vendor lead
times, account mapping, historical transactions, and tax settings are outside
this data import. Test automatic POS consumption, purchase/manufacture
replenishment and accounting separately after the master data is approved.
Local tests cover workbook parsing and validation, not live Odoo ORM execution.

### Menu photographs (18.0.2.1.2)
Select the company, upload the restaurant workbook and matching photo ZIP, then select **Photos Only** to update menu images without touching other data. Validate first and inspect the PHOTO PLAN. A full data import may also use the supplied ZIP; rows marked Keep receive only their referenced image, not edits to price or other menu settings. Shared products are rejected. If the ZIP is omitted in a normal import, Keep rows retain their current images. The workbook and ZIP must be generated as a matched pair.

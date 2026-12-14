## 18.0.2.1.2 — Menu photo import
- Optional Photos Only mode: updates images on existing company-specific products, preserving prices, categories, supplier information, ingredients and recipes.
- Normal imports also apply a supplied photo to Keep rows; all other menu settings remain unchanged.
- Shared and cross-company templates cannot be modified by this company-specific import. Missing or duplicate image matches are validated before writes.
- Test on staging before deployment. The supplied photos are AI-generated illustrations, not approved photographs of actual dishes.

# VAT-inclusive restaurant workbook – 18.0.2.1.1
- Menu selling prices and purchased ingredient totals are entered gross, including VAT.
- VAT defaults to 15%, or select 0 when no VAT is charged; prepared ingredients have no purchase VAT.
- Imports tax-exclusive selling prices, vendor unit prices and ingredient costing; previews gross and net amounts.
- Rejects the old net-price workbook to prevent applying VAT removal twice.
- Checks tax-excluded configuration and flags sales rate/rounding discrepancies without changing taxes.
- Includes an updated blank workbook. Use the new prefilled workbook for Al Kabir.
- Parser tests pass; staging validation and POS price check are still required.

# Restaurant data import – 18.0.2.1.0
- New Restaurant → Import Data wizard for menu, purchased/prepared ingredients,
  vendor price data, optional pictures and recipe/BoM lines.
- Includes a blank bilingual workbook; the Al Kabir data workbook is delivered
  separately (not embedded in the public module).
- Validation preview, controlled updates, duplicate checks, company scope,
  unit conversions, dependency order, and atomic import.
- Existing functionality and historical records are unchanged by the upgrade.
- Upgrade and test on staging before using the importer on production.

# Hotfix – 18.0.2.0.1
- Fix the Ingredient Stock Control Owl rendering error (`ctx.String is not a function`).
- Normalize warehouse option IDs in component JavaScript before rendering the
  select, preserving string values for selection and numeric IDs for the RPC.
- No backend, stock, accounting, access, or business-workflow changes.
- Upgrade the installed addon in staging and reload the browser assets.
  Verify Stock Control opens, the selected warehouse is displayed, selecting
  a different warehouse and clicking Refresh loads its stock, and product
  links and ingredient search work.

# Final release – 18.0.2.0.0
## Upgrade from 18.0.1.0.0
Keep the technical name **odoo_beyond_restaurant**. Replace the folder in the
custom addons repository (do not uninstall the old app), back up the database,
close/synchronize all POS sessions, commit and upgrade the module on staging.
On Odoo.sh, confirm the build and module update have completed; hard-refresh
the backend to reload web assets. Production deployment follows the approved
staging build. No chart-of-accounts, company, scheduler, ZATCA, or historical
stock move/journal entry modifications are performed by this upgrade.

## Changes
- The Overview menu opens a backend client action with date filters, Refresh
  and KPI cards rather than a record editor. No New, save, or discard buttons.
- Stock Control shows recipe ingredients for the selected company's warehouse,
  native on hand, incoming, outgoing, forecast, min/max, route, and order
  quantity. Rules are shown only for the main stock location; sublocation
  rules remain in Replenishment. Existing Ingredients & Stock stays available.
- Net consumption is positive for outgoing customer movements and negative
  for restocks, expressed in each product's inventory unit. Existing posted
  movements are not modified. Grouped historical totals now reflect direction.
- POS negative lines for a product with an active, applicable restaurant kit
  BoM default to financial refunds without a reverse inventory movement.
  Normal sales, ordinary non-restaurant returns and other native workflows
  remain intact. Both real-time and session-closing picking paths are filtered.
- Exception: POS managers can authorize an unused-ingredient return from
  Restaurant > Refund Restocking, on an existing draft negative order line,
  before payment. Save that line and resume the draft order in POS. This is
  a backend control, not a cashier-screen checkbox; synchronize draft orders
  before using it. It must only be used when the ingredients are actually
  reusable. Normal refunds do not require this action.
- Do not double-scrap ingredients already consumed by a posted sale.
  For waste before sale, use standard Scrap. For a prepared item refunded
  after sale, the original consumption remains. The new policy does not
  retroactively reverse prior incorrect returns.
- No new user groups, extra licenses, portal endpoints, or custom journal
  entries. Existing native role permissions continue to apply.

## Staging findings (as demonstrated)
- Ten shawarmas: 1.5 kg chicken, 0.3 kg sauce, 0.2 kg pickles, 10 bread,
  10 packaging; 150 SAR net sales / 172.50 SAR incl. VAT.
- Auto Buy reordering created RFQ; Manufacture reordering created a confirmed
  kitchen preparation order (4 kg). Native scheduler controls timing.
- Two-kg garlic sauce batch with yield correctly set to 1 kg per recipe:
  0.4 kg garlic, 1.4 L oil, 0.3 L lemon juice; 19 SAR component value and
  19 SAR output valuation in the demonstrated MO.
- Inventory variance example: expected 8 kg, counted 7.5 kg, variance
  -0.5 kg / -10 SAR. This record is informational and not a stock adjustment.
- Automated stock valuation produced five stock journal entries for one sale,
  totaling 4.30 SAR. The debit used the configured interim account, not COGS.
  Vendor bill used the existing expense/COGS account.

## Accounting configuration and cutover
The module deliberately delegates all accounting to Odoo. The following is an
illustrative setup for the tested company's Continental mode, not a migration
or an instruction to change shared company defaults. Use distinct restaurant
categories for tracked food, prepared ingredients and packaging where needed.
Choose AVCO or the approved costing method and Automated valuation on each
relevant category. Confirm account types and codes against the company's
actual chart, and keep other companies and categories unchanged.

A possible Continental configuration using a dedicated restaurant inventory
variation/food cost account (Cost of Revenue) for expense, stock input and
stock output is shown below. This mapping must be validated by accounting
before production; location-level valuation overrides and product-level
accounts can change postings. Do not simply reuse a stock interim current
asset as a COGS account. Retain the approved company accounting mode.

| Property | Suggested purpose |
|---|---|
| Stock valuation | Inventory – raw/ prepared materials (Current Assets) |
| Stock journal | Inventory Valuation (Miscellaneous journal) |
| Expense | Restaurant food cost / inventory variation (Cost of Revenue) |
| Stock input and output | Same dedicated restaurant food cost / variation account, for this proposed Continental mapping |
| Production account | Production WIP (Current Assets), if used by native MRP |

Illustrative entries for a complete receipt/bill/sale cycle if configured
as above, assuming 430 SAR receipt, 64.50 SAR recoverable VAT on the bill
and 4.30 SAR actual sale consumption:

| Transaction | Debit | Credit |
|---|---|---|
| Receipt | Inventory 430 | Food cost/variation 430 |
| Vendor bill | Food cost 430; VAT input 64.50 | Payable 494.50 |
| Sale stock movement | Food cost 4.30 | Inventory 4.30 |
| Financial-only refund | Native revenue/VAT reversal | Native payment/receivable reversal |

The sales and refund documents remain native; no fake postings. Differences
between receipt and bill totals, dates, price changes and interim balances
need normal accounting review. This proposed mapping is not proven on the
user's staging database. For Anglo-Saxon accounting, native invoice/session
COGS behavior can differ and is not covered by the refund-policy acceptance
test; validate it separately before deploying in that mode.

See official Odoo 18 documentation:
https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/product_management/inventory_valuation/inventory_valuation_config.html

Before enabling automated valuation in production, reconcile the existing
inventory valuation to the general ledger, review any opening valuation
entries and stock interim balances, and review old draft bills before posting.
Do not revalue or repost historical transactions merely to match the test.
Keep ZATCA staging in Sandbox, never Production; this addon does not change
the Saudi e-invoicing integration or credentials.

## Final release verification
The previous release's workflows were exercised in staging. The new code
was statically checked; this build environment has no live Odoo server.
Before production, perform a short upgrade smoke check: load both new pages,
sell a kit, refund it (no ingredient return), check an authorized unused
return, verify accounting and session closing, and verify stock control
quantities. Automated Odoo tests are included but must run on an Odoo server.

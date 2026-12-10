# Commercial source audit — September 11, 2026

## Result

The current Crexi and CBRE inventories do not establish any A/B match. Additional public sources contain relevant industrial inventory absent from these feeds, but no new lead is yet confirmed to meet the $1.2M all-in budget, seven actual road miles, and complete site program. Do not import these research leads as completed API discovery or assign unsupported grades.

## Priority sources and leads

### LoopNet and direct industrial brokers

**9 Industrial Park, Waldwick — MB Corporate Real Estate**

- Advertised for sale; LoopNet updated September 11, 2026.
- 16,245 square feet, 0.81-acre lot, 18-foot clear height.
- Broker fact sheet explicitly advertises **25-car parking**, two tailboards and two drive-ins.
- Published price: **call for pricing**. Tax assessment is not asking price.
- Stronger physical conversion lead than the office/retail results, not a confirmed affordable purchase or new-construction site. Actual road routing, permitted contractor use, occupancy, and all-in costs remain unverified.
- Listing: https://www.loopnet.com/Listing/9-Industrial-Park-Waldwick-NJ/41112422/
- Broker sheet: https://images1.loopnet.com/d2/L3JNtF8ODwO831SGWOXPOmPXOE-HtZVNVP6m6MMeCXQ/Fact%20Sheet9%20Industrial%20Park%20Waldwick.pdf
- Broker: Jeff St. Thomas, MB Corporate Real Estate.
- Source inventory: https://mbcorpre.com/properties-for-sale/

**268 Greenwood Avenue, Midland Park — Lee & Associates**

- Advertised for sale, immediate availability, owner-user/contractor marketing.
- Approximately 10,000-square-foot building, two drive-in doors, 11-foot clear height.
- 7–8 front parking spaces plus approximately eight in a private lot: 15–16 advertised, not 20.
- Published price: **please inquire**; sale-leaseback opportunity also advertised.
- LoopNet reports 0.23 acres and I-2 zoning. Private-lot ownership/inclusion and combined site area need documentation; do not assume the second lot is included.
- Broker brochure reports approximately 4,000 square feet of office, versus 1,500 in listing narrative. Preserve this discrepancy.
- Not a confirmed new-build match; investigate only as a conversion alternative with unresolved price and parking expansion.
- Listing: https://www.loopnet.com/Listing/268-Greenwood-Ave-Midland-Park-NJ/40408734/
- Broker brochure: https://images1.loopnet.com/d2/NyW_b6iIBQx3uNeHdctGx-bQ792ry-pYwMmFLkEd6oM/Marketing%20BrochureFlyer.pdf
- Exclusive brokers: Michael Schaible, Troy Wisse, Eduardo Lopez, Lee & Associates.

### NJMLS commercial listings and broker IDX

An additional local discovery source, not proof of qualifying industrial stock. Official NJMLS documentation offers an IDX data-feed option through RE/Advantage, subject to licensing and participant rules. This is not an already-authorized unrestricted public API:

https://www.newjerseymls.com/services/internet-data-exchange-idx/

Research of active commercial records found:

| Address | Published ask | Reason not a match |
|---|---:|---|
| 169 Dayton St, Ridgewood, MLS 26016328 | $935,000 | 6,390-sf lot, professional office, tenants; insufficient new-build site |
| 210 Rock Rd, Glen Rock, MLS 25033388 | $1,200,000 | No remaining development allowance; street/municipal parking |
| 235 Everett Ave, Wyckoff, MLS 26034280 | $1,179,000 | 0.27 acre, 13 spaces; site and budget barriers |
| 258 Everett Ave, Wyckoff, MLS 26027184 | $1,150,000 | Mixed office/apartments, 4–5 private spaces; budget/site unproven |
| 24 Wyckoff Ave, Waldwick, MLS 25030612 | $1,699,999 | 38,359-sf lot but asking price alone exceeds budget |

Individual NJMLS records: https://www.njmls.com/listings/index.cfm?action=dsp.info&mlsnum=26016328 (substitute the other MLS numbers).

Commercial active-status/category searches also surfaced leases. Explicitly read transaction descriptions rather than treating active commercial status as for-sale evidence.

## Existing API audit

- Crexi base query is complete at one page: 17 provider records, one residential-only exclusion, 16 retained.
- Office/retail were omitted from current discovery. Bounded live queries returned nine additional unique IDs. Eight exceeded seven routed miles; the sole local additional record was Chestnut Street, Ridgewood, a liquor-license marketing listing with no verified real-estate site.
- CBRE valid additional categories returned no additional local candidates.
- CBRE's existing 102 Godwin record contains narrative facts dropped by normalization: reported 0.31-acre site, 2,218-sf building, B-1-A. These are source claims, not verified eligibility. Price is missing and sale-versus-lease URL discrepancy remains.
- No app/database writes, provider replacement, outreach, or production changes were made during this audit.

## Misleading low-price result explicitly rejected

160 Lincoln Avenue, Hawthorne, MLS 4041722: advertised $50,000 is explicitly the **auction bid deposit**, not purchase price. Page says under contract and auction August 18. Do not rank as an affordable acquisition.

https://www.weichert.com/136924846/

## Recommended acquisition-source direction

Prioritize LoopNet-address discovery and direct Lee & Associates / MB Corporate broker materials for industrial owner-user inventory missing from Crexi/CBRE. Add licensed NJMLS commercial coverage for smaller local offerings where access is available. Preserve all existing commercial sources. Enrich listing facts from linked broker documents, keep conflicting facts explicit, and require asking-price/complete-cost evidence before A/B grading. No tested new API integration or confirmed all-criteria A/B property is claimed here.
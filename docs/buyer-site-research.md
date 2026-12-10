# Buyer-site research record

**Research status:** broad research is complete; this record preserves only the
findings that were retrieved and the questions that remain open.  
**Observed:** 2026-09-10  
**Scope:** conservative development evidence for the buyer-search workspace.
No production listing calls or production writes are part of this record.

## How to match the research to a buyer candidate

Before saving evidence, match a candidate by the **exact full provider URL and
the exact location shown by the provider**. Do not match on a shortened URL,
street name alone, parcel number alone, or a fuzzy address. The saved evidence
must use the candidate's ID returned by the development buyer-search API.

The source URLs below are research sources, not assertions that the source
establishes a legal zoning determination. A source URL may be retained in the
evidence `source`/note fields, while the candidate's provider URL remains the
identity key.

### Development candidate matches

These IDs were matched from the development buyer-search detail by exact
provider URL and displayed location (search ID
`adf9b213-ea79-47ed-bdd6-e67792306fa2`):

| Location shown by provider | Exact full provider URL | Development candidate ID |
| --- | --- | --- |
| 126 Straight St, Paterson, NJ 07501 | <https://www.realtor.com/realestateandhomes-detail/126-Straight-St_Paterson_NJ_07501_M93658-62619> | `c29270a0-593c-467f-86f9-88597f427184` |
| 13 Pearl St, Paterson, NJ 07501 | <https://www.realtor.com/realestateandhomes-detail/13-Pearl-St_Paterson_NJ_07501_M65705-52180> | `02900554-f907-48e2-b908-9e04129034ee` |
| 516 Berdan Ave, Wayne, NJ 07470 | <https://www.realtor.com/realestateandhomes-detail/516-Berdan-Ave_Wayne_NJ_07470_M98448-48458> | `aec66acf-1b8e-482c-b572-3e2e722c6f05` |
| 251 Molnar Dr, Elmwood Park, NJ 07407 | <https://www.realtor.com/realestateandhomes-detail/251-Molnar-Dr_Elmwood-Park_NJ_07407_M98250-06332> | `a60f15f9-59fe-475c-ab34-ef0c691b5a2c` |

## Findings

### 126 Straight Street, Paterson — Block 3616, Lot 7

- The official City of Paterson Planning Board special-meeting agenda dated
  April 24, 2023 identifies Hamed Rouz, 126 Straight Street, Block 3616/Lot 7,
  and a **first appearance** requiring site-plan approval and bulk variances:
  <https://www.patersonnj.gov/egov/documents/1682006347_11906.pdf>.
- This is an application/agenda record only. No resolution, final site plan,
  certificate, or other final approval record was retrieved.
- The agenda confirms application/site-plan/bulk-variance review; it does **not**
  confirm residential use or final approval. In particular, it must not be
  persisted as an official residential approval.
- Third-party parcel material reported an R-3 label, while Paterson planning
  material identifies a Fourth Ward RA-2 redevelopment context. These labels
  are not interchangeable, and neither is persisted as the final legal zoning
  designation. The controlling district/redevelopment-plan designation
  requires City confirmation through the zoning map or a zoning letter:
  <https://www.patersonnj.gov/department/division.php?structureid=64>.
- Lot area/buildable area, parking approval, utilities, flood/environmental
  status, and the final approved plan were unavailable.
- The buyer-search evidence for the reported apartment approval is a
  **non-authoritative user observation** only:
  `field=residentialDevelopment`, `status=unknown`,
  `value.kind=residential_development`,
  `value.claim=approved`, `value.authority=user_observation`,
  `value.authoritative=false`. The detail explicitly says the reported
  approvals were not independently verified and distinguishes the official
  agenda from a final residential approval.

### 13 Pearl Street, Paterson

- No verified official block/lot, current zoning designation, zoning-letter
  response, final site plan, resolution, or approval record was retrieved for
  the exact address.
- The City's Planning & Zoning page is the authoritative route for the zoning
  map and zoning-letter request:
  <https://www.patersonnj.gov/department/division.php?structureid=64>.
- An “approved apartment building” or other residential description is not
  treated as a legal approval. Exact parcel identity and development facts
  remain unavailable.
- As with 126 Straight, the reported apartment approval is stored only as a
  **non-authoritative user observation** with
  `field=residentialDevelopment`, `status=unknown`, claim `approved`, authority
  `user_observation`, and `authoritative=false`. The detail says the approval
  was not independently verified.

### 516 Berdan Avenue, Wayne — Block 3700, Lot 85

- NJParcels identifies the address and block/lot, classifies the parcel as
  vacant land, and reports land assessed at $115,200 with $0 improvements:
  <https://njparcels.com/property/1614/3700/85/>.
- The retrieved NJParcels page does not provide a parcel-level zone. Wayne's
  code says the zoning map was adopted August 10, 2010 and is on file with the
  Township, but the retrieved code does not establish this parcel's district:
  <https://ecode360.com/35290985>.
- The official map is available at
  <https://www.waynetownship.com/component/edocman/?task=document.viewdoc&id=1100&Itemid=0>.
- Wayne's supplementary rules condition overnight commercial-vehicle parking
  on the parcel actually being in a residential zone; they include a one
  commercial-vehicle limit, a 15,000-pound GVWR limit for nonpassenger
  vehicles, ownership/registration conditions, paved parking, and 84-inch
  width/height and 240-inch length limits. These rules do not establish that
  this parcel is residential.
- Wayne Article III lists trucking terminals and truck stops among prohibited
  uses. Contractor-yard/fleet compatibility still requires a parcel-specific
  zoning determination. This record does **not** mark the parcel legally
  incompatible.
- Exact lot area, official district, zoning letter, site-plan/variance history,
  and buildable area were unavailable.
- Persist this as generic research/zoning evidence with
  `status=unknown`; do not infer residential zoning or legal incompatibility.

### 251 Molnar Drive, Elmwood Park — Block 1107, Lot 24

- NJParcels identifies Block 1107/Lot 24 as vacant land and reports a
  third-party **CG** label:
  <https://njparcels.com/property/0211/1107/24/>.
- The research also reports a conflicting **C-O** label from the Atlas/map
  material. CG versus C-O is a source conflict and neither label is persisted
  as the final parcel-level legal zoning designation without Borough
  confirmation.
- NJParcels reports approximately 1.36 acres (93.33%) in FEMA AE flood zone
  and a portion in a floodway. Those are third-party parcel/flood claims, not a
  final municipal or FEMA determination. Exact survey area, FEMA
  determination, soil/wetlands, access/driveway approval, utilities, title,
  and development approval remain unavailable.
- The official Elmwood Park code/use table defines `P` as permitted by right,
  `C` as conditional-use approval, and `-` as prohibited:
  <https://ecode360.com/35182105>.
- In official §34-7.4, the **C-G/CG column is `-`** for a
  contractor's/craftsman's shop; warehouse/beverage/wholesale/distribution
  center; open storage of new building materials, machinery, or metal
  products; and a motor/rail freight yard or a building storing/servicing
  trucks, trailers, or buses. The rows are P/C only in specified industrial
  districts, not CG. This is a strong compatibility warning, but it is not a
  parcel-level determination while CG versus C-O remains unresolved.
- Official CG bulk standards are minimum lot 15,000 square feet, minimum width
  100 feet, 25-foot front yard, side yards totaling 25% of lot width with a
  10-foot minimum side yard, 25-foot rear yard, 40% maximum coverage, 30 feet
  or two stories maximum height, and 0.6 FAR:
  <https://ecode360.com/attachment/332446/EL0259-034a%20Table%20of%20Lot%20and%20Building%20Regulation.pdf>.
- Official zoning map:
  <https://ecode360.com/attachment/EL0259/EL0259-034b%20Zoning%20District%20Map.pdf>.
- Persist the CG/C-O conflict, flood claims, and official use-table warning as
  qualified generic research evidence with `status=unknown`. Do **not** mark
  the site legally incompatible until the Borough confirms the parcel's
  district and applicable use interpretation.

## Evidence persistence rules

1. Use only the development buyer-search API and development database. Never
   send these writes to a production endpoint or make paid listing/provider
   calls.
2. Look up the development search detail first, then match each address using
   the exact full provider URL and location. Record the returned candidate ID
   and search ID before writing.
3. Use `residentialDevelopment` with `status=unknown` for the 126 Straight and
   13 Pearl user observations. The structured value must use
   `authority=user_observation` and `authoritative=false`; it must not use
   `official_approval` or `official_record`.
4. Use `zoning` (or another supported generic evidence field) with
   `status=unknown` for Wayne and Molnar. Keep source URL/title, observed date,
   exact claim, and an unavailable/verification note together. Unknown zoning
   evidence must not be turned into a `fail` or `incompatible` result.
5. Avoid duplicates: inspect existing evidence for the same search/candidate/
   field and do not resubmit an unchanged finding. After any new request,
   reload the search detail and confirm the saved record and its conservative
   status/value.

## Source index

| Location | Source | What it supports | What it does not establish |
| --- | --- | --- | --- |
| 126 Straight | Paterson Planning Board agenda PDF | Application/first appearance for site plan and bulk variances | Residential use or final approval |
| 126 Straight; 13 Pearl | Paterson Planning & Zoning page | City zoning-map and zoning-letter route | Parcel-specific current zoning without confirmation |
| 516 Berdan | NJParcels; Wayne code; Wayne official map | Address/block-lot, vacant-land report, conditional code/map research | Parcel district, buildability, or compatibility |
| 251 Molnar | NJParcels; Elmwood Park code/use table; official bulk table/map | Qualified CG/C-O conflict, qualified flood claims, and conditional use-table warning | Final parcel district, FEMA determination, or legal incompatibility |
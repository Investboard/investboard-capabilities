# Changelog

## 0.8.0 (planned)

- Correlation v6 measures pairs from aligned histories even when some or all current values are missing. Pass `value: null` for an unknown valuation. An explicit zero remains excluded.
- Any unknown value keeps the covered share, weighted mean and largest group share null. The sample still requires enough shared weeks, price movement and applicable FX rates.
- Replay correlation v5 snapshots with 0.7.0. Portfolio analysis and its v6 replay remain unchanged.

## 0.7.0 (2026-12-13)

- Correlation v5 keeps every measured pair when eligible holdings cover less than 60% of portfolio value. The window now returns `partial` with the original sample, coefficients and intervals. The weighted mean and largest group share stay unavailable.
- A partial window's `coverage.coveredValueShare` is now `number | null`. It reports the measured share when all holding values are known and stays null when a value is missing.
- Use 0.6.0 to replay correlation v4 snapshots. Portfolio analysis and its v6 replay remain unchanged.

## 0.6.0 (2026-11-27)

- Group duplicate disclosures of one constituent ISIN before choosing its listing symbol. Conflicting symbols leave the listing unresolved, and the combined weight still contributes to exposure and overlap.
- Use the same validated fund identity for folding, residuals, and overlap. Malformed fund ISINs fall back to ticker identity.
- Correlation v4 preserves the Investboard app's reason for windows without enough eligible history, a varying series, or enough valued coverage. The correlation arithmetic is unchanged.
- Replay v5 portfolio and v3 correlation snapshots using the published 0.5.0 archive.

## 0.5.0 (2026-11-26)

- Portfolio intelligence v5 rejects future-dated fund and index disclosures. The CSV runner requires one real disclosure date per fund and keeps replay input export opt-in.
- Portfolio intelligence v5 and weekly correlation v3 retain only documented, bounded JSON inputs. Correlation rejects out-of-range prices and FX. Successful results preserve finite numbers through JSON serialization.
- Use the [release index](../../releases.json) to replay older snapshots with a versioned package archive.

## 0.4.0 (replay archive)

- Use effective fund weights consistently for holdings, classification and overlap. Keep the residuals of distinct same-ticker funds separate. Honor caller-supplied issuer identities and include every contributing row in issuer exposures.
- Retain the measured coefficient inside Fisher intervals for near-perfect and perfect pairs.
- Portfolio intelligence v4 preserves constituent values, weights and provenance through aggregation. It applies the 80% attribution floor to HHI and effective issuer count separately from observed issuer exposure.
- Weekly correlation v2 measures two or more eligible holdings. An unknown holding value withholds weighted book figures while dated observed pairs remain available. The near-zero correlation band is named `low_linear`.
- Replay older snapshots with the original methodology version.

## 0.3.0 (replay archive)

Methodology `portfolio-intelligence-v3`. Currency interpretation is now part of the machine-readable contract.

- Qualifies listing denomination and the existing country/name proxy in serialized results. Replaces the misleading `hedged` scalar with `nameInferredHedgeWeight` and retains individual name hints with unknown date/ratio. These proxy numbers are not verified economic exposure or hedge policy.
- Adds separately modeled, strictly admitted caller-source currency evidence per exact holding. Missing/partial hedge policies and missing exposure mass stay unknown; reported zero stays zero. No geography/name/listing fallback fills the source-backed dimension.
- Keeps proxy, look-through, overlap, concentration and correlation arithmetic unchanged. Neither currency result directly satisfies the verified stress input shape.
- Refuses v1/v2 replay with an explicit original-package replay or deliberate re-evaluation path. Saved historical meaning is not rewritten.
- CSV ingestion now requires a reported listing_currency instead of substituting portfolio base currency.
- New regressions, updated parity assertions, examples, types and formatting checks are UNRUN under the founder’s no-run instruction. Prior v2 receipts do not validate this version.


## 0.2.0 (replay archive)

Follows Investboard's X-Ray after its asset-class line was aligned with the dashboard. Methodology `portfolio-intelligence-v2`; a `v1` snapshot is refused rather than replayed to different figures.

- A company held through an equity fund and through a fund in another class (real estate, commodities) is now one position per class. The equity part carries the sector and region; the other part stays in its class with neither. Issuer groups and concentration still read one company.
- The basis is computed by the engine's own by-holding breakdown, so each holding counts whole in its class whatever the merge does.
- A fund whose reported class is `real_estate` counts as equities: an ETF of real-estate companies is a stock fund, and the class real estate is kept for holdings that own buildings.
- Security profiles are matched per position, not per ISIN, so the two class parts of one company are classified independently.

## 0.1.0 (replay archive)

Initial standalone source package: equity look-through of funds with the equities-only rule, merged positions with provenance, basis by holding, sector, country, region, listing and economic currency dimensions, fund-pair overlap, issuer concentration with bounds, coverage and fund treatment, the weekly correlation matrix over 1, 3, 5 and 10 years, seven synthetic parity portfolios, and JSON replay.

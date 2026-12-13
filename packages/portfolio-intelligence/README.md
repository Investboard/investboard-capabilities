# Portfolio look-through and diversification

Use `@investboard/portfolio-intelligence` to see what a portfolio really owns. Look through equity funds to the companies inside them, merge them with directly held shares, and measure exposures by asset class, sector, country, region and currency. Compare how much two funds hold in common, measure how concentrated the portfolio is in single companies, and read how its holdings moved together over 1, 3, 5 and 10 years. Save the inputs for a reproducible JSON replay.

This is the calculation behind Investboard's X-Ray and Diversification view, published as a standalone Apache-2.0 TypeScript module with **zero runtime dependencies and no network calls**. It requires no Investboard account, API key or database. Holdings, fund constituent lists, security profiles, prices and FX come from your application. No provider data, fund holdings, company profiles or prices are included.

## Run the example

From the repository root with Node 22+ and pnpm 9.15.0:

```sh
pnpm install --frozen-lockfile
pnpm example:intelligence
```

The example analyzes two synthetic portfolios from [`parity/`](parity). In the first, two world funds share most of their companies and one company is also held directly: the example prints each company's share of the whole portfolio, held directly and through each fund, the 76% overlap between the funds, the concentration figures and the five-year weekly correlation. The second has a partly listed fund, a fund with no list and a holding that could not be valued, and shows that each gap stays visible. Both results replay from their saved snapshots.

## Use it in your project

Install a versioned tarball from [GitHub Releases](https://github.com/Investboard/investboard-capabilities/releases), or build an archive from this checkout.

Build a tarball from the repository root:

```sh
pnpm --filter @investboard/portfolio-intelligence build
pnpm --dir packages/portfolio-intelligence pack --pack-destination /tmp
# In your application:
pnpm add /tmp/investboard-portfolio-intelligence-0.8.0.tgz
```

The ESM package exports these functions and their TypeScript request and result types:

| Function | What it returns |
| --- | --- |
| `analyzePortfolio(request)` | Basis, look-through positions, issuers, dimensions, fund overlap, concentration, coverage and fund treatment, plus the input snapshot |
| `measureCorrelations(request)` | Four correlation windows ending on the last Friday before `asOf`, plus the input snapshot |
| `replayPortfolioAnalysis(snapshot)` | The analysis recalculated from saved inputs |
| `replayCorrelations(snapshot)` | The correlations recalculated from saved inputs |

Also exported: `METHODOLOGY_VERSION`, `CORRELATION_METHODOLOGY_VERSION`, `METHOD_CONSTANTS`, immutable `LIMITS`, `PortfolioInputError`, `validatePortfolioRequest` and `validateCorrelationRequest`. Only the package root is a supported import path.

## Inputs and identity

`PortfolioRequest` declares `asOf`, `baseCurrency`, every holding of the whole portfolio in `holdings` (cash, bonds, gold and crypto included), and optionally `funds`, `securities` and `fundOverrides`.

- **Holdings** carry an `id`, a `kind` (`security`, `fund` or `cash`), a name, optional ISIN and ticker, a `value` already in the base currency, the listing currency and an asset class: `equities`, `bonds`, `gold`, `crypto`, `cash`, `alternatives`, `real_estate`, `commodities` or `unknown`. A holding you could not value is passed with `value: null`; it is listed as unvalued and leaves every denominator.
- **Funds** describe fund holdings by `holdingId`: a constituent list (`status: "listed"`, each constituent's weight a fraction of 1), `status: "none_reported"` for a fund that publishes no constituents, or `status: "missing"` when you have no list. A fund may also carry the class its own documents report, sector and country breakdowns, and an index list to read through when it publishes none. Every dated fund disclosure and index list must be effective on or before the analysis date. For a historical analysis, supply the disclosure available for that date or declare the data missing.
- **Securities** are profiles by ISIN: name, sector, industry, country and class. A profile with `assetClass: null` is a fund's own profile and never describes a directly held line.
- **Fund overrides** by ISIN either correct a fund's class (`heldWhole: false`) or hold it whole in a class (`heldWhole: true`), for example a futures fund whose listed collateral is not its exposure.

Positions are identified by ISIN first and ticker otherwise. The same fund held at two accounts is folded into one fund by ISIN. Multiple disclosure rows for one constituent ISIN contribute their combined weight. Conflicting listing symbols leave that constituent’s ticker unresolved.

## Look-through and the equities-only rule

Only funds that can hold listed companies are looked through. **A cash, bond, gold or crypto fund is never dissolved**, whatever its constituent list says: it stays whole in its class. Each fund is resolved in this order:

| Input | Treatment |
| --- | --- |
| A held-whole override | Held whole in the override's class |
| Stated class cash, bonds, gold or crypto | Held whole, its list never read |
| `missing`, with a `readThrough` list | Looked through the index list; the result names the index and the fund |
| `missing`, no `readThrough` | Pending: its whole value is reported as missing data |
| `none_reported` | Held whole |
| Listed, resolved class cash, bonds, gold or crypto | Held whole in the resolved class |
| Listed, otherwise | Looked through |

The resolved class takes a specific stated class (cash, bonds, gold, crypto, real estate, commodities) over the reported one; a stated `equities`, `alternatives` or `unknown` gives way to the class the fund reports. Real estate is for holdings that own buildings, which you state on the holding: an ETF of real-estate companies is a stock fund, so a fund whose `reportedClass` is `real_estate` reads as equities. A fund's own listed constituents always win over a read-through list.

The numeric result preserves unrounded position values, weights, provenance and aggregate exposures. Round only for display. A looked-through fund contributes each constituent at fund value × constituent weight. Constituent weights above a total of 1 are scaled down consistently for holdings, fund overlap and constituent-derived classifications; the uncovered remainder stays as one residual row per distinct fund in its class, and a fund is fully covered at 98%. Constituents and direct holdings with the same identity and class merge into one position whose provenance lists the direct share and each fund's share. A company held through an equity fund and through a fund of another class (real estate, commodities) is one position per class: the equity part carries the sector and region, the other part stays in its class without them. Issuer groups and concentration still count one company. A fund held by a fund stays one position: there is no recursive look-through.

## Exposures

Every weight is a share of the whole valued portfolio, cash included, unless a field says otherwise.

- **Basis** groups the portfolio by asset class **by holding**: each direct holding in its class and each fund whole in its resolved class. It answers what the portfolio holds before looking inside funds.
- **Sector, country and region** describe the equity part only. Their bucket weights are shares of the whole portfolio, their `coverage` is the classified share of the equity part, and unclassified equity stays in an `unknown` bucket, always last. A constituent's profile replaces a fund's reported breakdown dimension by dimension. Sectors are Investboard's eleven sector groups.
- **Listing currency** groups the caller-reported quote denominations. Its qualification is `caller_supplied_listing_denomination`, never verified economic exposure. Optional `listingCurrencySource` retains a reference and observation date in the snapshot.
- **`economicCurrency` is a country/name estimate**, retained under that property name for discoverability. Its `qualification.basis` is `country_proxy_with_name_hedge_assumption`, `independentlyVerified` is false, `stressUse` is `ineligible`, and `hedgeRatio` is null. It maps assigned company countries to currencies. A recognized fund-name hedge hint allocates the entire fund to the hinted target as a **model assumption**, including where the real hedge policy may be partial or ambiguous. A hint without a target allocates to unknown. No hint means unknown hedge policy, never verified unhedged status. Country assignment is not corporate revenue, cash-flow or balance-sheet currency exposure.
- `economicCurrency.coverage` means assigned equity value / valued equity value; 100% assignment does not mean 100% evidence quality. Bucket weights use whole valued portfolio value. `nameInferredHedgeWeight` replaces the old unqualified `hedged` number: it is the whole-book weight selected by the name rule, not a hedge ratio or verified hedged weight. `nameInferredHedges` keeps each parsed name, identity, hinted target, null source date and null hedge ratio.
- **`reportedEconomicCurrency` is a separate caller-supplied source model**. It never falls back to geography, names or listing currency. Its own `status`, assigned/unknown values and coverage describe the valued equity scope only. Each exact holding retains its original evidence, source reference/date, method, reason codes and whole-book buckets. The module does not independently verify source authenticity, identity, policy or hedge effectiveness; `independentlyVerified` remains false.

### Supplying source-backed currency evidence

Attach evidence to the exact `HoldingInput`, after checking its security/share-class identity against the source. All source dates must be valid and on or before the analysis date. Evidence is not pooled across accounts or inherited from another line sharing an ISIN. This synthetic example explicitly reports no EUR exposure, 75% JPY exposure and leaves 25% unknown:

```ts
holding.currencyEvidence = {
  exposure: {
    basis: "reported_economic_exposure",
    source: { reference: "synthetic:exact-security-exposure", asOf: "2026-09-30" },
    buckets: [{ key: "EUR", weight: 0 }, { key: "JPY", weight: 0.75 }]
  },
  hedge: {
    basis: "reported_hedge_policy", status: "unhedged",
    source: { reference: "synthetic:exact-security-policy", asOf: "2026-09-30" }
  }
};
```

Economic exposure weights are fractions of that holding, sum to at most 1 and cannot repeat currency keys. Explicit zero entries are retained; missing mass is unknown and never renormalized away. The caller must supply actual economic-exposure evidence, not relabel a geographic factsheet breakdown with `reported_economic_exposure`. Unsupported basis, status, ratio/verification fields, invalid dates and incomplete provenance are rejected.

A source-backed `unhedged` policy permits the reported vector. A source-backed `full` policy with `targetCurrency` models the holding in that target; this models the stated policy, not measured hedge effectiveness. `partial`, `unknown` and missing hedge policies withhold net currency allocation as unknown, even when a pre-hedge vector is present. No hedge ratio is invented. Off-axis holdings and unvalued positions do not enter the equity denominator; their original inputs remain in the snapshot.

### Stress handoff

Neither dimension is an `economicCurrency` stress input. Proxy `qualification.stressUse` is always `ineligible`. A fully assigned, source-backed single-currency holding returns only `stressHandoff: "independent_verification_required"`; missing, partial or mixed cases return `unavailable`. No helper emits a stress-compatible `{currency, hedge, source}` object. An adapter must independently verify the exact source/identity/date and either a single economic currency with an explicit unhedged policy or a full hedge target before constructing stress's verified contract. Never copy a country bucket, name hint, listing denomination or an aggregate portfolio currency into that contract. Stress arithmetic is unchanged.

## Overlap

Fund-pair overlap is `sum(min(weightA, weightB))` over the companies two funds share: the weight that can be matched security by security between the two separately normalized funds. It is a property of the two funds, not a share of your portfolio. Pairs below 1% are dropped, a fund is never paired with itself, and each pair lists its 20 largest shared companies plus a tail. Funds held whole are never paired.

## Concentration and bounds

An explicit security profile `issuerName` supplies the issuer identity across listings and takes precedence over the security display name. The issuer exposure includes every contributing position ID, including asset-class parts. Concentration is measured over the valued equity part, grouped by company: US share classes by their CUSIP prefix, depositary receipts by the verified company name in their profile, and other lines by their normalized company name. A fund's uncovered remainder stays in the denominator, so each company weight is a lower bound and `attributedCoverage` is the share that could be attributed.

`hhi` is the sum of squared company weights and `effectiveIssuers` is its inverse. Below full coverage they are labeled **lower** and **upper** bounds; at full coverage, **exact**. Below 80% attributed coverage both are withheld (`status: "refused"`), including when a measured issuer exceeds 10%. That observed issuer exposure is still returned in `largestIssuer`. `topTenWeight` is the ten largest positions' share of the whole portfolio.

## Coverage and unknowns

`coverage` splits the whole portfolio into `transparent` (looked through, held directly, or cash), `opaqueInherent` (held whole by nature, or a fund's uncovered remainder) and `opaquePending` (funds whose list is missing). `funds` reports each fund's treatment and covered weight.

`status` is `available`, `partial` or `unavailable`. Reason codes: `unvalued_holdings`, `fund_holdings_missing`, `classification_degraded` (at least 20% of the portfolio is classifiable equity and less than half of it has a sector) and `no_valued_holdings`. Missing data is never turned into zero or spread across the known part.

## Correlations

`CorrelationRequest` declares `asOf`, `baseCurrency`, the holdings with their values, price currencies and optional caller-declared `closeBasis` (`price` or `total_return`), daily or weekly `closes`, and `fx` where one unit of a currency equals `rateToBase` units of the base currency.

- Use `value: null` when a holding’s current value is unknown. Three holdings with enough shared history still give three measured pairs even if all three current values are missing. An explicit zero excludes that holding.
- Closes become weekly closes on Fridays, ending on the last Friday strictly before `asOf`. Returns are week over week.
- A foreign close converts at the latest rate on or before its date, at most four days old; without any rate the holding is excluded as `no_fx`.
- Windows are 52, 156, 260 and 520 weeks. A holding needs returns in 80% of a window's weeks (`short_history`); a constant series is excluded (`flat_series`), never given a coefficient of 0. All pairs share one common sample of weeks.
- Fewer than two eligible holdings give `insufficient_history`. Otherwise the window reports the measured pairs, dates, sample counts, intervals and `seriesBasis` for each eligible holding. An omitted basis reads `unspecified`.
- With all holding values known, `coverage.coveredValueShare` divides the eligible holdings' value by the entire portfolio value, including excluded holdings. Coverage of at least 60% gives `available`. Below 60%, the window returns `partial` with the measured share. A missing holding value also gives `partial`, with a null share.
- In a `partial` window, `weightedMeanCorrelation` and `largestGroupShare` are null. For example, two eligible holdings worth €30 and €29 alongside €41 in cash give 59% coverage. The pair keeps its coefficient and confidence interval.
- Each pair has a Pearson coefficient and a Fisher 95% interval. The bands are close from 0.7, partial from 0.3, low_linear from -0.3 and otherwise opposite. An interval spanning two or more boundaries gives an undetermined band.
- An `available` window also identifies near-duplicates at 0.95 or above, groups holdings by average linkage while their mean correlation is at least 0.7 and reports each holding’s behavior in the ten worst weeks. Comparing bands across five years and one year requires both windows to be `available`.

Historical correlation describes the observed period. It is distinct from holdings overlap and does not predict future diversification.

## Retained evidence and replay

Every result carries an immutable snapshot with its input and methodology. `replayPortfolioAnalysis` accepts `portfolio-intelligence-v6`. `replayCorrelations` accepts `weekly-common-sample-correlation-v6`. Replay v5 correlations with 0.7.0 and v4 correlations with 0.6.0 from the [release index](../../releases.json). To run a new evaluation under the current methodology, pass the saved request to the corresponding analysis function and keep the new snapshot separately.

## Bounds and verification

`LIMITS` permits 2,000 holdings, 500 fund inputs, 10,000 constituents per fund, 50,000 security profiles and values up to `1e12`; correlations accept 200 holdings and 4,000 closes per holding. Market prices and FX rates must be within `[1e-9, 1e12]`. Requests accept documented plain-JSON fields, with a maximum depth of 12, 5 million nodes, 2,000 UTF-16 units per string and 32 million total UTF-16 units across strings and object keys. Omit optional fields or pass `undefined` to leave them out of the snapshot. Invalid input throws `PortfolioInputError` naming the field, including constituent weights given as percentages instead of fractions of 1 and duplicate dates in a series.

From the repository root:

```sh
pnpm exec vitest run packages/portfolio-intelligence
pnpm --filter @investboard/portfolio-intelligence typecheck
pnpm example:intelligence
pnpm format:check
```

The [catalogue](../../capabilities.json) records the app comparisons for each version. The 0.8.0 comparison used three synthetic histories across four windows and seven valuation cases. All 84 pair readings matched the app on dates, sample counts, coefficients, confidence intervals and bands. Both engines withheld weighted figures whenever a valuation was missing.

## Use it with an AI agent

The [Portfolio Intelligence engine skill](../../skills/portfolio-intelligence-engine) lets a coding agent turn portfolio and fund-holdings files into a request, run this module locally and explain the result. The [Investboard AI toolkit](https://github.com/Investboard/ai-toolkit) has the conversational Portfolio Intelligence skill for files you supply or a connected Investboard account.

import type { CloseBasis } from "../../types.js";
/** One window's reading: eligible holdings, the common sample of weeks, the matrix, groups and worst weeks. */
import type { PairChange } from "./changes.js";
import { averageLinkage } from "./groups.js";
import {
	type HoldingReading,
	type PairReading,
	readFigures,
	readPairs,
} from "./matrix.js";
import { pearson } from "./statistics.js";
import {
	COVERED_VALUE_FLOOR,
	type DiversificationHolding,
	type DiversificationWindow,
	ELIGIBLE_SHARE,
	type ExclusionReason,
	MIN_HOLDINGS,
	WINDOW_WEEKS,
	WORST_WEEKS,
} from "./types.js";
import {
	dayNumber,
	isoFromDayNumber,
	weeklyCloses,
	weeklyReturns,
} from "./weekly.js";
export interface Exclusion {
	readonly id: string;
	readonly reason: ExclusionReason;
	readonly since: string | null;
}
export interface Group {
	readonly id: string;
	readonly members: readonly string[];
	readonly valueShare: number;
	readonly averageCorrelation: number;
}
export type { HoldingReading, PairReading, PairWord } from "./matrix.js";
export interface WindowAvailable {
	readonly status: "available";
	readonly window: DiversificationWindow;
	readonly from: string;
	readonly to: string;
	readonly weeks: number;
	readonly commonWeeks: number;
	readonly seriesBasis: ReadonlyArray<{
		id: string;
		basis: CloseBasis | "unspecified";
	}>;
	readonly coverage: {
		readonly analyzedCount: number;
		readonly totalCount: number;
		readonly coveredValueShare: number;
		readonly exclusions: readonly Exclusion[];
	};
	readonly weightedMeanCorrelation: number;
	readonly largestGroupShare: number | null;
	readonly order: readonly string[];
	readonly matrix: ReadonlyArray<ReadonlyArray<number>>;
	readonly groups: readonly Group[];
	readonly holdings: readonly HoldingReading[];
	readonly pairs: readonly PairReading[];
	readonly nearDuplicates: ReadonlyArray<{
		readonly a: string;
		readonly b: string;
		readonly correlation: number;
	}>;
	readonly changes: readonly PairChange[] | null;
}
export interface WindowInsufficient {
	readonly reason:
		| "fewer_than_two_holdings"
		| "flat_series"
		| "short_history"
		| "insufficient_valued_coverage";
	readonly status: "insufficient_history";
	readonly window: DiversificationWindow;
}
/** A measured pair needs shared history. Portfolio summaries also need coverage. */
export interface WindowPartial {
	readonly status: "partial";
	readonly reason: "insufficient_valued_coverage";
	readonly window: DiversificationWindow;
	readonly from: string;
	readonly to: string;
	readonly weeks: number;
	readonly commonWeeks: number;
	readonly seriesBasis: ReadonlyArray<{
		id: string;
		basis: CloseBasis | "unspecified";
	}>;
	readonly pairs: readonly PairReading[];
	readonly weightedMeanCorrelation: null;
	readonly largestGroupShare: null;
	readonly coverage: {
		readonly analyzedCount: number;
		readonly totalCount: number;
		/** A missing valuation leaves the portfolio denominator unknown. */
		readonly coveredValueShare: number | null;
		readonly exclusions: readonly Exclusion[];
	};
}
export type WindowReading =
	| WindowAvailable
	| WindowPartial
	| WindowInsufficient;
export interface WindowState {
	readonly reading: WindowReading;
	readonly returns: ReadonlyMap<string, ReadonlyArray<number | null>>;
	readonly common: readonly number[];
	readonly weights: ReadonlyMap<string, number>;
	readonly need: number;
}
export function groupId(members: readonly string[]): string {
	let h = 0x811c9dc5;
	for (const ch of [...members].sort().join("|")) {
		h ^= ch.charCodeAt(0);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return `g_${h.toString(16).padStart(8, "0")}`;
}
function isFlat(
	series: ReadonlyArray<number | null>,
	common: readonly number[],
): boolean {
	const first = series[common[0] as number];
	return common.every((k) => series[k] === first);
}
function commonSeries(
	series: ReadonlyArray<number | null>,
	common: readonly number[],
): number[] {
	return common.map((k) => series[k] as number);
}
export function blockSeries(
	ids: readonly string[],
	returns: ReadonlyMap<string, ReadonlyArray<number | null>>,
	weights: ReadonlyMap<string, number>,
	common: readonly number[],
): number[] {
	const total = ids.reduce((s, id) => s + (weights.get(id) ?? 0), 0);
	return common.map((k) => {
		let sum = 0;
		for (const id of ids)
			sum += (weights.get(id) ?? 0) * (returns.get(id)![k] as number);
		return sum / total;
	});
}
export function computeWindow(
	holdings: readonly DiversificationHolding[],
	anchor: string,
	window: DiversificationWindow,
	valuationComplete = true,
): WindowState {
	const weeks = WINDOW_WEEKS[window];
	const need = Math.ceil(ELIGIBLE_SHARE * weeks);
	const bookValue = holdings.reduce((s, h) => s + h.valueBase, 0);
	const exclusions: Exclusion[] = [];
	const returns = new Map<string, Array<number | null>>();
	const firstDate = new Map<string, string | null>();
	for (const h of holdings) {
		if (
			h.exclusion !== null ||
			h.dailyBase === null ||
			h.dailyBase.length === 0
		) {
			exclusions.push({
				id: h.id,
				reason: h.exclusion ?? "no_market_series",
				since: null,
			});
			continue;
		}
		firstDate.set(h.id, h.dailyBase[0]!.date);
		const r = weeklyReturns(weeklyCloses(h.dailyBase, anchor, weeks));
		if (r.filter((v) => v !== null).length < need) {
			exclusions.push({
				id: h.id,
				reason: "short_history",
				since: h.dailyBase[0]!.date,
			});
			continue;
		}
		returns.set(h.id, r);
	}
	let eligible = holdings.filter((h) => returns.has(h.id));
	let common: number[] = [];
	for (;;) {
		common = [];
		for (let k = 0; k < weeks; k++) {
			if (eligible.every((h) => returns.get(h.id)![k] !== null)) common.push(k);
		}
		if (eligible.length === 0) break;
		if (common.length >= need) {
			const flat = eligible.filter((h) => isFlat(returns.get(h.id)!, common));
			if (flat.length === 0) break;
			for (const h of flat) {
				exclusions.push({ id: h.id, reason: "flat_series", since: null });
			}
			eligible = eligible.filter((h) => !flat.includes(h));
			continue;
		}
		const missing = (id: string) =>
			returns.get(id)!.filter((v) => v === null).length;
		const drop = [...eligible].sort(
			(a, b) =>
				missing(b.id) - missing(a.id) ||
				a.valueBase - b.valueBase ||
				a.id.localeCompare(b.id),
		)[0]!;
		eligible = eligible.filter((h) => h.id !== drop.id);
		exclusions.push({
			id: drop.id,
			reason: "short_history",
			since: firstDate.get(drop.id) ?? null,
		});
	}
	const covered = eligible.reduce((s, h) => s + h.valueBase, 0);
	const noWeights = {
		returns,
		common,
		weights: new Map<string, number>(),
		need,
	};
	if (eligible.length < MIN_HOLDINGS || (valuationComplete && bookValue <= 0)) {
		const reason = !valuationComplete
			? "insufficient_valued_coverage"
			: holdings.length < MIN_HOLDINGS
				? "fewer_than_two_holdings"
				: eligible.length >= MIN_HOLDINGS
					? "insufficient_valued_coverage"
					: exclusions.some((e) => e.reason === "flat_series")
						? "flat_series"
						: "short_history";
		return {
			...noWeights,
			reading: { status: "insufficient_history", window, reason },
		};
	}
	const ids = [...eligible]
		.sort((a, b) => a.id.localeCompare(b.id))
		.map((h) => h.id);
	const onCommon = new Map(
		ids.map((id) => [id, commonSeries(returns.get(id)!, common)] as const),
	);
	const corr = ids.map((a) =>
		ids.map((b) => {
			if (a === b) return 1;
			const { r } = pearson(onCommon.get(a)!, onCommon.get(b)!);
			if (r === null) throw new Error(`no correlation for ${a} and ${b}`);
			return r;
		}),
	);
	const anchorDay = dayNumber(anchor);
	const sample = {
		from: isoFromDayNumber(anchorDay - 7 * (weeks - common[0]!)),
		to: isoFromDayNumber(
			anchorDay - 7 * (weeks - 1 - common[common.length - 1]!),
		),
		weeks,
		commonWeeks: common.length,
		seriesBasis: eligible
			.map((h) => ({
				id: h.id,
				basis: h.closeBasis ?? ("unspecified" as const),
			}))
			.sort((a, b) => a.id.localeCompare(b.id)),
	};
	const coverage = {
		analyzedCount: ids.length,
		totalCount: holdings.length,
		exclusions: exclusions.sort(
			(a, b) =>
				(holdings.find((h) => h.id === b.id)?.valueBase ?? 0) -
					(holdings.find((h) => h.id === a.id)?.valueBase ?? 0) ||
				a.id.localeCompare(b.id),
		),
	};
	if (!valuationComplete || covered < COVERED_VALUE_FLOOR * bookValue) {
		return {
			...noWeights,
			reading: {
				status: "partial",
				reason: "insufficient_valued_coverage",
				window,
				...sample,
				pairs: readPairs(ids, corr, common.length),
				weightedMeanCorrelation: null,
				largestGroupShare: null,
				coverage: {
					...coverage,
					coveredValueShare: valuationComplete ? covered / bookValue : null,
				},
			},
		};
	}
	const share = new Map(
		eligible.map((h) => [h.id, h.valueBase / bookValue] as const),
	);
	const clusters = averageLinkage(corr).map((c) => c.map((i) => ids[i]!));
	const groups: Group[] = clusters
		.filter((members) => members.length >= 2)
		.map((unordered) => {
			const members = [...unordered].sort(
				(a, b) => share.get(b)! - share.get(a)! || a.localeCompare(b),
			);
			const idx = members.map((m) => ids.indexOf(m));
			let sum = 0;
			let count = 0;
			for (let x = 0; x < idx.length; x++) {
				for (let y = x + 1; y < idx.length; y++) {
					sum += corr[idx[x]!]![idx[y]!]!;
					count++;
				}
			}
			return {
				id: groupId(members),
				members,
				valueShare: members.reduce((s, m) => s + share.get(m)!, 0),
				averageCorrelation: sum / count,
			};
		})
		.sort(
			(a, b) =>
				b.valueShare - a.valueShare ||
				a.members[0]!.localeCompare(b.members[0]!),
		);
	const book = blockSeries(ids, returns, share, common);
	const worst = book
		.map((value, i) => ({ value, i }))
		.sort((a, b) => a.value - b.value || a.i - b.i)
		.slice(0, WORST_WEEKS)
		.map((w) => w.i);
	const figures = readFigures({
		ids,
		corr,
		share,
		groups,
		commonWeeks: common.length,
		worstWeeksUp: new Map(
			ids.map(
				(id) =>
					[
						id,
						worst.filter((i) => (onCommon.get(id)![i] as number) > 0).length,
					] as const,
			),
		),
		worstWeeksCount: worst.length,
	});
	return {
		reading: {
			status: "available",
			window,
			...sample,
			coverage: { ...coverage, coveredValueShare: covered / bookValue },
			weightedMeanCorrelation: figures.weightedMeanCorrelation,
			largestGroupShare: groups[0]?.valueShare ?? null,
			order: figures.order,
			matrix: figures.matrix,
			groups,
			holdings: figures.holdings,
			pairs: figures.pairs,
			nearDuplicates: figures.nearDuplicates,
			changes: null,
		},
		returns,
		common,
		weights: share,
		need,
	};
}

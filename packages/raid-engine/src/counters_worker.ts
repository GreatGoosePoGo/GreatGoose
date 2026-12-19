/** Browser worker for simulation-backed counters against one raid boss. */
import {calculateRaidCounters, raidBossCatalog} from './raid_counters.js';
import {calculateCounterBreakdown} from './counter_breakdown.js';
import {
    DEFAULT_COUNTER_REJOIN_INPUT, parseRejoinTimeInput, setAutomaticRejoinTimeOverride,
} from './rejoin_time.js';
import {
    defaultBattleTimeForDifficulty, parseBattleTimeLimit, setAutomaticBattleTimeOverride,
} from './battle_time.js';
import {withCurrentCatalogOverrides} from './catalog_overrides.js';
import type {CalculatorEntry} from './types.js';

interface ShadowAvailability {
    form_ids: string[];
}

interface RankingCategories {
    legendary_dex_numbers: number[];
}

interface CounterData {
    catalog: CalculatorEntry[];
    shadowFormIds: Set<string>;
    legendaryDexNumbers: Set<number>;
}

let dataPromise: Promise<CounterData> | undefined;

function counterData(): Promise<CounterData> {
    return dataPromise ??= Promise.all([
        fetch(new URL('./calculator_data.json', import.meta.url)),
        fetch(new URL('./shadow_availability.json', import.meta.url)),
        fetch(new URL('./ranking_categories.json', import.meta.url)),
    ])
        .then(async ([catalogResponse, shadowResponse, categoryResponse]) => {
            if (!catalogResponse.ok || !shadowResponse.ok || !categoryResponse.ok) {
                throw new Error('Could not load Pokémon counter data.');
            }
            const catalog = await catalogResponse.json();
            const availability = await shadowResponse.json() as ShadowAvailability;
            const categories = await categoryResponse.json() as RankingCategories;
            if (!Array.isArray(catalog)
                || !Array.isArray(availability.form_ids)
                || !Array.isArray(categories.legendary_dex_numbers)) {
                throw new Error('Invalid Pokémon counter data.');
            }
            return {
                catalog: withCurrentCatalogOverrides(catalog),
                shadowFormIds: new Set(availability.form_ids),
                legendaryDexNumbers: new Set(categories.legendary_dex_numbers),
            };
        })
        .catch(error => {
            dataPromise = undefined;
            throw error;
        });
}

self.onmessage = async (event: MessageEvent) => {
    const {
        id, mode, bossFormId, raidDifficulty, includeMegas, includeShadows,
        includeLegendaries, includeUnreleased, megaLevel, level, friendshipMultiplier, weather,
        dodgeStrategy, playerStrategy, excludeLegacy,
        partyPowerPlayers, rejoinTime, battleTime,
        trialsPerBossMoveset, prefilterLimit,
        bossFastMoveId, bossChargedMoveId, pick,
    } = event.data ?? {};
    try {
        const {catalog, shadowFormIds, legendaryDexNumbers} = await counterData();
        if (mode === 'catalog') {
            self.postMessage({id, result: {bosses: raidBossCatalog(catalog, Boolean(includeUnreleased))}});
            return;
        }
        const resolvedRejoinTime = rejoinTime ?? DEFAULT_COUNTER_REJOIN_INPUT;
        setAutomaticRejoinTimeOverride(parseRejoinTimeInput(resolvedRejoinTime));
        const resolvedBattleTime = parseBattleTimeLimit(
            battleTime ?? defaultBattleTimeForDifficulty(raidDifficulty),
            raidDifficulty,
        );
        setAutomaticBattleTimeOverride(resolvedBattleTime);
        const settings = {
                bossFormId,
                raidDifficulty,
                includeMegas: includeMegas !== false,
                includeShadows: Boolean(includeShadows),
                includeUnreleased: Boolean(includeUnreleased),
                includeLegendaries: includeLegendaries !== false,
                megaLevel,
                level,
                friendshipMultiplier,
                weather: weather || null,
                dodgeStrategy,
                playerStrategy,
                excludeLegacy: Boolean(excludeLegacy),
                partyPowerPlayers,
                rejoinTime: resolvedRejoinTime,
                battleTime: resolvedBattleTime,
                trialsPerBossMoveset,
                prefilterLimit,
                bossFastMoveId,
                bossChargedMoveId,
        };
        if (mode === 'breakdown') {
            if (!pick || typeof pick !== 'object') throw new Error('Choose a counter for its breakdown.');
            self.postMessage({id, result: calculateCounterBreakdown(catalog, settings, pick, shadowFormIds, legendaryDexNumbers)});
            return;
        }
        if (mode !== 'counters') throw new Error('Unknown raid-counter worker request.');
        const result = calculateRaidCounters(
            catalog,
            settings,
            shadowFormIds,
            legendaryDexNumbers,
            (completed, total) => self.postMessage({id, progress: {completed, total}}),
        );
        self.postMessage({id, result});
    } catch (error) {
        self.postMessage({id, error: error instanceof Error ? error.message : String(error)});
    }
};

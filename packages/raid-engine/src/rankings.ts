import type {CalculatorEntry, CalculatorMove} from './types.js';
import {isFormReleased, isMoveReleased, isPlayerMoveAvailable} from './move_availability.js';
import {
    PARTY_POWER_PLAYERS, partyPowerThreshold, type PartyPowerPlayers,
} from './party_power.js';

export const RANKING_TYPES = [
    'normal', 'fire', 'water', 'electric', 'grass', 'ice', 'fighting',
    'poison', 'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost',
    'dragon', 'dark', 'steel', 'fairy',
] as const;

export type RankingType = typeof RANKING_TYPES[number];

export const BOSS_MOVE_TYPES = ['typeless', ...RANKING_TYPES] as const;
export type BossMoveType = typeof BOSS_MOVE_TYPES[number];

export const BOSS_ATTACK_LEVELS = ['low', 'medium', 'high'] as const;
export type BossAttackLevel = typeof BOSS_ATTACK_LEVELS[number];

export const MEGA_LEVELS = [1, 2, 3, 4] as const;
export type MegaLevel = typeof MEGA_LEVELS[number];

export const RANKING_LEVELS = [20, 25, 30, 35, 40, 45, 50] as const;
export type RankingLevel = typeof RANKING_LEVELS[number];

/**
 * Mega forms with released or announced Super Max eligibility and a known
 * additional charged move. The catalog can specify a future release date.
 */
export const RELEASED_MEGA_PLUS_FORM_IDS: ReadonlySet<string> = new Set([
    'BEEDRILL_MEGA',
    'RAICHU_MEGA_X',
    'RAICHU_MEGA_Y',
    'VICTREEBEL_MEGA',
    'STARMIE_MEGA',
    'DRAGONITE_MEGA',
    'MEWTWO_MEGA_X',
    'MEWTWO_MEGA_Y',
    'HOUNDOOM_MEGA',
    'SKARMORY_MEGA',
    'CHESNAUGHT_MEGA',
    'DELPHOX_MEGA',
    'GRENINJA_MEGA',
    'MALAMAR_MEGA',
    'FALINKS_MEGA',
    'MANECTRIC_MEGA',
    'SABLEYE_MEGA',
    'GLALIE_MEGA',
    'FROSLASS_MEGA',
]);

export interface RankingSettings {
    attackType: RankingType | null;
    secondaryType?: RankingType | null;
    mode?: 'attack' | 'anti';
    level?: RankingLevel;
    partyPowerPlayers?: PartyPowerPlayers;
    partySize?: number;
    relobbySeconds?: number;
    includeMegas?: boolean;
    includeShadows?: boolean;
    includeUnreleased?: boolean;
    includeLegendaries?: boolean;
    excludeLegacy?: boolean;
    splitLegacy?: boolean;
    bossAttack?: BossAttackLevel;
    bossMoveType?: BossMoveType;
    megaLevel?: MegaLevel;
}

export interface RankingRow {
    formId: string;
    dexNumber: number;
    name: string;
    pokemonTypes: string[];
    fastMove: string;
    fastMoveType: string;
    chargedMove: string;
    chargedMoveType: string;
    chargedEnergy: number;
    eliteFast: boolean;
    eliteCharged: boolean;
    mega: boolean;
    shadow: boolean;
    legendary: boolean;
    idealDps: number;
    simpleDps: number;
    effectiveDps: number;
    belowCutoff?: boolean;
}

export interface RankingPokemonSelection {
    formId: string;
    shadow: boolean;
}

export interface RankingResult {
    attackType: RankingType | null;
    secondaryType: RankingType | null;
    mode: 'attack' | 'anti';
    level: RankingLevel;
    partyPowerPlayers: PartyPowerPlayers;
    partySize: number;
    relobbySeconds: number;
    includeMegas: boolean;
    includeShadows: boolean;
    includeLegendaries: boolean;
    excludeLegacy: boolean;
    splitLegacy: boolean;
    bossAttack: BossAttackLevel;
    bossMoveType: BossMoveType;
    megaLevel: MegaLevel;
    candidateMovesets: number;
    excludedLowQuality: number;
    megaRows: number;
    shadowRows: number;
    legendaryRows: number;
    rows: RankingRow[];
    assumptions: {
        attackIV: 15;
        defenseIV: 15;
        staminaIV: 15;
        pulseSecondsMin: number;
        pulseSecondsMax: number;
        pulseScheduleCount: number;
        continuationSamples: number;
        minimumChargedProbability: number;
        switchSeconds: number;
        relobbySeconds: number;
        partySize: number;
        partyPowerPlayers: PartyPowerPlayers;
        partyPowerFastMoveThreshold: number;
        targetDefenses: number[];
        bossAttackCoefficient: number;
        shadowOutgoingMultiplier: number;
        shadowIncomingMultiplier: number;
        megaPlusPowerMultiplier: number;
        superMaxLevelBoost: number;
    };
}

interface MoveDamage {
    move: CalculatorMove;
    damage: number;
    energy: number;
    duration: number;
}

interface Appearance {
    fastMoves: number;
    chargedMoves: number;
    poweredChargedMoves: number;
    fieldTime: number;
}

interface ExpectedAppearance extends Appearance {
    firstChargedProbability: number;
}

interface EffectiveStats {
    attack: number;
    defense: number;
    hp: number;
}

interface Pulse {
    index: number;
    time: number;
    damage: number;
}

const CPM_BY_LEVEL: Readonly<Record<RankingLevel, number>> = {
    20: 0.59740001,
    25: 0.667934,
    30: 0.7317,
    35: 0.76156384,
    40: 0.79030001,
    45: 0.81529999,
    50: 0.84029999,
};
const SUPER_MAX_CPM_BY_LEVEL: Readonly<Record<RankingLevel, number>> = {
    20: 0.64065295,
    25: 0.69414365,
    30: 0.74766582,
    35: 0.77492635,
    40: 0.8003,
    45: 0.82529999,
    50: 0.84029999,
};
const ATTACK_IV = 15 as const;
const DEFENSE_IV = 15 as const;
const STAMINA_IV = 15 as const;
const STAB = 1.2;
const SUPER_EFFECTIVE = 1.6;

// V1 neutral-ranking assumptions. Keep these together so later experiments
// change the model rather than scattering unexplained constants through it.
const TARGET_DEFENSES = [160, 180, 200, 220, 240] as const;
const PULSE_SECONDS_MIN = 3;
const PULSE_SECONDS_MAX = 4;
const PULSE_SCHEDULE_COUNT = 32;
const CONTINUATION_SAMPLES = 32;
const MINIMUM_CHARGED_PROBABILITY = 0.10;
const BOSS_ATTACK_COEFFICIENTS: Readonly<Record<BossAttackLevel, number>> = {
    low: 675,
    medium: 900,
    high: 1125,
};
const SWITCH_SECONDS = 1;
const DEFAULT_RELOBBY_SECONDS = 10;
const DEFAULT_PARTY_SIZE = 6;
const SHADOW_OUTGOING_MULTIPLIER = 1.2;
const SHADOW_INCOMING_MULTIPLIER = 1.2;
const EPSILON = 1e-9;

const TYPE_RELATIONSHIPS: Readonly<Record<RankingType, {
    superEffective: ReadonlySet<string>;
    resisted: ReadonlySet<string>;
    immune: ReadonlySet<string>;
}>> = {
    normal: {superEffective: new Set(), resisted: new Set(['rock', 'steel']), immune: new Set(['ghost'])},
    fire: {superEffective: new Set(['grass', 'ice', 'bug', 'steel']), resisted: new Set(['fire', 'water', 'rock', 'dragon']), immune: new Set()},
    water: {superEffective: new Set(['fire', 'ground', 'rock']), resisted: new Set(['water', 'grass', 'dragon']), immune: new Set()},
    electric: {superEffective: new Set(['water', 'flying']), resisted: new Set(['electric', 'grass', 'dragon']), immune: new Set(['ground'])},
    grass: {superEffective: new Set(['water', 'ground', 'rock']), resisted: new Set(['fire', 'grass', 'poison', 'flying', 'bug', 'dragon', 'steel']), immune: new Set()},
    ice: {superEffective: new Set(['grass', 'ground', 'flying', 'dragon']), resisted: new Set(['fire', 'water', 'ice', 'steel']), immune: new Set()},
    fighting: {superEffective: new Set(['normal', 'ice', 'rock', 'dark', 'steel']), resisted: new Set(['poison', 'flying', 'psychic', 'bug', 'fairy']), immune: new Set(['ghost'])},
    poison: {superEffective: new Set(['grass', 'fairy']), resisted: new Set(['poison', 'ground', 'rock', 'ghost']), immune: new Set(['steel'])},
    ground: {superEffective: new Set(['fire', 'electric', 'poison', 'rock', 'steel']), resisted: new Set(['grass', 'bug']), immune: new Set(['flying'])},
    flying: {superEffective: new Set(['grass', 'fighting', 'bug']), resisted: new Set(['electric', 'rock', 'steel']), immune: new Set()},
    psychic: {superEffective: new Set(['fighting', 'poison']), resisted: new Set(['psychic', 'steel']), immune: new Set(['dark'])},
    bug: {superEffective: new Set(['grass', 'psychic', 'dark']), resisted: new Set(['fire', 'fighting', 'poison', 'flying', 'ghost', 'steel', 'fairy']), immune: new Set()},
    rock: {superEffective: new Set(['fire', 'ice', 'flying', 'bug']), resisted: new Set(['fighting', 'ground', 'steel']), immune: new Set()},
    ghost: {superEffective: new Set(['psychic', 'ghost']), resisted: new Set(['dark']), immune: new Set(['normal'])},
    dragon: {superEffective: new Set(['dragon']), resisted: new Set(['steel']), immune: new Set(['fairy'])},
    dark: {superEffective: new Set(['psychic', 'ghost']), resisted: new Set(['fighting', 'dark', 'fairy']), immune: new Set()},
    steel: {superEffective: new Set(['ice', 'rock', 'fairy']), resisted: new Set(['fire', 'water', 'electric', 'steel']), immune: new Set()},
    fairy: {superEffective: new Set(['fighting', 'dragon', 'dark']), resisted: new Set(['fire', 'poison', 'steel']), immune: new Set()},
};

// These are duplicate Game Master templates used for Shadow encounters, not
// separate species. Their ordinary forms receive the Shadow variant instead.
const INTERNAL_SHADOW_FORM_IDS = new Set([
    'RAIKOU_S', 'ENTEI_S', 'SUICUNE_S', 'LUGIA_S',
    'HO_OH_S', 'LATIAS_S', 'LATIOS_S',
]);

function normalizeType(value: string): string {
    return value.trim().toLowerCase();
}

function bossMoveEffectiveness(moveType: BossMoveType, defenderTypes: readonly string[]): number {
    if (moveType === 'typeless') return 1;
    const relationships = TYPE_RELATIONSHIPS[moveType];
    return defenderTypes.reduce((multiplier, defenderType) => {
        const normalized = normalizeType(defenderType);
        if (relationships.immune.has(normalized)) return multiplier * 0.390625;
        if (relationships.superEffective.has(normalized)) return multiplier * 1.6;
        if (relationships.resisted.has(normalized)) return multiplier * 0.625;
        return multiplier;
    }, 1);
}

function isMegaOrPrimal(entry: CalculatorEntry): boolean {
    const parts = entry.form_id.toUpperCase().split('_');
    return parts.includes('MEGA') || parts.includes('PRIMAL');
}

function uniqueMoves(moves: CalculatorMove[]): CalculatorMove[] {
    const result = new Map<string, CalculatorMove>();
    for (const move of moves) {
        const key = move.id || `${move.name}:${move.type}:${move.energy}`;
        if (!result.has(key)) result.set(key, move);
    }
    return [...result.values()];
}

function playerFastMoves(entry: CalculatorEntry, shadow: boolean, excludeLegacy: boolean, includeUnreleased: boolean): CalculatorMove[] {
    return uniqueMoves([
        ...entry.fast_moves,
        ...(entry.exclusive_fast_moves ?? []),
    ]).filter(move => isPlayerMoveAvailable(move, {shadow, excludeLegacy, includeUnreleased}));
}

function playerChargedMoves(entry: CalculatorEntry, shadow: boolean, excludeLegacy: boolean, includeUnreleased: boolean): CalculatorMove[] {
    return uniqueMoves([
        ...entry.charged_moves,
        ...(entry.exclusive_charged_moves ?? []),
        ...(RELEASED_MEGA_PLUS_FORM_IDS.has(entry.form_id)
            ? entry.mega_charged_moves ?? [] : []),
    ]).filter(move => isPlayerMoveAvailable(move, {shadow, excludeLegacy, includeUnreleased}));
}

function effectiveStats(entry: CalculatorEntry, level: RankingLevel, megaLevel: MegaLevel, includeUnreleased: boolean): EffectiveStats {
    const cpm = megaLevel === 4 && RELEASED_MEGA_PLUS_FORM_IDS.has(entry.form_id)
        && (includeUnreleased || entry.mega_charged_moves?.some(isMoveReleased))
        ? SUPER_MAX_CPM_BY_LEVEL[level] : CPM_BY_LEVEL[level];
    return {
        attack: (entry.stats.attack + ATTACK_IV) * cpm,
        defense: (entry.stats.defense + DEFENSE_IV) * cpm,
        hp: Math.max(10, Math.floor((entry.stats.stamina + STAMINA_IV) * cpm)),
    };
}

function movePower(move: CalculatorMove, megaLevel: MegaLevel): number {
    if (!move.plus_powers) return move.power;
    const power = move.plus_powers[megaLevel - 1];
    if (!Number.isFinite(power) || power <= 0) {
        throw new Error(`Invalid Mega Level ${megaLevel} power for ${move.name}.`);
    }
    return power;
}

function displayedMoveName(move: CalculatorMove, megaLevel: MegaLevel): string {
    if (!move.plus_powers) return move.name;
    return `${move.name.replace(/\++$/, '')}${'+'.repeat(megaLevel)}`;
}

function moveDamage(
    entry: CalculatorEntry,
    move: CalculatorMove,
    attackType: RankingType | null,
    shadow: boolean,
    targetDefense: number,
    attack: number,
    megaLevel: MegaLevel,
    mode: 'attack' | 'anti' = 'attack',
    defenderTypes: readonly string[] = [],
): number {
    let moveType = normalizeType(move.type);
    // In an ideal type ranking, Hidden Power is the selected legal type. It can
    // never be Normal or Fairy in Pokémon GO.
    if (mode === 'attack' && attackType && move.id === 'HIDDEN_POWER_FAST' && attackType !== 'normal' && attackType !== 'fairy') {
        moveType = attackType;
    }
    const stab = entry.types.some(type => normalizeType(type) === moveType) ? STAB : 1;
    const effectiveness = mode === 'anti'
        ? bossMoveEffectiveness(moveType as RankingType, defenderTypes)
        : moveType === attackType ? SUPER_EFFECTIVE : 1;
    const shadowMultiplier = shadow ? SHADOW_OUTGOING_MULTIPLIER : 1;
    return Math.floor(
        0.5 * movePower(move, megaLevel) * attack / targetDefense
        * stab * effectiveness * shadowMultiplier,
    ) + 1;
}

function preparedMove(
    entry: CalculatorEntry,
    move: CalculatorMove,
    attackType: RankingType | null,
    shadow: boolean,
    targetDefense: number,
    attack: number,
    megaLevel: MegaLevel,
    mode: 'attack' | 'anti' = 'attack',
    defenderTypes: readonly string[] = [],
): MoveDamage {
    return {
        move,
        damage: moveDamage(entry, move, attackType, shadow, targetDefense, attack, megaLevel, mode, defenderTypes),
        energy: Math.abs(move.energy),
        duration: move.duration_ms / 1000,
    };
}

/** Exact steady-state fast/charged cycle DPS with no incoming damage. */
function simpleCycleDps(fast: MoveDamage, charged: MoveDamage, partyPowerFastMoveThreshold: number): number {
    let energy = 0;
    let damage = 0;
    let time = 0;
    let partyPowerProgress = 0;
    let partyPowerActive = false;
    const firstSeen = new Map<string, {damage: number; time: number}>();

    for (let steps = 0; steps < 1000; steps += 1) {
        const key = `${energy}:${partyPowerProgress}:${Number(partyPowerActive)}`;
        const seen = firstSeen.get(key);
        if (seen) return (damage - seen.damage) / (time - seen.time);
        firstSeen.set(key, {damage, time});

        if (energy >= charged.energy) {
            energy -= charged.energy;
            damage += charged.damage * (partyPowerActive ? 2 : 1);
            time += charged.duration;
            partyPowerActive = false;
            if (partyPowerFastMoveThreshold > 0
                && partyPowerProgress >= partyPowerFastMoveThreshold) {
                partyPowerActive = true;
                partyPowerProgress = 0;
            }
        } else {
            energy = Math.min(100, energy + fast.energy);
            damage += fast.damage;
            time += fast.duration;
            if (partyPowerFastMoveThreshold > 0) {
                partyPowerProgress = Math.min(
                    partyPowerFastMoveThreshold,
                    partyPowerProgress + 1,
                );
                if (!partyPowerActive && partyPowerProgress >= partyPowerFastMoveThreshold) {
                    partyPowerActive = true;
                    partyPowerProgress = 0;
                }
            }
        }
    }
    throw new Error('Simple cycle did not repeat.');
}

function unitRandom(seed: number, index: number, stream: number): number {
    let value = seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(stream + 1, 0x85ebca6b);
    value ^= value >>> 16;
    value = Math.imul(value, 0x7feb352d);
    value ^= value >>> 15;
    value = Math.imul(value, 0x846ca68b);
    value ^= value >>> 16;
    return (value >>> 0) / 0x100000000;
}

function pulseInterval(seed: number, index: number): number {
    return PULSE_SECONDS_MIN
        + (PULSE_SECONDS_MAX - PULSE_SECONDS_MIN) * unitRandom(seed, index, 0);
}

function pulseDamage(
    seed: number,
    index: number,
    interval: number,
    stats: EffectiveStats,
    bossAttackCoefficient: number,
    shadow: boolean,
): number {
    // Pulse size varies around the selected smoothed boss Attack while keeping
    // the average pressure unchanged. Probabilistic integer rounding avoids a
    // new synthetic breakpoint in the incoming damage model.
    const sizeMultiplier = 0.7 + 0.6 * unitRandom(seed, index, 1);
    const raw = interval * bossAttackCoefficient / stats.defense
        * sizeMultiplier * (shadow ? SHADOW_INCOMING_MULTIPLIER : 1);
    const lower = Math.floor(raw);
    return Math.max(1, lower + (unitRandom(seed, index, 2) < raw - lower ? 1 : 0));
}

function firstPulse(
    seed: number,
    stats: EffectiveStats,
    bossAttackCoefficient: number,
    shadow: boolean,
): Pulse {
    const interval = pulseInterval(seed, 0);
    return {
        index: 0,
        time: interval * unitRandom(seed, 0, 3),
        damage: pulseDamage(seed, 0, interval, stats, bossAttackCoefficient, shadow),
    };
}

function followingPulse(
    pulse: Pulse,
    seed: number,
    stats: EffectiveStats,
    bossAttackCoefficient: number,
    shadow: boolean,
): Pulse {
    const index = pulse.index + 1;
    const interval = pulseInterval(seed, index);
    return {
        index,
        time: pulse.time + interval,
        damage: pulseDamage(seed, index, interval, stats, bossAttackCoefficient, shadow),
    };
}

function canReachNextCharged(
    stats: EffectiveStats,
    startingHp: number,
    startingEnergy: number,
    fast: MoveDamage,
    charged: MoveDamage,
    shadow: boolean,
    bossAttackCoefficient: number,
    seed: number,
): boolean {
    let hp = startingHp;
    let energy = startingEnergy;
    let time = 0;
    let pulse = firstPulse(seed, stats, bossAttackCoefficient, shadow);

    for (let actions = 0; actions < 1000 && hp > 0; actions += 1) {
        const selected = energy >= charged.energy ? charged : fast;
        if (selected === charged) energy -= charged.energy;
        const actionEnd = time + selected.duration;

        while (pulse.time < actionEnd - EPSILON) {
            hp -= pulse.damage;
            if (hp <= 0) return false;
            energy = Math.min(100, energy + Math.floor(pulse.damage / 2));
            pulse = followingPulse(pulse, seed, stats, bossAttackCoefficient, shadow);
        }

        time = actionEnd;
        if (selected === charged) return true;
        energy = Math.min(100, energy + fast.energy);

        // As in the raid engine, an attack landing at the same instant as a
        // lethal pulse lands first. A fast move still gains its energy first.
        while (Math.abs(pulse.time - time) <= EPSILON) {
            hp -= pulse.damage;
            if (hp <= 0) return false;
            energy = Math.min(100, energy + Math.floor(pulse.damage / 2));
            pulse = followingPulse(pulse, seed, stats, bossAttackCoefficient, shadow);
        }
    }
    return false;
}

function nextChargedProbability(
    stats: EffectiveStats,
    hp: number,
    energy: number,
    fast: MoveDamage,
    charged: MoveDamage,
    shadow: boolean,
    bossAttackCoefficient: number,
    decisionIndex: number,
    cache: Map<string, number>,
): number {
    const key = `${hp}:${energy}:${decisionIndex}`;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    let successes = 0;
    for (let sample = 0; sample < CONTINUATION_SAMPLES; sample += 1) {
        const seed = 1000003 + decisionIndex * 1009 + sample * 7919;
        if (canReachNextCharged(
            stats, hp, energy, fast, charged, shadow, bossAttackCoefficient, seed,
        )) successes += 1;
    }
    const probability = successes / CONTINUATION_SAMPLES;
    cache.set(key, probability);
    return probability;
}

function appearanceScenario(
    stats: EffectiveStats,
    fast: MoveDamage,
    charged: MoveDamage,
    shadow: boolean,
    bossAttackCoefficient: number,
    seed: number,
    continuationCache: Map<string, number>,
    partyPowerFastMoveThreshold: number,
): Appearance {
    let hp = stats.hp;
    let energy = 0;
    let time = 0;
    let fastMoves = 0;
    let chargedMoves = 0;
    let poweredChargedMoves = 0;
    let partyPowerProgress = 0;
    let partyPowerActive = false;
    let pulse = firstPulse(seed, stats, bossAttackCoefficient, shadow);

    for (let actions = 0; actions < 10000 && hp > 0; actions += 1) {
        const selected = energy >= charged.energy ? charged : fast;
        if (selected === charged) energy -= charged.energy;
        const actionEnd = time + selected.duration;

        while (pulse.time < actionEnd - EPSILON) {
            hp -= pulse.damage;
            if (hp <= 0) return {fastMoves, chargedMoves, poweredChargedMoves, fieldTime: pulse.time};
            energy = Math.min(100, energy + Math.floor(pulse.damage / 2));
            pulse = followingPulse(pulse, seed, stats, bossAttackCoefficient, shadow);
        }

        time = actionEnd;
        if (selected === fast) {
            fastMoves += 1;
            energy = Math.min(100, energy + fast.energy);
            if (partyPowerFastMoveThreshold > 0) {
                partyPowerProgress = Math.min(
                    partyPowerFastMoveThreshold,
                    partyPowerProgress + 1,
                );
                if (!partyPowerActive && partyPowerProgress >= partyPowerFastMoveThreshold) {
                    partyPowerActive = true;
                    partyPowerProgress = 0;
                }
            }
        } else {
            chargedMoves += 1;
            if (partyPowerActive) poweredChargedMoves += 1;
            partyPowerActive = false;
            if (partyPowerFastMoveThreshold > 0
                && partyPowerProgress >= partyPowerFastMoveThreshold) {
                partyPowerActive = true;
                partyPowerProgress = 0;
            }
        }

        while (Math.abs(pulse.time - time) <= EPSILON) {
            hp -= pulse.damage;
            if (hp <= 0) return {fastMoves, chargedMoves, poweredChargedMoves, fieldTime: time};
            energy = Math.min(100, energy + Math.floor(pulse.damage / 2));
            pulse = followingPulse(pulse, seed, stats, bossAttackCoefficient, shadow);
        }

        if (selected === charged) {
            const probability = nextChargedProbability(
                stats,
                hp,
                energy,
                fast,
                charged,
                shadow,
                bossAttackCoefficient,
                chargedMoves,
                continuationCache,
            );
            if (probability + EPSILON < MINIMUM_CHARGED_PROBABILITY) {
                return {fastMoves, chargedMoves, poweredChargedMoves, fieldTime: time};
            }
        }
    }
    return {fastMoves, chargedMoves, poweredChargedMoves, fieldTime: time};
}

function expectedAppearance(
    stats: EffectiveStats,
    fast: MoveDamage,
    charged: MoveDamage,
    shadow: boolean,
    bossAttackCoefficient: number,
    partyPowerFastMoveThreshold: number,
): ExpectedAppearance {
    const continuationCache = new Map<string, number>();
    let fastMoves = 0;
    let chargedMoves = 0;
    let poweredChargedMoves = 0;
    let fieldTime = 0;
    let firstChargedSuccesses = 0;
    for (let scenario = 0; scenario < PULSE_SCHEDULE_COUNT; scenario += 1) {
        const appearance = appearanceScenario(
            stats,
            fast,
            charged,
            shadow,
            bossAttackCoefficient,
            4099 + scenario * 65537,
            continuationCache,
            partyPowerFastMoveThreshold,
        );
        fastMoves += appearance.fastMoves;
        chargedMoves += appearance.chargedMoves;
        poweredChargedMoves += appearance.poweredChargedMoves;
        fieldTime += appearance.fieldTime;
        if (appearance.chargedMoves > 0) firstChargedSuccesses += 1;
    }
    return {
        fastMoves: fastMoves / PULSE_SCHEDULE_COUNT,
        chargedMoves: chargedMoves / PULSE_SCHEDULE_COUNT,
        poweredChargedMoves: poweredChargedMoves / PULSE_SCHEDULE_COUNT,
        fieldTime: fieldTime / PULSE_SCHEDULE_COUNT,
        firstChargedProbability: firstChargedSuccesses / PULSE_SCHEDULE_COUNT,
    };
}

function mean(values: readonly number[]): number {
    return values.reduce((total, value) => total + value, 0) / values.length;
}

function effectiveDps(
    damage: number,
    appearance: Appearance,
    partySize: number,
    relobbySeconds: number,
): number {
    const totalDamage = partySize * damage;
    const activeTime = partySize * appearance.fieldTime;
    const transitionTime = (partySize - 1) * SWITCH_SECONDS + relobbySeconds;
    return totalDamage / (activeTime + transitionTime);
}

function isBetter(left: RankingRow, right: RankingRow): boolean {
    return left.idealDps > right.idealDps + EPSILON
        || (Math.abs(left.idealDps - right.idealDps) <= EPSILON
            && (left.effectiveDps > right.effectiveDps + EPSILON
                || (Math.abs(left.effectiveDps - right.effectiveDps) <= EPSILON
                    && left.simpleDps > right.simpleDps)));
}

export function calculateRankings(
    catalog: CalculatorEntry[],
    settings: RankingSettings,
    shadowFormIds: ReadonlySet<string> = new Set<string>(),
    legendaryDexNumbers: ReadonlySet<number> = new Set<number>(),
): RankingResult {
    return calculateRows(catalog, settings, shadowFormIds, legendaryDexNumbers);
}

/** All obtainable movesets for one form, using the rankings' damage model. */
export function calculatePokemonMovesets(
    catalog: CalculatorEntry[],
    settings: RankingSettings,
    selection: RankingPokemonSelection,
    shadowFormIds: ReadonlySet<string> = new Set<string>(),
    legendaryDexNumbers: ReadonlySet<number> = new Set<number>(),
): RankingResult {
    const entry = catalog.find(entry => entry.form_id === selection.formId
        && (settings.includeUnreleased || isFormReleased(entry)));
    if (!entry) throw new Error('This Pokémon form is unavailable.');
    if (selection.shadow && !shadowFormIds.has(selection.formId)) {
        throw new Error('This Shadow form is unavailable.');
    }
    return calculateRows([entry], settings, shadowFormIds, legendaryDexNumbers, selection);
}

function calculateRows(
    catalog: CalculatorEntry[],
    settings: RankingSettings,
    shadowFormIds: ReadonlySet<string>,
    legendaryDexNumbers: ReadonlySet<number>,
    selection?: RankingPokemonSelection,
): RankingResult {
    const mode = settings.mode ?? 'attack';
    if (mode !== 'attack' && mode !== 'anti') throw new Error(`Unknown ranking mode: ${mode}`);
    const attackType = settings.attackType === null ? null : normalizeType(settings.attackType) as RankingType;
    if (attackType === null ? mode !== 'anti' : !RANKING_TYPES.includes(attackType)) {
        throw new Error(`Unknown ranking type: ${settings.attackType}`);
    }
    const requestedSecondaryType = settings.secondaryType == null
        ? null : normalizeType(settings.secondaryType) as RankingType;
    if (requestedSecondaryType !== null && !RANKING_TYPES.includes(requestedSecondaryType)) {
        throw new Error(`Unknown secondary defending type: ${settings.secondaryType}`);
    }
    const secondaryType = mode === 'anti' && requestedSecondaryType !== attackType
        ? requestedSecondaryType : null;
    const defenderTypes = [attackType, secondaryType].filter((type): type is RankingType => type !== null);
    const level = settings.level ?? 40;
    if (!RANKING_LEVELS.includes(level)) {
        throw new Error(`Ranking level must be 20 through 50 in increments of 5: ${level}`);
    }
    const partyPowerPlayers = settings.partyPowerPlayers ?? 1;
    if (!PARTY_POWER_PLAYERS.includes(partyPowerPlayers)) {
        throw new Error(`Party Power players must be 1 through 4: ${partyPowerPlayers}`);
    }
    const partyPowerFastMoveThreshold = partyPowerThreshold(partyPowerPlayers);
    const partySize = settings.partySize ?? DEFAULT_PARTY_SIZE;
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > 6) {
        throw new Error(`Party size must be an integer from 1 through 6: ${partySize}`);
    }
    const relobbySeconds = settings.relobbySeconds ?? DEFAULT_RELOBBY_SECONDS;
    if (!Number.isFinite(relobbySeconds) || relobbySeconds < 0
        || Math.abs(relobbySeconds * 2 - Math.round(relobbySeconds * 2)) > EPSILON) {
        throw new Error(`Relobby time must be a non-negative multiple of 0.5 seconds: ${relobbySeconds}`);
    }
    const bossAttack = settings.bossAttack ?? 'medium';
    if (!BOSS_ATTACK_LEVELS.includes(bossAttack)) throw new Error(`Unknown boss Attack setting: ${bossAttack}`);
    const bossMoveType = settings.bossMoveType ?? 'typeless';
    if (!BOSS_MOVE_TYPES.includes(bossMoveType)) throw new Error(`Unknown boss move type: ${settings.bossMoveType}`);
    const megaLevel = settings.megaLevel ?? 1;
    if (!MEGA_LEVELS.includes(megaLevel)) throw new Error(`Unknown Mega Level: ${settings.megaLevel}`);
    const bossAttackCoefficient = BOSS_ATTACK_COEFFICIENTS[bossAttack];
    const includeMegas = settings.includeMegas !== false;
    const includeShadows = Boolean(settings.includeShadows);
    const includeUnreleased = Boolean(settings.includeUnreleased);
    const includeLegendaries = settings.includeLegendaries !== false;
    const excludeLegacy = Boolean(settings.excludeLegacy);
    const splitLegacy = Boolean(settings.splitLegacy);

    const bestByForm = new Map<string, RankingRow>();
    const allMovesets: RankingRow[] = [];
    let candidateMovesets = 0;
    let excludedLowQuality = 0;

    for (const entry of catalog) {
        if (!entry?.stats || !Array.isArray(entry.fast_moves) || !Array.isArray(entry.charged_moves)) continue;
        if (!includeUnreleased && !isFormReleased(entry)) continue;
        if (INTERNAL_SHADOW_FORM_IDS.has(entry.form_id)) continue;
        const mega = isMegaOrPrimal(entry);
        const legendary = legendaryDexNumbers.has(entry.dex_number);
        if (!includeMegas && mega) continue;
        if (!includeLegendaries && legendary) continue;
        const shadowStates = selection ? [selection.shadow] : includeShadows && shadowFormIds.has(entry.form_id)
            ? [false, true] : [false];
        const stats = effectiveStats(entry, level, megaLevel, includeUnreleased);
        const typedBossAttackCoefficient = bossAttackCoefficient
            * bossMoveEffectiveness(bossMoveType, entry.types);
        for (const shadow of shadowStates) {
            const chargedMoves = playerChargedMoves(entry, shadow, excludeLegacy, includeUnreleased)
                .filter(move => (selection || mode === 'anti' || normalizeType(move.type) === attackType) && move.energy < 0);
            const fastMoves = playerFastMoves(entry, shadow, excludeLegacy, includeUnreleased)
                .filter(move => move.energy > 0)
                .flatMap(move => selection && move.id === 'HIDDEN_POWER_FAST'
                    // An explicit type must bypass the ranking's ideal Hidden Power type selection.
                    ? RANKING_TYPES.filter(type => type !== 'normal' && type !== 'fairy').map(type => ({
                        ...move, id: `${move.id}:${type}`, type,
                        name: `Hidden Power (${type.charAt(0).toUpperCase() + type.slice(1)})`,
                    })) : [move]);
            for (const candidateFast of fastMoves) {
                // Hidden Power's timing/energy are type-independent. The legal type
                // with greatest STAB × effectiveness dominates for every DPS metric.
                let fastMove = candidateFast;
                if (mode === 'anti' && candidateFast.id === 'HIDDEN_POWER_FAST') {
                    const score = (type: RankingType) => bossMoveEffectiveness(type, defenderTypes)
                        * (entry.types.some(t => normalizeType(t) === type) ? STAB : 1);
                    const type = RANKING_TYPES.filter(t => t !== 'normal' && t !== 'fairy')
                        .sort((a, b) => score(b) - score(a))[0];
                    fastMove = {...candidateFast, type, name: `Hidden Power (${type.charAt(0).toUpperCase() + type.slice(1)})`};
                }
                for (const chargedMove of chargedMoves) {
                    candidateMovesets += 1;
                    const timingFast = preparedMove(
                        entry, fastMove, attackType, shadow, TARGET_DEFENSES[0], stats.attack, megaLevel, mode, defenderTypes,
                    );
                    const timingCharged = preparedMove(
                        entry, chargedMove, attackType, shadow, TARGET_DEFENSES[0], stats.attack, megaLevel, mode, defenderTypes,
                    );
                    const appearance = expectedAppearance(
                        stats,
                        timingFast,
                        timingCharged,
                        shadow,
                        typedBossAttackCoefficient,
                        partyPowerFastMoveThreshold,
                    );
                    if (appearance.firstChargedProbability + EPSILON < MINIMUM_CHARGED_PROBABILITY) {
                        excludedLowQuality += 1;
                        if (!selection) continue;
                    }
                    const damageModels = TARGET_DEFENSES.map(targetDefense => ({
                        fast: preparedMove(
                            entry, fastMove, attackType, shadow, targetDefense, stats.attack, megaLevel, mode, defenderTypes,
                        ),
                        charged: preparedMove(
                            entry, chargedMove, attackType, shadow, targetDefense, stats.attack, megaLevel, mode, defenderTypes,
                        ),
                    }));
                    const appearanceDamage = mean(damageModels.map(({fast, charged}) =>
                        appearance.fastMoves * fast.damage
                        + (appearance.chargedMoves + appearance.poweredChargedMoves) * charged.damage));
                    const row: RankingRow = {
                        formId: entry.form_id,
                        dexNumber: entry.dex_number,
                        name: entry.name,
                        pokemonTypes: entry.types,
                        fastMove: fastMove.name,
                        fastMoveType: mode === 'attack' && attackType && fastMove.id === 'HIDDEN_POWER_FAST'
                            && attackType !== 'normal' && attackType !== 'fairy'
                            ? attackType : normalizeType(fastMove.type),
                        chargedMove: displayedMoveName(chargedMove, megaLevel),
                        chargedMoveType: normalizeType(chargedMove.type),
                        chargedEnergy: Math.abs(chargedMove.energy),
                        eliteFast: Boolean(fastMove.elite || fastMove.glitch_legacy),
                        eliteCharged: Boolean(chargedMove.elite || chargedMove.glitch_legacy),
                        mega,
                        shadow,
                        legendary,
                        idealDps: appearanceDamage / appearance.fieldTime,
                        simpleDps: mean(damageModels.map(({fast, charged}) =>
                            simpleCycleDps(fast, charged, partyPowerFastMoveThreshold))),
                        effectiveDps: effectiveDps(
                            appearanceDamage, appearance, partySize, relobbySeconds,
                        ),
                    };
                    if (selection) {
                        row.belowCutoff = appearance.firstChargedProbability + EPSILON < MINIMUM_CHARGED_PROBABILITY;
                        allMovesets.push(row);
                        continue;
                    }
                    const legacyVariant = splitLegacy
                        ? `:${row.eliteFast || row.eliteCharged ? 'legacy' : 'non-legacy'}` : '';
                    const key = `${entry.form_id}:${shadow ? 'shadow' : 'normal'}${legacyVariant}`;
                    const previous = bestByForm.get(key);
                    if (!previous || isBetter(row, previous)) bestByForm.set(key, row);
                }
            }
        }
    }

    const rows = (selection ? allMovesets : [...bestByForm.values()]).sort((a, b) =>
        b.idealDps - a.idealDps
        || b.effectiveDps - a.effectiveDps
        || b.simpleDps - a.simpleDps
        || a.dexNumber - b.dexNumber
        || a.name.localeCompare(b.name));

    return {
        attackType,
        secondaryType,
        mode,
        level,
        partyPowerPlayers,
        partySize,
        relobbySeconds,
        includeMegas,
        includeShadows,
        includeLegendaries,
        excludeLegacy,
        splitLegacy,
        bossAttack,
        bossMoveType,
        megaLevel,
        candidateMovesets,
        excludedLowQuality,
        megaRows: rows.filter(row => row.mega).length,
        shadowRows: rows.filter(row => row.shadow).length,
        legendaryRows: rows.filter(row => row.legendary).length,
        rows,
        assumptions: {
            attackIV: ATTACK_IV,
            defenseIV: DEFENSE_IV,
            staminaIV: STAMINA_IV,
            pulseSecondsMin: PULSE_SECONDS_MIN,
            pulseSecondsMax: PULSE_SECONDS_MAX,
            pulseScheduleCount: PULSE_SCHEDULE_COUNT,
            continuationSamples: CONTINUATION_SAMPLES,
            minimumChargedProbability: MINIMUM_CHARGED_PROBABILITY,
            switchSeconds: SWITCH_SECONDS,
            relobbySeconds,
            partySize,
            partyPowerPlayers,
            partyPowerFastMoveThreshold,
            targetDefenses: [...TARGET_DEFENSES],
            bossAttackCoefficient,
            shadowOutgoingMultiplier: SHADOW_OUTGOING_MULTIPLIER,
            shadowIncomingMultiplier: SHADOW_INCOMING_MULTIPLIER,
            megaPlusPowerMultiplier: [1, 1.1, 1.2, 1.3][megaLevel - 1],
            superMaxLevelBoost: megaLevel === 4 ? 2 : 0,
        },
    };
}

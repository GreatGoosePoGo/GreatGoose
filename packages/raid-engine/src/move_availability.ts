import type {CalculatorEntry, CalculatorMove} from './types.js';

export function isFormReleased(entry: CalculatorEntry): boolean {
    return entry.released || (entry.available_from !== undefined && Date.parse(entry.available_from) <= Date.now());
}

export function isMoveReleased(move: CalculatorMove): boolean {
    return move.available_from === undefined || Date.parse(move.available_from) <= Date.now();
}

export interface PlayerMoveAvailability {
    shadow?: boolean;
    excludeLegacy?: boolean;
    includeUnreleased?: boolean;
}

/**
 * Whether a move can exist on the requested player Pokémon.
 *
 * Promo/legacy status and Shadow compatibility are deliberately independent:
 * a future one-off move may still be distributed directly on a Shadow.
 */
export function isPlayerMoveAvailable(
    move: CalculatorMove,
    {shadow = false, excludeLegacy = false, includeUnreleased = false}: PlayerMoveAvailability = {},
): boolean {
    if (!includeUnreleased && !isMoveReleased(move)) return false;
    if (shadow && move.shadow_compatible === false) return false;
    if (excludeLegacy && (move.elite || move.glitch_legacy)) return false;
    return true;
}

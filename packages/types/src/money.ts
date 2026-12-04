/**
 * Money is always an integer number of poisha (1 taka = 100 poisha).
 * Never use floating-point taka: 0.1 + 0.2 !== 0.3, and fares must add up exactly.
 */
export type Poisha = number

export const POISHA_PER_TAKA = 100

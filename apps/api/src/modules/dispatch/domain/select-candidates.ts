export interface Candidate {
  driverId: string
  distanceMeters: number
}

export interface SelectionRules {
  /** Drivers already offered this trip, or who declined it. */
  excludedDriverIds: ReadonlySet<string>
  maxCandidates: number
}

/**
 * Picks which drivers to offer a trip to, best first. Today "best" means closest;
 * later this is where rating, acceptance rate and heading can be weighed in.
 */
export function selectCandidates(nearby: Candidate[], rules: SelectionRules): Candidate[] {
  return nearby
    .filter((candidate) => !rules.excludedDriverIds.has(candidate.driverId))
    .toSorted((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, rules.maxCandidates)
}

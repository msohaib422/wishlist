/**
 * Membership limits — single source of truth for effective values.
 *
 * Admins have full control (no arbitrary hardcoded caps) subject to ordering:
 *   1 <= minimum <= target <= maximum (finite) OR unlimited maximum.
 * Current membership is derived from real GroupMember records; limits never
 * create/remove members and maximum can never drop below current membership.
 */

/** Minimum members required to proceed. Falls back to target. */
function effectiveMinMembers(group) {
  const min = Number(group?.minMembers);
  if (Number.isFinite(min) && min >= 1) return min;
  const target = Number(group?.targetSize);
  return Number.isFinite(target) && target >= 1 ? target : 1;
}

/** Target membership. */
function effectiveTarget(group) {
  const target = Number(group?.targetSize);
  if (Number.isFinite(target) && target >= 1) return target;
  return effectiveMinMembers(group);
}

/** true when unlimited capacity is configured. */
function isUnlimitedCapacity(group) {
  return group?.maxCapacityUnlimited === true;
}

/**
 * Effective maximum capacity. `null` = unlimited (no capacity rejection).
 * Finite maxCapacity ?? target. Never below current is enforced at write time.
 */
function effectiveMaxCapacity(group) {
  if (isUnlimitedCapacity(group)) return null;
  const max = Number(group?.maxCapacity);
  if (Number.isFinite(max) && max >= 1) return max;
  return effectiveTarget(group);
}

/** Locked trigger (existing app behavior): proceed at target. */
function lockThreshold(group) {
  return effectiveTarget(group);
}

/** Serializable membership summary. */
function membershipInfo(group, current = 0) {
  const minimum = effectiveMinMembers(group);
  const target = effectiveTarget(group);
  const unlimited = isUnlimitedCapacity(group);
  const maximum = unlimited ? null : effectiveMaxCapacity(group);
  const progressPercent = target ? Math.min(100, Math.round((current / target) * 100)) : 0;
  const capacityPercent = maximum ? Math.min(100, Math.round((current / maximum) * 100)) : null;
  return {
    current,
    activeMemberCount: current,
    memberCount: current,
    minimum,
    minimumMembers: minimum,
    target,
    targetMembers: target,
    targetSize: target,
    maximum,
    maxCapacity: maximum,
    unlimited,
    maxCapacityUnlimited: unlimited,
    maximumLabel: unlimited ? 'Unlimited' : String(maximum ?? '—'),
    progressPercent,
    capacityPercent,
    spotsRemaining: maximum == null ? null : Math.max(0, maximum - current),
  };
}

module.exports = {
  effectiveMinMembers,
  effectiveTarget,
  isUnlimitedCapacity,
  effectiveMaxCapacity,
  lockThreshold,
  membershipInfo,
};

// Short-lived cache of mapped complaint lists per dashboard scope.
export const listCache = new Map(); // scopeKey -> { at, payload }
export const LIST_TTL = 30 * 1000;
export const invalidateComplaintCache = () => listCache.clear();

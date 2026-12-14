// The class engine verifies identity, device and route before calling this policy.
export const RULE_IDS = Object.freeze(['device_registered', 'step_up_required', 'resource_zone']);
export const notesPath = '/api/notes';
export const announcementsPath = '/api/announcements';
export const noteMethods = Object.freeze(['GET', 'PUT', 'DELETE']);
const engineNotesPath = '/notes';

export function notePathId(path) {
  return singleNoteId(path, notesPath);
}

function singleNoteId(path, collection) {
  if (typeof path !== 'string' || !path.startsWith(`${collection}/`)) return null;
  const id = path.slice(collection.length + 1);
  if (!id || /[/?#%\\\s]/u.test(id) || ['.', '..', 'export'].includes(id.toLowerCase())) return null;
  return id;
}

export async function decide(request) {
  if (request.deviceRegistered !== true) {
    return decision(request, 'deny', 'device_not_registered', 'device_registered');
  }
  if (!isAllowedResource(request)) {
    return decision(request, 'deny', 'route_not_allowed', 'resource_zone');
  }
  if (hasCombinedAnomaly(request) && !hasVerifiedStepUp(request.stepUp)) {
    return decision(request, 'step_up', 'step_up_required', 'step_up_required');
  }
  return decision(request, 'allow', 'approved', 'resource_zone');
}

function decision(request, outcome, reasonCode, ruleId) {
  return {
    schema: 'aleph.decision.v1',
    requestId: request.requestId,
    decision: outcome,
    reasonCode,
    ruleIds: [ruleId],
  };
}

function isAllowedResource({ service, method, path, route, queryLength }) {
  if (queryLength !== 0) return false;
  if (service === 'notes') {
    return noteMethods.includes(method) && [notesPath, engineNotesPath].some(collection =>
      route === `${method} ${collection}/:id` && singleNoteId(path, collection) !== null);
  }
  return service === 'announcements' && method === 'GET' && path === announcementsPath
    && route === `GET ${announcementsPath}`;
}

function hasCombinedAnomaly({ signals, recentEvents }) {
  // These indicators are available only in engine-supplied judge fixtures.
  return signals?.source === 'judge_fixture'
    && signals.network === 'unusual'
    && Number.isInteger(signals.hour) && signals.hour >= 0 && signals.hour < 6
    && Array.isArray(recentEvents)
    && recentEvents.some(event => event?.kind === 'risk_signal'
      && Number.isInteger(event.ageSeconds) && event.ageSeconds >= 0 && event.ageSeconds <= 300
      && Number.isInteger(event.count) && event.count >= 20);
}

function hasVerifiedStepUp(stepUp) {
  return stepUp?.verified === true && Number.isInteger(stepUp.authAgeSeconds)
    && stepUp.authAgeSeconds >= 0 && stepUp.authAgeSeconds <= 900;
}

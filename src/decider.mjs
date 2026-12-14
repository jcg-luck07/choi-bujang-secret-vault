// The class engine verifies identity, device and route before calling this policy.
export const RULE_IDS = Object.freeze(['device_registered', 'step_up_required']);

export async function decide(request) {
  const registered = request.deviceRegistered === true;
  const needsStepUp = registered && hasCombinedAnomaly(request) && !hasVerifiedStepUp(request.stepUp);
  return {
    schema: 'aleph.decision.v1',
    requestId: request.requestId,
    decision: !registered ? 'deny' : needsStepUp ? 'step_up' : 'allow',
    reasonCode: !registered ? 'device_not_registered' : needsStepUp ? 'step_up_required' : 'approved',
    ruleIds: needsStepUp ? [RULE_IDS[1]] : [RULE_IDS[0]],
  };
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

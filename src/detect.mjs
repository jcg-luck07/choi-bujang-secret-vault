const windowMilliseconds = 10 * 60 * 1000;
const readLimit = 120;

// Accept only exercise events or events already verified by the class engine.
export function detect(events) {
  if (!Array.isArray(events)) throw new TypeError('invalid_detection_events');

  const readsBySubject = new Map();
  for (const event of events) {
    if (event?.method !== 'GET') continue;
    const subject = event.identity?.sub;
    if (typeof subject !== 'string' || !subject.trim() || typeof event.at !== 'string') continue;
    const timestamp = Date.parse(event.at);
    if (!Number.isFinite(timestamp)) continue;

    if (!readsBySubject.has(subject)) readsBySubject.set(subject, []);
    readsBySubject.get(subject).push(timestamp);
  }

  for (const [subject, timestamps] of readsBySubject) {
    if (timestamps.length <= readLimit) continue;
    timestamps.sort((a, b) => a - b);
    for (let index = readLimit; index < timestamps.length; index++) {
      if (timestamps[index] - timestamps[index - readLimit] <= windowMilliseconds) {
        return { action: 'propose_revocation', reasonCode: 'burst_read', subject };
      }
    }
  }
  return { action: 'observe' };
}

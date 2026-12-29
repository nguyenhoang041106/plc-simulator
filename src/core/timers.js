// IEC timers and counters. "now" is the clock of the controller in ms.

export const newTimer = () => ({ kind: 'timer', IN: false, PT: 0, Q: false, ET: 0, start: 0, base: 0, running: false, mode: '' });
export const newCounter = () => ({ kind: 'counter', CV: 0, PV: 0, QU: false, QD: true, up: false, down: false });

// Brings Q and ET up to date. This happens when the box runs and whenever
// the program reads Timer.Q or Timer.ET.
export function updateTimer(t, now) {
  if (!t.running) return;
  t.ET = Math.min(t.base + now - t.start, t.PT);
  const over = t.ET >= t.PT;
  if (t.mode === 'TON' || t.mode === 'TONR') t.Q = over;
  else t.Q = !over;
  if (over && t.mode !== 'TON' && t.mode !== 'TONR') {
    t.running = false;
    if (t.mode === 'TP' && !t.IN) t.ET = 0;
  }
}

function begin(t, now, PT) {
  t.PT = Math.max(PT, 0);
  t.start = now;
  t.running = true;
}

export function runTimer(t, mode, IN, PT, now, R = false) {
  const rose = IN && !t.IN;
  const fell = !IN && t.IN;
  t.mode = mode;
  if (mode === 'TON') {
    if (rose) begin(t, now, PT);
    if (!IN) Object.assign(t, { running: false, ET: 0, Q: false });
  } else if (mode === 'TOF') {
    if (IN) Object.assign(t, { running: false, ET: 0, Q: true });
    else if (fell) begin(t, now, PT);
  } else if (mode === 'TP') {
    updateTimer(t, now);
    if (rose && !t.running) begin(t, now, PT);
    if (!IN && !t.running) t.ET = 0;
  } else {
    if (R) Object.assign(t, { running: false, ET: 0, base: 0, Q: false });
    else if (IN && !t.running) { t.base = t.ET; begin(t, now, PT); }
    else if (fell && t.running) { updateTimer(t, now); t.running = false; }
  }
  t.IN = IN;
  updateTimer(t, now);
  return t.Q;
}

const MAX = 32767;
const MIN = -32768;

export function runCounter(c, { up = false, down = false, R = false, LD = false, PV }) {
  const rose = up && !c.up;
  const fell = down && !c.down;
  c.up = up;
  c.down = down;
  c.PV = PV;
  if (R) c.CV = 0;
  else if (LD) c.CV = PV;
  else if (rose !== fell) c.CV = rose ? Math.min(c.CV + 1, MAX) : Math.max(c.CV - 1, MIN);
  c.QU = c.CV >= PV;
  c.QD = c.CV <= 0;
}

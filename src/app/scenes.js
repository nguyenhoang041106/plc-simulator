// The pictures of the machines. draw() gives the parts that stay, paint()
// moves the ones that change. get(name) finds the element with data-p=name.

const text = (x, y, s, more = '') => `<text x="${x}" y="${y}"${more}>${s}</text>`;
const lamp = (name, x, y) => `<circle data-p="${name}" class="m-lamp" cx="${x}" cy="${y}" r="5"/>`;
const mark = (name, x, y, label, end = false) => `<circle data-p="${name}" class="m-dot" cx="${x}" cy="${y}" r="3.5"/>${text(end ? x - 7 : x + 7, y + 3.5, label, end ? ' text-anchor="end"' : '')}`;
const on = (el, yes, name = 'on') => el.classList.toggle(name, Boolean(yes));
const set = (el, values) => { for (const [k, v] of Object.entries(values)) el.setAttribute(k, typeof v === 'number' ? v.toFixed(1) : v); };
const say = (el, words) => { if (el.textContent !== words) el.textContent = words; };

export const SCENES = {
  door: {
    draw: () => `
      <path class="m-wall" d="M40 20H264V172H234V52H70V172H40Z"/>
      <clipPath id="doorway"><rect x="70" y="52" width="164" height="120"/></clipPath>
      <rect class="m-dark" x="70" y="52" width="164" height="120"/>
      <g data-p="car" class="m-car"><path d="M108 158v-22q0-5 5-7l9-22q2-5 8-5h44q6 0 8 5l9 22q5 2 5 7v22Z"/><path class="m-glass" d="M127 127l7-17h36l7 17Z"/><rect x="112" y="158" width="14" height="11"/><rect x="178" y="158" width="14" height="11"/><circle class="m-light" cx="120" cy="140" r="5"/><circle class="m-light" cx="184" cy="140" r="5"/></g>
      <line data-p="ray" class="m-ray" x1="74" y1="150" x2="230" y2="150"/>
      <g clip-path="url(#doorway)"><g data-p="leaf"><rect class="m-metal" x="70" y="52" width="164" height="120"/>${[72, 92, 112, 132, 152].map((y) => `<path class="m-line" d="M70 ${y}H234"/>`).join('')}<rect class="m-rubber" x="70" y="168" width="164" height="4"/></g></g>
      <rect class="m-box" x="66" y="146" width="8" height="8"/><rect class="m-box" x="230" y="146" width="8" height="8"/>
      ${lamp('light', 152, 36)}
      <path data-p="up" class="m-arrow" d="M20 58l-9 14h6v14h6v-14h6Z"/><path data-p="down" class="m-arrow" d="M20 146l-9-14h6v-14h6v14h6Z"/>
      ${mark('open', 272, 56, 'open')}${mark('closed', 272, 160, 'closed')}<path class="m-ground" d="M0 172H320"/>`,
    paint(get, { state: s, q, broken }) {
      set(get('leaf'), { transform: `translate(0 ${(-114 * s.y).toFixed(1)})` });
      get('car').style.display = s.car ? '' : 'none';
      on(get('ray'), !s.car);
      on(get('light'), q.light && !broken);
      on(get('up'), q.up && !broken);
      on(get('down'), q.down && !broken);
      on(get('open'), s.y >= 0.999);
      on(get('closed'), s.y <= 0.001);
    },
  },

  mixer: {
    draw: () => `
      <path class="m-pipe" d="M40 26H112V44M280 26H208V44M160 164V188H232"/>
      <path data-p="va" class="m-valve" d="M58 18l20 16v-16l-20 16Z"/><path data-p="vb" class="m-valve" d="M242 18l20 16v-16l-20 16Z"/><path data-p="vd" class="m-valve" d="M184 180l20 16v-16l-20 16Z"/>
      ${text(22, 30, 'A')}${text(290, 30, 'B')}
      <rect class="m-dark" x="90" y="44" width="140" height="120"/>
      <rect data-p="a" class="m-a" x="90" width="140"/><rect data-p="b" class="m-b" x="90" width="140"/><rect data-p="ab" class="m-ab" x="90" width="140"/>
      <path class="m-line" d="M160 30V140"/><rect class="m-box" x="150" y="18" width="20" height="16"/><rect data-p="blade" class="m-metal" y="134" height="7"/>
      <path data-p="heater" class="m-heater" d="M102 156l8-7 8 7 8-7 8 7 8-7 8 7M170 156l8-7 8 7 8-7 8 7 8-7 8 7"/>
      <path class="m-shell" d="M90 40V164H230V40"/>
      ${mark('high', 238, 56, 'high')}${mark('middle', 238, 104, 'middle')}${mark('low', 238, 158, 'low')}
      <rect class="m-box" x="8" y="90" width="66" height="24"/><text data-p="temp" x="41" y="106" text-anchor="middle" class="m-num"></text><path class="m-line" d="M74 102H102V140"/>
      ${lamp('lamp', 41, 140)}<text data-p="last" x="6" y="190"></text>`,
    paint(get, { state: s, q, broken, has }, time) {
      const h = (percent) => (Math.min(100, percent) / 100) * 120;
      set(get('a'), { y: 164 - h(s.a), height: h(s.a) });
      set(get('b'), { y: 164 - h(s.a + s.b), height: h(s.b) });
      set(get('ab'), { y: 164 - h(s.a + s.b), height: h(s.a + s.b), 'fill-opacity': (s.mixed * (s.a && s.b ? 1 : 0)).toFixed(2) });
      const width = q.stirrer && !broken ? 6 + 26 * Math.abs(Math.cos(time / 90)) : 32;
      set(get('blade'), { x: 160 - width, width: 2 * width });
      on(get('va'), q.valveA && !broken && !has('valveA'));
      on(get('vb'), q.valveB && !broken);
      on(get('vd'), q.drain && !broken);
      on(get('heater'), q.heater && !broken);
      on(get('lamp'), q.lamp && !broken);
      for (const [name, at] of [['low', 5], ['middle', 50], ['high', 90]]) on(get(name), s.a + s.b >= at);
      say(get('temp'), `${s.temperature.toFixed(1)} °C`);
      const b = s.batches.at(-1);
      say(get('last'), b ? `Last batch: ${Math.round(b.volume)} %, ${Math.round(b.temperature)} °C` : '');
    },
  },

  picker: {
    draw: () => `
      <path class="m-rail" d="M20 22H300"/><path class="m-wall" d="M10 150H98V188H10ZM196 150H320V160H196Z"/>
      ${[206, 228, 250, 272, 294, 314].map((x) => `<circle class="m-box" cx="${x}" cy="166" r="6"/>`).join('')}
      <path class="m-shell" d="M2 104L36 138"/>
      <rect data-p="waiting" class="m-part" x="42" y="126" width="24" height="24"/><rect data-p="onbelt" class="m-part" y="126" width="24" height="24"/>
      <g data-p="arm"><rect class="m-box" x="-20" y="12" width="40" height="20"/><rect data-p="rod" class="m-metal" x="-4" y="32" width="8"/><g data-p="cup"><path class="m-rubber" d="M-11 0H11L7 -9H-7Z"/><rect data-p="held" class="m-part" x="-12" y="0" width="24" height="24"/></g></g>
      ${mark('left', 22, 44, 'chute')}${mark('right', 298, 44, 'belt', true)}${mark('up', 134, 178, 'up')}${mark('down', 134, 192, 'down')}
      <text data-p="done" x="150" y="150" text-anchor="middle" class="m-num"></text>${lamp('lamp', 150, 128)}`,
    paint(get, { state: s, q, broken }) {
      set(get('arm'), { transform: `translate(${(54 + 188 * s.x).toFixed(1)} 0)` });
      const cup = 78 + 48 * s.z;
      set(get('rod'), { height: cup - 41 });
      set(get('cup'), { transform: `translate(0 ${cup.toFixed(1)})` });
      get('held').style.display = s.held ? '' : 'none';
      get('waiting').style.display = s.waiting ? '' : 'none';
      get('onbelt').style.display = s.belt > 0 ? '' : 'none';
      set(get('onbelt'), { x: 230 + (1.5 - s.belt) * 46 });
      on(get('left'), s.x <= 0.001);
      on(get('right'), s.x >= 0.999);
      on(get('up'), s.z <= 0.001);
      on(get('down'), s.z >= 0.999);
      on(get('cup'), q.vacuum && !broken);
      on(get('lamp'), q.lamp && !broken);
      say(get('done'), `${s.done} ${s.done === 1 ? 'part' : 'parts'} placed`);
    },
  },

  pumps: {
    draw: () => `
      <path class="m-pipe" d="M0 32H62V52"/><path data-p="stream" class="m-stream" d="M62 52V170"/>
      <rect class="m-dark" x="36" y="50" width="196" height="122"/><rect data-p="water" class="m-a" x="36" width="196"/><path class="m-shell" d="M36 44V172H232V44"/>
      ${[1, 2].map((n) => `<path class="m-pipe" d="M${60 + n * 48} 150V${26 - n * 8}H320"/><circle data-p="p${n}" class="m-pump" cx="${60 + n * 48}" cy="156" r="13"/><path data-p="w${n}" class="m-wheel" d="M-9 0H9M0 -9V9"/>${text(60 + n * 48, 138, n, ' text-anchor="middle"')}`).join('')}
      ${mark('alarm', 240, 62, 'alarm')}${mark('both', 240, 80, 'both')}${mark('start', 240, 111, 'start')}${mark('stop', 240, 154, 'stop')}
      ${lamp('lamp', 304, 60)}<text data-p="count" x="36" y="188"></text>`,
    paint(get, { state: s, q, broken, has }, time) {
      set(get('water'), { y: 172 - 1.22 * s.level, height: 1.22 * s.level });
      get('stream').style.strokeWidth = `${(s.inflow / 100) * 9}px`;
      s.running.forEach((runs, i) => {
        const turning = runs && !broken;
        on(get(`p${i + 1}`), turning);
        on(get(`p${i + 1}`), has(`trip${i + 1}`), 'bad');
        set(get(`w${i + 1}`), { transform: `translate(${60 + (i + 1) * 48} 156) rotate(${turning ? Math.round((time / 2) % 360) : 0})` });
      });
      for (const [name, at] of [['stop', 15], ['start', 50], ['both', 75], ['alarm', 90]]) on(get(name), s.level >= at);
      on(get('lamp'), q.lamp && !broken);
      say(get('count'), `Starts: pump 1 ${s.starts[0]}, pump 2 ${s.starts[1]}`);
    },
  },
};

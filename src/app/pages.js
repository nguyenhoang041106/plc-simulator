// The texts of the guide. A link to another page is a button with data-page.

const to = (page, text) => `<button class="link" data-page="${page}">${text}</button>`;
const keys = (...rows) => `<table class="key-table">${rows.map(([k, text]) => `<tr><td>${k.split(' ').map((x) => (x === 'or' || x === '+' ? x : `<kbd>${x}</kbd>`)).join(' ')}</td><td>${text}</td></tr>`).join('')}</table>`;
const table = (head, ...rows) => `<div class="wide"><table class="facts"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

export const START = [
  { id: 'first', title: 'First steps', html: `
    <p>The page has three parts: the instructions at the left, your program in the middle, and the controller with its inputs and outputs at the right. Below the program there is an area with tabs. On a small screen the three parts are behind the buttons Project, Program and Controller.</p>
    <h2>A lamp that comes on after three seconds</h2>
    <ol>
      <li>Press <b>New</b>. There is one empty network.</li>
      <li>Press <kbd>C</kbd> for a contact, type <code>Switch</code> and press <kbd>Enter</kbd>. The tag does not exist yet, so the page defines it and gives it the next free input.</li>
      <li>Press <kbd>T</kbd> for a timer, type <code>3s</code> and press <kbd>Enter</kbd>.</li>
      <li>Press <kbd>O</kbd> for a coil, type <code>Lamp</code> and press <kbd>Enter</kbd>.</li>
      <li>Press <b>Load and run</b>. Until then the controller does not know your program.</li>
      <li>Close the switch at the right. The green line shows how far the power gets, and the timer counts.</li>
    </ol>
    <h2>Where to go from here</h2>
    <ul>
      <li>Open one of the <b>Examples</b>. Each says what to try.</li>
      <li>Choose a task in the <b>Exercises</b> tab. ${to('machines', 'Machines and exercises')} explains how the check works.</li>
      <li>Read ${to('scan', 'The scan cycle')}. Most surprises in a ladder program come from it.</li>
    </ul>` },
  { id: 'editor', title: 'Drawing a program', html: `
    <p>Click a wire to choose a place, then an instruction. You can also drag an instruction to its place. A click on an element selects it, a click on its operand opens the operand.</p>
    <h2>Operands</h2>
    <p>Type a tag name, an address such as <code>%I0.3</code>, or a constant. While you type, a list shows the tags that fit. A new name can be defined there and then. All tags are in the <b>Tags</b> tab, where a tag is renamed everywhere at once.</p>
    <h2>Branches</h2>
    <p>Select one or more elements and press <b>Branch</b>: an empty path appears around them, and power gets through if either path lets it. <b>Output branch</b> splits the rung toward a second coil or box.</p>
    <h2>Networks and blocks</h2>
    <p>Keep to one thought per network and give it a title. A larger program is split into functions: <b>New function</b> at the left makes one, and a ${to('i-CALL', 'CALL')} box runs it.</p>
    <h2>Keys</h2>
    ${keys(['C or X', 'Contact, normally open or normally closed'], ['O', 'Output coil'], ['T', 'On-delay timer'], ['B', 'Branch around the selection'], ['V', 'Output branch'], ['N', 'New network'], ['Enter', 'Edit the operand'], ['Del', 'Remove the selection'], ['← → ↑ ↓', 'Move, with Shift select more'], ['Ctrl + C or X or V', 'Copy, cut, paste'], ['Ctrl + Z or Y', 'Undo, redo'], ['Ctrl + S', 'Save the project as a file'], ['F1', 'This guide, at the selected element'])}` },
  { id: 'scan', title: 'The scan cycle', html: `
    <p>A controller does not watch its inputs all the time. It works in scans, over and over:</p>
    <ol>
      <li>Read all input terminals and keep a copy, the process image of the inputs.</li>
      <li>Work through the program once, network by network from the top.</li>
      <li>Write the process image of the outputs to the output terminals.</li>
    </ol>
    <h2>What follows from it</h2>
    <ul>
      <li>An input cannot change in the middle of a scan. Every network sees the same value.</li>
      <li>If two coils write the same output, only the lower one counts. The page warns about it.</li>
      <li>A bit that is set in network 5 is seen by network 6 in the same scan, but by network 2 only in the next one.</li>
      <li>A box without a condition works in every scan. Adding 1 that way gives a hundred more each second. Use an ${to('i-P', 'edge')} for "once per press".</li>
      <li>A signal shorter than a scan can be missed.</li>
    </ul>
    <h2>See it for yourself</h2>
    <p>Press <b>Hold</b> at the right, then <b>Next network</b>. The <b>Scan cycle</b> tab shows the terminals beside the process image, and marks where they differ.</p>
    <h2>STOP and RUN</h2>
    <p>In STOP no scan runs and all outputs are off. Going to RUN clears bit memory, timers and counters, runs the startup block OB100 once if there is one, and begins with the scans. Bytes that you make retentive in the <b>Scan cycle</b> tab keep their values.</p>
    <h2>Ready-made bits</h2>
    ${table(['Bit', 'Meaning'], ['<code>%M1.0</code>', 'On in the first scan only'], ['<code>%M1.2</code>', 'Always on'], ['<code>%M1.3</code>', 'Always off'], ['<code>%M0.5</code>', 'Clock: on and off once a second'], ['<code>%M0.0</code> to <code>%M0.7</code>', 'Clocks with periods of 0.1, 0.2, 0.4, 0.5, 0.8, 1, 1.6 and 2 seconds'])}
    <p>They can be switched off in the <b>Scan cycle</b> tab. While they are on, do not use %MB0 and %MB1 for anything else.</p>` },
  { id: 'values', title: 'Addresses and values', html: `
    <h2>Addresses</h2>
    <p>The letter is the area: I for inputs, Q for outputs, M for bit memory. Then comes the size, and the number of the byte.</p>
    ${table(['Address', 'Is', 'Data types'], ['<code>%M10.3</code>', 'Bit 3 of byte 10', 'Bool'], ['<code>%MB10</code>', 'Byte 10', 'Byte'], ['<code>%MW10</code>', 'Bytes 10 and 11', 'Int, Word'], ['<code>%MD10</code>', 'Bytes 10 to 13', 'DInt, DWord, Real, Time'])}
    <p>So %MW10 and %MW11 share a byte, and writing one damages the other. Count words in twos and double words in fours. The page warns when the program writes to addresses that overlap.</p>
    <h2>Terminals of this controller</h2>
    ${table(['Address', 'Is'], ['<code>%I0.0</code> to <code>%I1.5</code>', '14 digital inputs'], ['<code>%Q0.0</code> to <code>%Q1.1</code>', '10 digital outputs'], ['<code>%IW64</code>, <code>%IW66</code>', 'Two analog inputs, 0 to 27648 for 0 to 10 V'], ['<code>%QW80</code>', 'One analog output, 0 to 27648'])}
    <h2>Data types</h2>
    ${table(['Type', 'Holds', 'Written as'], ['Bool', '0 or 1', '<code>TRUE</code>, <code>FALSE</code>'], ['Int', '-32768 to 32767', '<code>1500</code>'], ['DInt', 'about -2.1 to 2.1 thousand million', '<code>100000</code>'], ['Real', 'numbers with a fraction, about 7 digits', '<code>2.5</code>'], ['Time', 'up to about 24 days', '<code>T#1m30s</code>, <code>T#250ms</code>'], ['Byte, Word, DWord', 'patterns of 8, 16 or 32 bits', '<code>16#FF</code>, <code>2#1010</code>'])}
    <p>Dividing whole numbers drops the fraction: 7 / 2 is 3. Choose Real on the box if the fraction matters.</p>
    <h2>Values of timers and counters</h2>
    <p>Each timer and counter has a name, and its values can be used anywhere: <code>Delay.Q</code>, <code>Delay.ET</code>, <code>Counter.CV</code>, <code>Counter.QU</code>.</p>` },
  { id: 'inputs', title: 'Buttons and broken wires', html: `
    <p>A symbol in the program and a contact in the field are two different things, and mixing them up is the most common mistake for beginners.</p>
    <ul>
      <li>A <b>make contact</b> gives 1 when it is operated.</li>
      <li>A <b>break contact</b> gives 1 at rest and 0 when it is operated.</li>
      <li>The program only sees 0 or 1. A normally open contact passes power at 1, a normally closed contact at 0.</li>
    </ul>
    <p>Stop buttons, emergency stops, overload relays and limit switches are wired as break contacts. If the wire breaks, the input goes to 0, the same as if somebody had pressed Stop, and the machine stops. With a make contact the broken wire would go unnoticed until somebody needs the button.</p>
    <p>So a stop button that is a break contact is a <b>normally open</b> contact in the program: at rest it gives 1 and lets power through. ${to('p-seal-in', 'Start and stop with two buttons')} shows it.</p>
    <p>At the right you can choose for each input whether it is a button or a switch, and whether it is a make or a break contact.</p>` },
  { id: 'faults', title: 'Finding a fault', html: `
    <ol>
      <li><b>Is it loaded?</b> If the note at the top says that changes are not loaded, the controller still runs the old program and the drawing shows no power.</li>
      <li><b>Look at the messages.</b> A warning does not stop you from loading, but it often names the fault.</li>
      <li><b>Follow the green line backwards.</b> Start at the coil that should be on, and go left to the first contact without power. Then go on with the coil that writes that contact.</li>
      <li><b>Watch values from several places together</b> in the <b>Watch</b> tab. <b>Modify</b> writes a value once.</li>
      <li><b>Force</b> an input to pretend that a sensor has answered. A forced terminal keeps its value whatever the program or the machine does, so remove the force afterwards.</li>
      <li><b>Record it.</b> When something is too fast to see, choose the signals in the <b>Trace</b> tab, set a trigger and press <b>Record</b>. Every scan gives one sample.</li>
      <li><b>Go step by step.</b> <b>Hold</b> stops the time. A bit that is on for a single scan becomes visible.</li>
    </ol>
    <h2>If you see this, look there</h2>
    ${table(['What happens', 'Usual reason'], ['The coil has power, the output is off', 'A second coil further down writes the same bit'], ['Counts far too fast, a sum runs away', 'The edge is missing'], ['An edge never comes', 'Its memory bit is used somewhere else too'], ['A timer never gets to its end', 'Its input is off for one scan now and then'], ['Works once, then never again', 'A set bit or a counter is not reset'], ['An output stays on although nothing asks for it', 'Set without reset, or an FC that is not called any more'], ['A number is suddenly negative', 'The result was too large for Int'])}` },
  { id: 'machines', title: 'Machines and exercises', html: `
    <h2>Machines</h2>
    <p>Choose a machine at the right and take over its wiring. It moves with the outputs of the controller and answers with its sensors. It can break: a motor that pushes against the end of its way burns out. The picture then says why, and <b>Repair</b> puts it back.</p>
    <p>Under <b>Faults</b> you can make a sensor stick or a motor trip. Good programs notice that. They watch how long a movement takes, and stop when it takes too long.</p>
    <h2>Exercises</h2>
    <p><b>Check</b> runs your program on a controller of its own, in several situations and much faster than real time. If a check fails you see the reason, what was done up to then, and a record of the moment.</p>
    <p>The checks only look at the terminals, so any program that does what the task says will pass. One that passes has been tried in these situations and in no others.</p>
    <p>Hints come one at a time. The solution is one of many.</p>` },
];

export const ONWARD = [
  { id: 'tia', title: 'From here to TIA Portal', html: `
    <p>The simulator follows the Siemens S7-1200 in how a program behaves. How it is operated is its own. This page says what you can take with you and what is new.</p>
    <h2>The same</h2>
    <ul>
      <li>The scan cycle with process images, OB1, OB100 and functions (FC).</li>
      <li>Tags with data types, and addresses such as %I0.0, %MW20 and %QW80.</li>
      <li>The timers and counters with their pins, edges with their memory bits, SR and RS, NORM_X and SCALE_X.</li>
      <li>Analog values from 0 to 27648.</li>
    </ul>
    <h2>What it is called there</h2>
    ${table(['Here', 'In TIA Portal'],
      ['Load and run', 'Compile, then <b>Download to device</b>. Errors are listed in the inspector window under Info, Compile'],
      ['Tags tab', 'PLC tag tables, in the project tree under the PLC'],
      ['Green lines in the drawing', 'The monitoring button in the block editor, after going online'],
      ['Watch tab', 'A watch table, under <b>Watch and force tables</b>'],
      ['Force', 'The <b>Force table</b> in the same folder'],
      ['Trace tab', '<b>Traces</b>, under the PLC'],
      ['Name of a timer or counter', 'An instance data block, which TIA Portal offers to make when you place the box'],
      ['System bits and clock bits', 'Tick <b>System and clock memory</b> in the properties of the CPU. You choose the bytes there; this simulator uses %MB1 and %MB0'],
      ['Warning about two coils', 'Cross-references show where a tag is written'])}
    <h2>What is new</h2>
    <ul>
      <li><b>Hardware configuration.</b> You choose the exact CPU and modules and give the CPU an IP address. The addresses of the terminals come from there.</li>
      <li><b>Data blocks and function blocks.</b> Programs in industry keep their data in DBs and little in bit memory. An FB has its own instance data, so one block can drive ten motors. FCs and FBs have parameters.</li>
      <li><b>More languages.</b> Function block diagram and SCL, and Graph on some controllers.</li>
      <li><b>Real time.</b> A scan takes as long as it takes. A cycle that lasts too long is an error, and cyclic interrupts exist for work that needs a fixed rhythm.</li>
      <li><b>Forcing is serious.</b> On a real CPU a force stays in effect after the software is closed. It is ended with <b>Stop forcing</b> in the force table while online.</li>
    </ul>
    <h2>A good first project there</h2>
    <p>Rebuild a program that works here, for example ${to('p-seal-in', 'start and stop')} or ${to('p-steps', 'the sequence of steps')}, and test it with S7-PLCSIM, the simulator from Siemens. You then only have to learn the software, since you already know what the program should do. After that, turn the motor starter into a function block and use it twice.</p>
    <h2>Limits</h2>
    <p>Nothing here has been compared with a real controller or with PLCSIM. This page cannot open or write TIA Portal projects, and it does not replace working with the real software.</p>` },
  { id: 'about', title: 'About this page', html: `
    <p>PLC ladder simulator, version <span data-version></span>. One HTML file, which works offline and sends nothing anywhere.</p>
    <p>The project is kept in this browser between visits. <b>Save</b> writes it to a file and <b>Open</b> reads it back. Solved exercises are remembered in this browser only.</p>
    <p>It is a simulator for learning, modelled on the Siemens S7-1200. It has no connection with Siemens. Do not use it to decide whether a program is safe for a real machine.</p>` },
];

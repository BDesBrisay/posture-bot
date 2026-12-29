// What a posture nudge is about. The monitor measures five kinds of drift from the
// calibrated position, and each has one name, one correction and one longer-term tip.
export const CUES = {
  head: {
    title: 'Lift your head.', detail: 'Your head has dropped toward your shoulders.', menu: 'Lift your head',
    label: 'Head dropping', noun: 'your head dropping', tip: 'Raising your screen toward eye level can help.',
  },
  slump: {
    title: 'Sit a little taller.', detail: 'You’ve sunk lower than where you started.', menu: 'Sit a little taller',
    label: 'Slumping down', noun: 'slumping down', tip: 'Sitting back against your chair can help.',
  },
  close: {
    title: 'Ease back a bit.', detail: 'You’ve moved closer to the screen.', menu: 'Ease back from the screen',
    label: 'Leaning in', noun: 'leaning in to the screen', tip: 'Larger text or a closer screen can help.',
  },
  side: {
    title: 'Come back to center.', detail: 'Your head has shifted to one side.', menu: 'Come back to center',
    label: 'Shifting sideways', noun: 'shifting to one side', tip: 'Centering your main screen can help.',
  },
  shoulders: {
    title: 'Level your shoulders.', detail: 'One shoulder is sitting lower than the other.', menu: 'Level your shoulders',
    label: 'Uneven shoulders', noun: 'uneven shoulders', tip: 'Setting both armrests to the same height can help.',
  },
};
export const CUE_KEYS = Object.keys(CUES);

// Front-view head and shoulders for each cue, drawn on a 24-unit grid. The dashed shape is where you started.
const START = '<g class="cue-start"><circle cx="12" cy="7.5" r="3.4"/><path d="M4.5 20c0-4.5 3-6.5 7.5-6.5s7.5 2 7.5 6.5"/></g>';
const NOW = {
  head: '<circle cx="12" cy="10.6" r="3.4"/><path d="M4.5 20c0-4.5 3-6.5 7.5-6.5s7.5 2 7.5 6.5"/>',
  slump: '<circle cx="12" cy="10.8" r="3.4"/><path d="M4.5 22.5c0-4 3-6 7.5-6s7.5 2 7.5 6"/>',
  close: '<circle cx="12" cy="8.6" r="5"/><path d="M1.8 22c0-5.6 4-8 10.2-8s10.2 2.4 10.2 8"/>',
  side: '<circle cx="16.6" cy="8" r="3.4"/><path d="M4.5 20c0-4.5 3-6.5 7.5-6.5s7.5 2 7.5 6.5"/>',
  shoulders: '<circle cx="12.4" cy="7.7" r="3.4"/><path d="M4.5 17.6c.4-3.4 3.4-4.6 7.8-3.9 4.4.8 7.2 4 7.2 8.3"/>',
};
export const cueGlyph = key =>
  `<svg class="cue-glyph" viewBox="0 0 24 24" aria-hidden="true">${START}<g class="cue-now">${NOW[key]}</g></svg>`;

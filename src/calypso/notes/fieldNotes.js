// Writes a float's note from simple rules on its own numbers.

// Seawater freezes at about -1.9 C, so "near-freezing" is kept for water
// below 0 C.
const TEMP_BANDS = [
  { max: 0, word: 'near-freezing' },
  { max: 5, word: 'very cold' },
  { max: 12, word: 'cold' },
  { max: 20, word: 'mild' },
  { max: 26, word: 'warm' },
  { max: Infinity, word: 'tropically warm' },
];

const DEPTH_BANDS = [
  { max: 200, word: 'stayed close to the surface' },
  { max: 800, word: 'went down to the middle depths' },
  { max: 1500, word: 'went deep' },
  { max: 2200, word: 'went about as deep as a standard float is built to go' },
  // Deep Argo floats go down to 4,000 or 6,000 m.
  { max: Infinity, word: 'went far deeper than a standard float can. It is a Deep Argo float' },
];

function bandFor(bands, value) {
  return bands.find((b) => value <= b.max).word;
}

// "the Coral Sea", but "Hudson Bay".
const inSea = (name) => `in ${/ Bay$/.test(name) ? '' : 'the '}${name}`;

// Where it last came up, how warm the water was and how far down it went, in
// words: the exact numbers stand beside it. The sea's name may come later.
export function generateFieldNote(float) {
  const sea = float.seas?.[0];
  return `Float ${float.wmo} last came up ${sea ? inSea(sea) : 'at sea'}. ` +
    `The water at the surface was ${bandFor(TEMP_BANDS, float.surfaceTempC)}. ` +
    `On that dive it ${bandFor(DEPTH_BANDS, float.maxDepthDbar)}.`;
}

// "Tửu lượng" (tolerance) presets and the drunk level model.
//
// Drunk level D (0..1) rises evenly with every card that is revealed:
//   D = revealed / cardsToMax
// A weak tolerance reaches full "xỉn" after ~22 cards, the strongest after ~110.
// The same preset also shapes how fast the card content escalates (deck.js).

export const TOLERANCES = [
  {
    id: 0, name: "Tửu lượng con kiến", desc: "1 lon là đổ, chơi nhẹ nhàng thôi",
    cardsToMax: 22, startLevel: 1, peakLevel: 2.6, rampCards: 45, waterEvery: 9, glasses: 1,
  },
  {
    id: 1, name: "Sương sương", desc: "Vài ly cho vui, không quá đà",
    cardsToMax: 36, startLevel: 1, peakLevel: 3.1, rampCards: 50, waterEvery: 13, glasses: 2,
  },
  {
    id: 2, name: "Dân chơi", desc: "Đi hết cuộc vui, đô vừa phải",
    cardsToMax: 55, startLevel: 1.3, peakLevel: 3.7, rampCards: 55, waterEvery: 18, glasses: 3,
  },
  {
    id: 3, name: "Bợm nhậu", desc: "Không say không về, bài nặng đô",
    cardsToMax: 80, startLevel: 1.8, peakLevel: 4.3, rampCards: 50, waterEvery: 24, glasses: 4,
  },
  {
    id: 4, name: "Hũ chìm", desc: "Uống như chưa từng được uống",
    cardsToMax: 110, startLevel: 2.3, peakLevel: 4.8, rampCards: 45, waterEvery: 30, glasses: 5,
  },
];

const STAGES = {
  group: [
    [0.0, "Tỉnh như sáo"],
    [0.15, "Lâng lâng"],
    [0.35, "Ngà ngà"],
    [0.55, "Say xỉn"],
    [0.75, "Xỉn quắc"],
    [0.92, "Quắc cần câu"],
  ],
  toinai: [
    [0.0, "Còn ngại"],
    [0.15, "Rạo rực"],
    [0.35, "Nóng mặt"],
    [0.55, "Bốc lửa"],
    [0.75, "Mất kiểm soát"],
    [0.92, "Tới nái!"],
  ],
  couple: [
    [0.0, "Còn e thẹn"],
    [0.15, "Liếc mắt đưa tình"],
    [0.35, "Nóng người"],
    [0.55, "Hừng hực"],
    [0.75, "Hết kiềm chế"],
    [0.92, "Lâm trận!"],
  ],
};

export function drunkLevel(revealed, tol) {
  return Math.min(1, Math.max(0, revealed / TOLERANCES[tol].cardsToMax));
}

export function stageName(d, mode = "group") {
  const list = STAGES[mode] || STAGES.group;
  let name = list[0][1];
  for (const [min, n] of list) if (d >= min) name = n;
  return name;
}

export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const palette = [
  "#102c22",
  "#ffd263",
  "#ff7452",
  "#fff5db",
  "#78ac66",
  "#ffae56",
  "#923b2d",
  "#397054",
  "#dbab7a"
];

const art = {
  burger: [
    [10, 25, 12, 3, 0],
    [6, 22, 20, 4, 0],
    [4, 6, 24, 18, 0],
    [5, 4, 22, 4, 0],
    [9, 2, 14, 3, 0],
    [9, 4, 14, 3, 5],
    [6, 7, 20, 6, 5],
    [8, 12, 16, 3, 5],
    [8, 5, 3, 2, 3],
    [14, 5, 3, 1, 3],
    [21, 7, 2, 1, 3],
    [10, 9, 2, 3, 0],
    [20, 9, 2, 3, 0],
    [8, 12, 2, 1, 2],
    [22, 12, 2, 1, 2],
    [13, 12, 6, 2, 6],
    [5, 16, 22, 3, 4],
    [7, 18, 19, 2, 6],
    [14, 18, 7, 2, 1],
    [6, 21, 20, 3, 5],
    [9, 24, 14, 2, 5],
    [1, 14, 3, 2, 3],
    [28, 14, 3, 2, 3],
    [8, 26, 3, 3, 2],
    [21, 26, 3, 3, 2]
  ],

  cat: [
    [3, 3, 8, 13, 0],
    [21, 3, 8, 13, 0],
    [3, 11, 26, 14, 0],
    [6, 24, 20, 4, 0],
    [5, 6, 4, 6, 2],
    [23, 6, 4, 6, 2],
    [6, 12, 20, 13, 8],
    [8, 24, 16, 2, 8],
    [8, 14, 7, 6, 3],
    [17, 14, 7, 6, 3],
    [11, 15, 3, 5, 0],
    [18, 15, 3, 5, 0],
    [14, 20, 4, 2, 6],
    [13, 22, 6, 3, 0],
    [5, 19, 3, 2, 3],
    [24, 19, 3, 2, 3]
  ],

  frog: [
    [5, 4, 9, 13, 0],
    [18, 4, 9, 13, 0],
    [3, 11, 26, 14, 0],
    [6, 25, 20, 3, 0],
    [7, 6, 6, 9, 4],
    [19, 6, 6, 9, 4],
    [5, 13, 22, 10, 4],
    [8, 23, 16, 3, 4],
    [8, 7, 4, 5, 3],
    [20, 7, 4, 5, 3],
    [10, 8, 2, 4, 0],
    [20, 8, 2, 4, 0],
    [7, 17, 4, 2, 2],
    [21, 17, 4, 2, 2],
    [9, 20, 14, 2, 0],
    [12, 22, 8, 2, 1]
  ],

  fries: [
    [6, 2, 5, 16, 0],
    [13, 4, 6, 14, 0],
    [21, 1, 5, 17, 0],
    [4, 12, 24, 11, 0],
    [7, 22, 18, 7, 0],
    [7, 3, 3, 13, 1],
    [14, 5, 4, 11, 5],
    [22, 2, 3, 14, 1],
    [6, 14, 20, 8, 2],
    [9, 22, 14, 5, 2],
    [10, 17, 2, 3, 0],
    [20, 17, 2, 3, 0],
    [13, 21, 6, 2, 3]
  ],

  chick: [
    [9, 3, 14, 3, 0],
    [6, 6, 20, 4, 0],
    [4, 10, 24, 13, 0],
    [7, 23, 18, 5, 0],
    [10, 5, 12, 3, 1],
    [7, 8, 18, 15, 1],
    [9, 22, 14, 4, 5],
    [5, 15, 5, 5, 5],
    [10, 12, 2, 4, 0],
    [20, 12, 2, 4, 0],
    [13, 16, 6, 4, 2],
    [1, 7, 3, 2, 3],
    [27, 5, 3, 2, 3]
  ]
};

function sprite(shapes) {
  const canvas = document.createElement("canvas");

  canvas.width = 32;
  canvas.height = 32;

  const context = canvas.getContext("2d");

  for (const [x, y, width, height, color] of shapes) {
    context.fillStyle = palette[color];
    context.fillRect(x, y, width, height);
  }

  return canvas.toDataURL();
}

export function createSprites() {
  return Object.fromEntries(
    Object.entries(art).map(([name, shapes]) => [
      name,
      sprite(shapes)
    ])
  );
}

export const suspense = [
  [
    ["cat", "Hala, sino kaya?"],
    ["fries", "Kapit lang."]
  ],
  [
    ["frog", "Deep breaths, bes."],
    ["chick", "May pa-suspense!"]
  ],
  [
    ["cat", "Hindi ako kinakabahan."],
    ["frog", "Sure ka?"]
  ],
  [
    ["chick", "Ready na ang chika."],
    ["fries", "Mga nade-delay na fries."]
  ]
];

export const celebrations = [
  [
    ["cat", "Plot twist!"],
    ["fries", "Fries for everyone."]
  ],
  [
    ["frog", "Deserve mo ’yan!"],
    ["chick", "Nagulat din ako."]
  ],
  [
    ["cat", "Congrats, kapamilya!"],
    ["frog", "Certified bunot."]
  ]
];
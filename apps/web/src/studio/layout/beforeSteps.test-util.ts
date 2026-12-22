// What the Studio kept in a browser before its steps shared one frame, written by that version of it:
// every layout changed by hand, one saved under a name, and a puzzle last used in each.
export const BEFORE_STEPS = {
  v: 1,
  yours: {
    theme: {
      v: 1,
      from: "theme",
      cols: [
        {
          w: 0.22916666666666666,
          cells: [{ h: null, tabs: ["themeEntries"], on: "themeEntries" }],
        },
        {
          w: null,
          cells: [{ h: null, tabs: ["grid"], on: "grid" }],
          main: true,
        },
      ],
    },
    fill: {
      v: 1,
      from: "fill",
      cols: [
        {
          w: null,
          cells: [{ h: null, tabs: ["grid"], on: "grid" }],
          main: true,
        },
        {
          w: null,
          cells: [
            { h: null, tabs: ["fill"], on: "fill" },
            { h: null, tabs: ["statistics"], on: "statistics" },
          ],
        },
      ],
    },
    fillAndTodo: {
      v: 1,
      from: "fillAndTodo",
      cols: [
        {
          w: 0.18055555555555555,
          cells: [{ h: null, tabs: ["todo"], on: "todo" }],
        },
        {
          w: null,
          cells: [{ h: null, tabs: ["grid"], on: "grid" }],
          main: true,
        },
        {
          w: 0.3333333333333333,
          cells: [{ h: null, tabs: ["fill"], on: "fill" }],
        },
      ],
    },
    allFillTools: {
      v: 1,
      from: "allFillTools",
      cols: [
        { w: null, cells: [{ h: null, tabs: ["todo"], on: "todo" }] },
        {
          w: null,
          cells: [{ h: null, tabs: ["grid"], on: "grid" }],
          main: true,
        },
        {
          w: null,
          cells: [
            { h: null, tabs: ["fill"], on: "fill" },
            { h: null, tabs: ["statistics"], on: "statistics" },
          ],
        },
      ],
    },
    clues: {
      v: 1,
      from: "clues",
      cols: [
        {
          w: 0.3888888888888889,
          cells: [
            { h: null, tabs: ["grid"], on: "grid" },
            { h: null, tabs: ["fill"], on: "fill" },
          ],
        },
        {
          w: null,
          cells: [{ h: null, tabs: ["clues"], on: "clues" }],
          main: true,
        },
      ],
    },
    review: {
      v: 1,
      from: "review",
      cols: [
        {
          w: null,
          cells: [{ h: null, tabs: ["grid"], on: "grid" }],
          main: true,
        },
        {
          w: null,
          cells: [
            { h: 0.4975124378109453, tabs: ["problems"], on: "problems" },
            { h: 0.5024875621890548, tabs: ["fill"], on: "fill" },
          ],
        },
      ],
    },
  },
  saved: [
    {
      id: "mine-1",
      name: "Stacked",
      layout: {
        v: 1,
        from: "fillAndTodo",
        cols: [
          {
            w: null,
            cells: [{ h: null, tabs: ["grid"], on: "grid" }],
            main: true,
          },
          {
            w: 0.3333333333333333,
            cells: [
              { h: null, tabs: ["fill"], on: "fill" },
              { h: null, tabs: ["todo"], on: "todo" },
            ],
          },
        ],
      },
    },
  ],
  home: "theme",
  perPuzzle: {
    "in-theme": "theme",
    "in-fill": "fill",
    "in-todo": "fillAndTodo",
    "in-tools": "allFillTools",
    "in-saved": "mine-1",
    "in-clues": "clues",
    "in-review": "review",
  },
};

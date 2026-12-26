// theme.js: the colours and fonts of css/base.css, for code that draws on a canvas.
const css = getComputedStyle(document.documentElement);
const v = (name) => css.getPropertyValue(name).trim();

export const theme = {
  blush: v('--blush'), paper: v('--paper'), petal: v('--petal'), pink: v('--pink'), hot: v('--hot'),
  red: v('--red'), deep: v('--deep'), wine: v('--wine'), night: v('--night'), gold: v('--gold'),
  mono: v('--mono'), round: v('--round'),
};

'use strict';

// Small pure helpers for moving and resizing the widget by hand.
// All numbers are in DIP (the same units Electron uses for window bounds).

function contains(b, p) {
  return p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
}

function dragBounds(start, dx, dy) {
  return {
    x: Math.round(start.x + dx),
    y: Math.round(start.y + dy),
    width: start.width,
    height: start.height
  };
}

// edge is one of: n s e w ne nw se sw. The opposite edge stays where it is.
function resizeBounds(start, edge, dx, dy, min) {
  let { x, y, width, height } = start;

  if (edge.includes('e')) {
    width = Math.max(min.width, start.width + dx);
  }
  if (edge.includes('s')) {
    height = Math.max(min.height, start.height + dy);
  }
  if (edge.includes('w')) {
    const w = Math.max(min.width, start.width - dx);
    x = start.x + (start.width - w);
    width = w;
  }
  if (edge.includes('n')) {
    const h = Math.max(min.height, start.height - dy);
    y = start.y + (start.height - h);
    height = h;
  }
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}

module.exports = { contains, dragBounds, resizeBounds };

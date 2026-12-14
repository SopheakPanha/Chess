import { GRADE_COLOR, GRADE_SYMBOL, type Grade } from '../shared/types';

export interface OverlayDrawing {
  badge?: { square: string; grade: Grade } | null;
  highlight?: string | null;
  arrows?: { from: string; to: string; color: string }[];
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const FILES = 'abcdefgh';

/**
 * An SVG layer that sits exactly on top of the site's board.
 * It never catches clicks (pointer-events: none), so the board works as usual.
 */
export class BoardOverlay {
  private svg: SVGSVGElement;
  private board: HTMLElement | null = null;
  private flipped = false;
  private visible = true;
  private lastRect = '';
  private drawing: OverlayDrawing = {};

  constructor() {
    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.setAttribute('viewBox', '0 0 8 8');
    this.svg.setAttribute('data-chess-coach', 'overlay');
    Object.assign(this.svg.style, {
      position: 'fixed',
      pointerEvents: 'none',
      zIndex: '2147483000',
      display: 'none',
      overflow: 'visible',
    });
    document.documentElement.appendChild(this.svg);

    const sync = () => this.syncPosition();
    window.addEventListener('scroll', sync, { passive: true, capture: true });
    window.addEventListener('resize', sync, { passive: true });
    setInterval(sync, 300);
  }

  setBoard(board: HTMLElement | null, orientation: 'white' | 'black') {
    this.board = board;
    this.flipped = orientation === 'black';
    this.lastRect = '';
    this.syncPosition();
    this.render();
  }

  setVisible(visible: boolean) {
    this.visible = visible;
    this.lastRect = '';
    this.syncPosition();
  }

  draw(drawing: OverlayDrawing) {
    this.drawing = drawing;
    this.render();
  }

  private syncPosition() {
    const style = this.svg.style;
    if (!this.board || !this.visible || !this.board.isConnected) {
      style.display = 'none';
      return;
    }
    const r = this.board.getBoundingClientRect();
    const key = `${r.left},${r.top},${r.width},${r.height}`;
    if (key === this.lastRect) return;
    this.lastRect = key;
    if (r.width < 40) {
      style.display = 'none';
      return;
    }
    Object.assign(style, {
      display: 'block',
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
    });
  }

  /** Top-left corner of a square in board units (0-8). */
  private corner(square: string): [number, number] {
    const file = FILES.indexOf(square[0]);
    const rank = Number(square[1]);
    return this.flipped ? [7 - file, rank - 1] : [file, 8 - rank];
  }

  private render() {
    const svg = this.svg;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const { badge, highlight, arrows = [] } = this.drawing;

    const defs = el('defs');
    svg.appendChild(defs);

    if (highlight) {
      const [x, y] = this.corner(highlight);
      svg.appendChild(
        el('rect', {
          x: x + 0.04, y: y + 0.04, width: 0.92, height: 0.92, rx: 0.08,
          fill: 'rgba(80, 160, 255, 0.25)', stroke: '#3d8bfd', 'stroke-width': 0.07,
        }),
      );
    }

    arrows.forEach((arrow, i) => {
      const id = `cc-arrow-${i}`;
      const marker = el('marker', {
        id, viewBox: '0 0 10 10', refX: 5, refY: 5, markerWidth: 3, markerHeight: 3, orient: 'auto',
      });
      marker.appendChild(el('path', { d: 'M0,0 L10,5 L0,10 z', fill: arrow.color }));
      defs.appendChild(marker);
      const [x1, y1] = this.corner(arrow.from).map((v) => v + 0.5);
      const [x2, y2] = this.corner(arrow.to).map((v) => v + 0.5);
      const len = Math.hypot(x2 - x1, y2 - y1);
      const shorten = 0.35 / len;
      svg.appendChild(
        el('line', {
          x1, y1, x2: x2 - (x2 - x1) * shorten, y2: y2 - (y2 - y1) * shorten,
          stroke: arrow.color, 'stroke-width': 0.16, 'stroke-linecap': 'round',
          'marker-end': `url(#${id})`, opacity: 0.85,
        }),
      );
    });

    if (badge) {
      const [x, y] = this.corner(badge.square);
      const cx = x + 0.82;
      const cy = y + 0.18;
      svg.appendChild(el('circle', { cx, cy, r: 0.2, fill: GRADE_COLOR[badge.grade], stroke: '#fff', 'stroke-width': 0.03 }));
      const text = el('text', {
        x: cx, y: cy + 0.075, 'text-anchor': 'middle', 'font-size': 0.2, 'font-weight': 700,
        'font-family': 'system-ui, sans-serif', fill: '#fff',
      });
      text.textContent = GRADE_SYMBOL[badge.grade];
      svg.appendChild(text);
    }
  }
}

function el(tag: string, attrs: Record<string, string | number> = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

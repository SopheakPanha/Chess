import { Chessboard } from 'react-chessboard';

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
}

/** Wrapper around react-chessboard with the panel's colors. */
export default function Board({
  fen,
  orientation = 'white',
  arrows = [],
  highlights = {},
  onMove,
  id,
}: {
  fen: string;
  orientation?: 'white' | 'black';
  arrows?: BoardArrow[];
  highlights?: Record<string, string>;
  /** Return true to accept the move. Leave out for a read-only board. */
  onMove?: (from: string, to: string) => boolean;
  id: string;
}) {
  const squareStyles = Object.fromEntries(
    Object.entries(highlights).map(([square, color]) => [square, { background: color }]),
  );
  return (
    <div className="board">
      <Chessboard
        options={{
          id,
          position: fen,
          boardOrientation: orientation,
          arrows: arrows.map((a) => ({ startSquare: a.from, endSquare: a.to, color: a.color })),
          squareStyles,
          allowDragging: !!onMove,
          allowDrawingArrows: false,
          animationDurationInMs: 150,
          darkSquareStyle: { backgroundColor: '#b58863' },
          lightSquareStyle: { backgroundColor: '#f0d9b5' },
          onPieceDrop: ({ sourceSquare, targetSquare }) =>
            !!onMove && !!targetSquare && onMove(sourceSquare, targetSquare),
        }}
      />
    </div>
  );
}

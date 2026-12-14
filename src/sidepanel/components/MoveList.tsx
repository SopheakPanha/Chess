import type { GradedMove } from '../../shared/types';
import GradeBadge from './GradeBadge';

export interface MoveListItem {
  ply: number;
  san: string;
  color: 'w' | 'b';
  graded: GradedMove | null;
}

/** Moves in two columns (White, Black) with grade icons. */
export default function MoveList({
  moves,
  selected,
  onSelect,
  startsWithBlack = false,
}: {
  moves: MoveListItem[];
  selected?: number | null;
  onSelect?: (ply: number) => void;
  startsWithBlack?: boolean;
}) {
  if (moves.length === 0) return <p className="muted small">No moves yet.</p>;

  const rows: { number: number; white?: MoveListItem; black?: MoveListItem }[] = [];
  const offset = startsWithBlack || moves[0]?.color === 'b' ? 1 : 0;
  moves.forEach((move, i) => {
    const index = Math.floor((i + offset) / 2);
    rows[index] ??= { number: index + 1 };
    if (move.color === 'w') rows[index].white = move;
    else rows[index].black = move;
  });

  const cell = (move?: MoveListItem) =>
    move ? (
      <button
        className={`move ${selected === move.ply ? 'move-selected' : ''}`}
        onClick={() => onSelect?.(move.ply)}
        disabled={!onSelect}
      >
        {move.san}
        {move.graded && <GradeBadge grade={move.graded.grade} />}
      </button>
    ) : (
      <span />
    );

  return (
    <div className="movelist">
      {rows.map((row) => (
        <div className="movelist-row" key={row.number}>
          <span className="movelist-num">{row.number}.</span>
          {cell(row.white)}
          {cell(row.black)}
        </div>
      ))}
    </div>
  );
}

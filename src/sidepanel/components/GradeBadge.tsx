import { GRADE_COLOR, GRADE_LABEL, GRADE_SYMBOL, type Grade } from '../../shared/types';

export default function GradeBadge({ grade, label = false }: { grade: Grade; label?: boolean }) {
  return (
    <span className="grade" style={{ background: GRADE_COLOR[grade] }} title={GRADE_LABEL[grade]}>
      {GRADE_SYMBOL[grade]}
      {label && <span className="grade-label">{GRADE_LABEL[grade]}</span>}
    </span>
  );
}

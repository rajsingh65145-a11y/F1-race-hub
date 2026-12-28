import type { TyreCompound } from '../../types/f1';
import '../../styles/tyres.css';

interface TyreBadgeProps {
  compound: TyreCompound;
}

function TyreBadge({ compound }: TyreBadgeProps) {
  return (
    <span
      className="tyre-badge"
      style={{ borderColor: compound.color, color: compound.color }}
    >
      {compound.letter}
    </span>
  );
}

export default TyreBadge;
import { buildTrackPath } from '../../utils/trackPath';
import type { CircuitData, TrackPoint } from '../../types/f1';

interface TrackLayoutProps {
  circuit: CircuitData;
  animated?: boolean;
}

const FALLBACK_LAYOUT: TrackPoint[] = [
  [20, 70],
  [20, 35],
  [35, 20],
  [70, 20],
  [82, 38],
  [78, 65],
  [60, 78],
  [35, 78],
];

function TrackLayout({ circuit, animated = false }: TrackLayoutProps) {
  const points = circuit.layout.length > 0 ? circuit.layout : FALLBACK_LAYOUT;
  const start = points[0];
  const pathData = buildTrackPath(points);

  return (
    <svg
      className="track-layout"
      viewBox="0 0 100 100"
      role="img"
      aria-label={`Layout of ${circuit.name}`}
    >
      <path
        className={`track-path ${animated ? 'track-path-draw' : ''}`}
        d={pathData}
        pathLength="1"
      />
      <circle className="track-start" cx={start[0]} cy={start[1]} r="2.4" />

      {animated && (
        <circle className="track-car" r="2.2">
          <animateMotion
            begin="2.5s"
            dur="9s"
            repeatCount="indefinite"
            path={pathData}
          />
        </circle>
      )}
    </svg>
  );
}

export default TrackLayout;

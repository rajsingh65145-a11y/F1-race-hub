import { useState } from 'react';
import EmptyState from '../../Components/EmptyState/EmptyState';
import CircuitCard from '../../Components/CircuitCard/CircuitCard';
import FilterChips from '../../Components/FilterChips/FilterChips';
import SearchBar from '../../Components/SearchBar/SearchBar';
import PageLoader from '../../Components/PageLoader/PageLoader';
import { useF1Data } from '../../hooks/useF1Data';
import '../../styles/circuits.css';
import '../../styles/cards.css';

const sortOptions = [
  { id: 'calendar', label: 'Calendar order' },
  { id: 'length', label: 'Longest' },
  { id: 'corners', label: 'Most turns' },
];

function Circuits() {
  const { loading, error, refresh, circuits, seasonYear } = useF1Data();
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState('calendar');

  if (loading && circuits.length === 0) {
    return <PageLoader />;
  }

  if (error && circuits.length === 0) {
    return (
      <EmptyState
        icon="⚠️"
        title="Unable to load circuits"
        message={error}
        actionLabel="Retry"
        onAction={refresh}
      />
    );
  }

  const filteredCircuits = circuits.filter((circuit) => {
    const searchableText =
      `${circuit.name} ${circuit.city} ${circuit.country}`.toLowerCase();

    return searchableText.includes(searchTerm.toLowerCase());
  });

  const sortedCircuits = [...filteredCircuits];

  if (sortBy === 'length') {
    sortedCircuits.sort((a, b) => b.length - a.length);
  } else if (sortBy === 'corners') {
    sortedCircuits.sort((a, b) => b.corners - a.corners);
  }

  return (
    <div className="circuits-page">
      <header className="page-header">
        <h1 className="page-title">Circuits</h1>
        <p className="page-subtitle">
          {sortedCircuits.length} circuits · {seasonYear} season
        </p>
      </header>

      <SearchBar
        value={searchTerm}
        onChange={setSearchTerm}
        placeholder="Search circuits, cities or countries..."
      />

      <p className="sort-label">Sort by</p>
      <FilterChips
        options={sortOptions}
        selected={sortBy}
        onSelect={setSortBy}
      />

      {sortedCircuits.length === 0 ? (
        <EmptyState
          title="No circuits found"
          message="Try another circuit, city or country."
          actionLabel="Clear search"
          onAction={() => setSearchTerm('')}
        />
      ) : (
        <div className="circuits-grid">
          {sortedCircuits.map((circuit) => (
            <CircuitCard key={circuit.id} circuit={circuit} />
          ))}
        </div>
      )}
    </div>
  );
}

export default Circuits;

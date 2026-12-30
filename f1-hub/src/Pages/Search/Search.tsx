import { useMemo, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import SearchBar from '../../Components/SearchBar/SearchBar';
import EmptyState from '../../Components/EmptyState/EmptyState';
import PageLoader from '../../Components/PageLoader/PageLoader';
import { useF1Data } from '../../hooks/useF1Data';
import { buildSearchIndex, searchEntries } from '../../utils/searchIndex';
import '../../styles/search.css';
import '../../styles/controls.css';

const groups = [
  { type: 'driver', label: 'Drivers' },
  { type: 'team', label: 'Teams' },
  { type: 'race', label: 'Races' },
  { type: 'circuit', label: 'Circuits' },
];

const suggestions = ['hamilton', 'ferrari', 'monza', 'sprint', 'united states'];

function Search() {
  const { loading, error, refresh, drivers, constructorStandings, races, circuits } =
    useF1Data();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('q') || '';

  const searchIndex = useMemo(
    () =>
      buildSearchIndex({
        drivers,
        constructorStandings,
        races,
        circuits,
      }),
    [drivers, constructorStandings, races, circuits]
  );

  if (loading && drivers.length === 0) {
    return <PageLoader />;
  }

  if (error && drivers.length === 0) {
    return (
      <EmptyState
        icon="⚠️"
        title="Unable to load search index"
        message={error}
        actionLabel="Retry"
        onAction={refresh}
      />
    );
  }

  function handleChange(value: string) {
    setSearchParams(value ? { q: value } : {}, { replace: true });
  }

  const results = searchEntries(query, searchIndex);

  let content: ReactNode;

  if (query.trim() === '') {
    content = (
      <div>
        <p className="search-hint">Popular searches</p>
        <div className="suggestions">
          {suggestions.map((suggestion) => (
            <Link
              key={suggestion}
              to={`/search?q=${encodeURIComponent(suggestion)}`}
              className="chip"
            >
              {suggestion}
            </Link>
          ))}
        </div>
      </div>
    );
  } else if (results.length === 0) {
    content = (
      <EmptyState
        icon="🔍"
        title={`No results for “${query}”`}
        message="Check the spelling, or try a driver, team, race or circuit name."
        actionLabel="Clear search"
        onAction={() => handleChange('')}
      />
    );
  } else {
    content = (
      <div>
        <p className="search-summary">
          {results.length} {results.length === 1 ? 'result' : 'results'} for “
          {query}”
        </p>

        {groups.map((group) => {
          const items = results.filter((entry) => entry.type === group.type);

          if (items.length === 0) {
            return null;
          }

          return (
            <section className="search-group" key={group.type}>
              <h2 className="section-title">
                {group.label} ({items.length})
              </h2>

              <ul className="search-list">
                {items.map((entry) => (
                  <li key={entry.id}>
                    <Link to={entry.path} className="search-result">
                      <div>
                        <strong className="search-title">{entry.title}</strong>
                        <span className="search-subtitle">{entry.subtitle}</span>
                      </div>
                      <span className="search-arrow">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className="search-page">
      <header className="page-header">
        <h1 className="page-title">Search</h1>
        <p className="page-subtitle">
          Drivers, teams, races and circuits in one place
        </p>
      </header>

      <SearchBar
        id="search-input"
        value={query}
        onChange={handleChange}
        placeholder='Try "ferrari", "norris" or "united states"'
        autoFocus
      />

      <p className="search-hint">
        Tip: press <kbd>/</kbd> on any page to jump here
      </p>

      {content}
    </div>
  );
}

export default Search;

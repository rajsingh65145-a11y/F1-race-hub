import '../../styles/controls.css';

export interface FilterChipOption {
  id: string;
  label: string;
}

interface FilterChipsProps {
  options: FilterChipOption[];
  selected: string;
  onSelect: (id: string) => void;
}

function FilterChips({ options, selected, onSelect }: FilterChipsProps) {
  return (
    <div className="filter-chips">
      {options.map((option) => (
        <button
  key={option.id}
  className={`chip ${selected === option.id ? 'chip-active' : ''}`}
  onClick={() => onSelect(option.id)}
  aria-pressed={selected === option.id}
>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export default FilterChips;
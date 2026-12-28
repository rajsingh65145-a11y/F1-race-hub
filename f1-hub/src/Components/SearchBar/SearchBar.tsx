
import '../../styles/controls.css';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  id?: string;
  autoFocus?: boolean;
}

function SearchBar({
  value,
  onChange,
  placeholder,
  id,
  autoFocus,
}: SearchBarProps) {
  return (
    <input
      id={id}
      className="search-bar"
      type="text"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      autoFocus={autoFocus}
    />
  );
}

export default SearchBar;
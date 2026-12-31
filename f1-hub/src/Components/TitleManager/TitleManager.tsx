import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useF1Data } from '../../hooks/useF1Data';

const sectionTitles: Record<string, string> = {
  drivers: 'Drivers',
  teams: 'Teams',
  calendar: 'Race Calendar',
  standings: 'Championship',
  circuits: 'Circuits',
  compare: 'Compare',
  live: 'Live Race',
  garage: 'My Garage',
  search: 'Search',
  login: 'Sign In',
  register: 'Register',
  'forgot-password': 'Forgot Password',
  admin: 'Admin Dashboard',
};

function getTitle(
  pathname: string,
  findName: (section: string, id: string) => string | null
): string {
  const parts = pathname.split('/').filter(Boolean);
  const section = parts[0];
  const id = parts[1];

  if (!section) {
    return 'Home';
  }

  if (!sectionTitles[section]) {
    return 'Page not found';
  }

  if (id) {
    const name = findName(section, id);
    return name || sectionTitles[section];
  }

  return sectionTitles[section];
}

function TitleManager() {
  const { pathname } = useLocation();
  const { circuits, drivers, races, teams } = useF1Data();

  function findName(section: string, id: string): string | null {
    let item: { name: string } | undefined;

    if (section === 'drivers') {
      item = drivers.find((d) => d.id === id);
    } else if (section === 'teams') {
      item = teams.find((t) => t.id === id);
    } else if (section === 'calendar') {
      item = races.find((r) => r.id === id);
    } else if (section === 'circuits') {
      item = circuits.find((c) => c.id === id);
    }

    return item ? item.name : null;
  }

  const title = getTitle(pathname, findName);

  useEffect(() => {
    document.title = title === 'Home' ? 'F1 Race Hub' : `${title} · F1 Race Hub`;
  }, [title]);

  return (
    <p className="visually-hidden" role="status" aria-live="polite">
      {title}
    </p>
  );
}

export default TitleManager;

import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useF1Data } from '../../hooks/useF1Data';

const SITE_ORIGIN = 'https://f1-race-hub-f1-hub-ho8h.vercel.app';
const HOME_TITLE = 'F1 Hub – Formula 1 Dashboard | Drivers, Teams & Race Results';
const DEFAULT_DESCRIPTION =
  'Explore Formula 1 driver and constructor standings, team profiles, race calendar, circuit guides, head-to-head comparisons, and live race simulation on F1 Hub.';
const AUTH_ROUTES = new Set(['/login', '/register', '/forgot-password']);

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

const sectionDescriptions: Record<string, string> = {
  drivers: 'Browse Formula 1 drivers, career stats, season points, wins, poles, and team details on F1 Hub.',
  teams: 'Explore Formula 1 constructors, team lineups, championship points, and season performance on F1 Hub.',
  calendar: 'View the full Formula 1 race calendar, circuit locations, session dates, and weekend results on F1 Hub.',
  standings: 'Track live Formula 1 Driver and Constructor Championship standings, points progression, and title battles.',
  circuits: 'Discover Formula 1 circuits with track layouts, lap distances, corner counts, and race history.',
  compare: 'Compare Formula 1 drivers head-to-head across points, wins, poles, podiums, and season performance.',
  live: 'Follow a simulated live Formula 1 race with real-time leaderboard updates, tyre strategies, and race events.',
  garage: 'Manage your saved Formula 1 favorite drivers and teams in My Garage on F1 Hub.',
  search: 'Search across Formula 1 drivers, constructors, circuits, and Grand Prix races on F1 Hub.',
  login: 'Sign in to your F1 Hub account to access your personalized Formula 1 dashboard and garage.',
  register: 'Create an F1 Hub account to explore Formula 1 standings, drivers, teams, and race data.',
  'forgot-password': 'Reset your F1 Hub account password.',
  admin: 'F1 Hub administration dashboard.',
};

function updateMetaContent(selector: string, content: string) {
  const element = document.querySelector(selector);
  if (element) {
    element.setAttribute('content', content);
  }
}

function updateCanonicalHref(href: string) {
  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) {
    canonical.setAttribute('href', href);
  }
}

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
  const { pathname, state } = useLocation();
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
  const section = pathname.split('/').filter(Boolean)[0];
  const pageTitle = title === 'Home' ? HOME_TITLE : `${title} · F1 Hub`;
  const pageDescription =
    (section && sectionDescriptions[section]) || DEFAULT_DESCRIPTION;
  const normalizedPath =
    pathname === '/' ? '/' : pathname.replace(/\/+$/, '') || '/';
  const redirectFrom = (state as { from?: string } | null)?.from;
  const rawCanonicalPath =
    AUTH_ROUTES.has(normalizedPath) &&
    typeof redirectFrom === 'string' &&
    redirectFrom.startsWith('/')
      ? redirectFrom
      : normalizedPath;
  const canonicalPath =
    rawCanonicalPath === '/' ? '/' : rawCanonicalPath.replace(/\/+$/, '') || '/';
  const canonicalUrl = `${SITE_ORIGIN}${canonicalPath}`;

  useEffect(() => {
    document.title = pageTitle;
    updateMetaContent('meta[name="description"]', pageDescription);
    updateMetaContent('meta[property="og:title"]', pageTitle);
    updateMetaContent('meta[property="og:description"]', pageDescription);
    updateMetaContent('meta[property="og:url"]', canonicalUrl);
    updateMetaContent('meta[name="twitter:title"]', pageTitle);
    updateMetaContent('meta[name="twitter:description"]', pageDescription);
    updateCanonicalHref(canonicalUrl);
  }, [pageTitle, pageDescription, canonicalUrl]);

  return (
    <p className="visually-hidden" role="status" aria-live="polite">
      {title}
    </p>
  );
}

export default TitleManager;

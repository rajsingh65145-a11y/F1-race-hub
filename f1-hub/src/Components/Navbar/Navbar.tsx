import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import '../../styles/navbar.css';
import '../../styles/auth.css';

const navLinks = [
  { path: '/', label: 'Home' },
  { path: '/drivers', label: 'Drivers' },
  { path: '/teams', label: 'Teams' },
  { path: '/calendar', label: 'Calendar' },
  { path: '/standings', label: 'Standings' },
  { path: '/circuits', label: 'Circuits' },
  { path: '/compare', label: 'Compare' },
  { path: '/live', label: 'Live' },
  { path: '/garage', label: 'Garage' },
  { path: '/search', label: 'Search' },
];

function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    setIsOpen(false);
    await logout();
    navigate('/');
  }

  return (
    <nav className="navbar" aria-label="Main navigation">
      <div className="navbar-container">
        <span className="navbar-logo">F1 RACE HUB</span>

        <button
          className="navbar-toggle"
          onClick={() => setIsOpen(!isOpen)}
          aria-expanded={isOpen}
          aria-controls="main-menu"
        >
          {isOpen ? 'Close' : 'Menu'}
        </button>

        <ul
          id="main-menu"
          className={`navbar-links ${isOpen ? 'navbar-links-open' : ''}`}
        >
          {navLinks.map((link) => (
            <li key={link.path}>
              <NavLink
                to={link.path}
                className={({ isActive }) => (isActive ? 'active' : '')}
                onClick={() => setIsOpen(false)}
              >
                {link.label}
              </NavLink>
            </li>
          ))}

          {isAdmin && (
            <li>
              <NavLink
                to="/admin"
                className={({ isActive }) => (isActive ? 'active' : '')}
                onClick={() => setIsOpen(false)}
              >
                Admin
              </NavLink>
            </li>
          )}

          {isAuthenticated && user ? (
            <li className="navbar-auth">
              <span className="navbar-user-badge">{user.username}</span>
              <button
                type="button"
                className="navbar-logout-btn"
                onClick={() => void handleLogout()}
              >
                Logout
              </button>
            </li>
          ) : (
            <>
              <li>
                <NavLink
                  to="/login"
                  className={({ isActive }) => (isActive ? 'active' : '')}
                  onClick={() => setIsOpen(false)}
                >
                  Login
                </NavLink>
              </li>
              <li>
                <NavLink
                  to="/register"
                  className={({ isActive }) => (isActive ? 'active' : '')}
                  onClick={() => setIsOpen(false)}
                >
                  Register
                </NavLink>
              </li>
            </>
          )}
        </ul>
      </div>
    </nav>
  );
}

export default Navbar;

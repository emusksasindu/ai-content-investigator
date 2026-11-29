import { NavLink, Outlet } from "react-router-dom";

export default function App() {
  const linkClass = ({ isActive }: { isActive: boolean }) => (isActive ? "active" : undefined);
  return (
    <div className="layout">
      <nav className="nav">
        <NavLink to="/" end className={linkClass}>Dashboard</NavLink>
        <NavLink to="/investigations" className={linkClass}>Investigations</NavLink>
        <NavLink to="/findings" className={linkClass}>Findings</NavLink>
      </nav>
      <Outlet />
    </div>
  );
}

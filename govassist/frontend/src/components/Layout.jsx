import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../AuthContext'

export function Brand({ light }) {
  return (
    <div className={`brand ${light ? 'brand-light' : ''}`}>
      <div className="brand-mark">
        <span />
      </div>
      <div>
        <div className="brand-name">GovAssist</div>
        <div className="brand-sub">Multilingual Citizen Services</div>
      </div>
    </div>
  )
}

export default function Layout({ nav, title }) {
  const { auth, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  const doLogout = async () => {
    await logout()
    navigate('/login')
  }

  return (
    <div className="shell">
      <div className="tricolor" />
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <Brand light />
        <div className="sidebar-title">{title}</div>
        <nav>
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)} className="nav-item">
              <span className="nav-icon">{n.icon}</span>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="me">
            <div className="avatar">{(auth?.user?.name || 'U')[0].toUpperCase()}</div>
            <div className="me-text">
              <div className="me-name">{auth?.user?.name}</div>
              <div className="me-role">{auth?.role === 'admin' ? 'Administrator' : auth?.user?.email}</div>
            </div>
          </div>
          <button className="btn btn-ghost-light w-full" onClick={doLogout}>
            Log out
          </button>
        </div>
      </aside>
      <button className="menu-toggle" onClick={() => setOpen(!open)} aria-label="Menu">
        ☰
      </button>
      {open && <div className="backdrop" onClick={() => setOpen(false)} />}
      <main className="main">
        <Outlet />
      </main>
    </div>
  )
}

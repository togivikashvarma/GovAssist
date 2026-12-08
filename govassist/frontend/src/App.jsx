import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './AuthContext'
import Login from './pages/Login'
import Layout from './components/Layout'
import Chat from './pages/user/Chat'
import Schemes from './pages/user/Schemes'
import Profile from './pages/user/Profile'
import Analytics from './pages/admin/Analytics'
import Users from './pages/admin/Users'
import History from './pages/admin/History'
import Settings from './pages/admin/Settings'

function Protected({ role, children }) {
  const { auth } = useAuth()
  if (!auth) return <Navigate to="/login" replace />
  if (auth.role !== role) return <Navigate to={auth.role === 'admin' ? '/admin' : '/app'} replace />
  return children
}

const userNav = [
  { to: '/app', label: 'Assistant', icon: '💬', end: true },
  { to: '/app/schemes', label: 'Schemes & Services', icon: '🏛️' },
  { to: '/app/profile', label: 'My Profile', icon: '👤' },
]

const adminNav = [
  { to: '/admin', label: 'History Analytics', icon: '📊', end: true },
  { to: '/admin/users', label: 'User Management', icon: '👥' },
  { to: '/admin/history', label: 'Query History', icon: '🗂️' },
  { to: '/admin/settings', label: 'Gemini API Key', icon: '🔑' },
]

export default function App() {
  const { auth } = useAuth()
  return (
    <Routes>
      <Route path="/login" element={auth ? <Navigate to={auth.role === 'admin' ? '/admin' : '/app'} /> : <Login />} />
      <Route
        path="/app"
        element={
          <Protected role="user">
            <Layout nav={userNav} title="Citizen Portal" />
          </Protected>
        }
      >
        <Route index element={<Chat />} />
        <Route path="schemes" element={<Schemes />} />
        <Route path="profile" element={<Profile />} />
      </Route>
      <Route
        path="/admin"
        element={
          <Protected role="admin">
            <Layout nav={adminNav} title="Admin Console" />
          </Protected>
        }
      >
        <Route index element={<Analytics />} />
        <Route path="users" element={<Users />} />
        <Route path="history" element={<History />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}

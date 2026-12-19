import '@fontsource-variable/figtree'
import { StrictMode, useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Link, Redirect, Route, Switch, useLocation } from 'wouter'
import { Activity } from './Activity'
import { api } from './api'
import { Icon, type IconName } from './icons'
import logo from './logo.svg'
import { REPO, Settings, SPONSOR } from './Settings'
import { StreamPage } from './StreamPage'
import { Streams } from './Streams'
import './styles.css'
import { Traffic } from './Traffic'

type User = { email: string; version: string }

function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try {
      onLogin(await api<User>('/login', 'POST', { email: form.get('email'), password: form.get('password') }))
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <img src={logo} alt="castnody" width={210} height={52} />
      <form onSubmit={submit}>
        <label>Email<input name="email" type="email" autoComplete="username" required autoFocus /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>Sign in</button>
      </form>
      <a className="source" href={REPO}>Source code</a>
    </main>
  )
}

const pages: [group: string, links: [href: string, label: string, icon: IconName][]][] = [
  ['Streaming', [['/', 'Streams', 'streams'], ['/traffic', 'Traffic', 'traffic'], ['/activity', 'Activity', 'activity']]],
  ['Manage', [['/settings', 'Settings', 'settings']]],
]

function Sidebar({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [path] = useLocation()
  const current = (href: string) => path === href || (href === '/' && path.startsWith('/streams/'))
  return (
    <nav className="sidebar" aria-label="Main">
      <Link href="/" className="brand" aria-label="Castnody home">
        <img src={logo} alt="" width={113} height={28} /><span>v{user.version}</span>
      </Link>
      <div className="nav-groups">
        {pages.map(([group, links]) => (
          <div key={group}>
            <p>{group}</p>
            {links.map(([href, label, icon]) => (
              <Link key={href} href={href} className="nav-item" aria-current={current(href) ? 'page' : undefined}>
                <span className="tile"><Icon name={icon} /></span>{label}
              </Link>
            ))}
          </div>
        ))}
      </div>
      <div className="nav-foot">
        <a href={REPO} className="nav-item"><span className="tile"><Icon name="code" /></span>Source code</a>
        <a href={SPONSOR} className="nav-item"><span className="tile"><Icon name="heart" /></span>Sponsor</a>
      </div>
      <div className="account">
        <span title={user.email}>{user.email}</span>
        <button className="quiet" onClick={onSignOut}>Sign out</button>
      </div>
    </nav>
  )
}

function App() {
  const [user, setUser] = useState<User | null>()

  useEffect(() => {
    const signedOut = () => setUser(null)
    window.addEventListener('signed-out', signedOut)
    api<User>('/me').then(setUser, signedOut)
    return () => window.removeEventListener('signed-out', signedOut)
  }, [])

  if (user === undefined) return null
  if (user === null) return <Login onLogin={setUser} />

  return (
    <div className="app">
      <Sidebar user={user} onSignOut={() => api('/logout', 'POST').finally(() => setUser(null))} />
      <Switch>
        <Route path="/" component={Streams} />
        <Route path="/streams/:id">{({ id }) => <StreamPage key={id} id={id} />}</Route>
        <Route path="/streams/:id/:tab">{({ id, tab }) => <StreamPage key={id} id={id} tab={tab} />}</Route>
        <Route path="/traffic" component={Traffic} />
        <Route path="/activity" component={Activity} />
        <Route path="/settings"><Settings version={user.version} /></Route>
        <Route><Redirect to="/" /></Route>
      </Switch>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

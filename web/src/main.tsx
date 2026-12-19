import '@fontsource-variable/figtree'
import { StrictMode, useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Link, Redirect, Route, Switch } from 'wouter'
import { Activity } from './Activity'
import { api } from './api'
import logo from './logo.svg'
import { REPO, Settings } from './Settings'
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

const navClass = (active: boolean) => (active ? 'current' : '')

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
    <>
      <nav className="top">
        <Link href="/" aria-label="Castnody home"><img src={logo} alt="" width={129} height={32} /></Link>
        <div className="links">
          <Link href="/" className={navClass}>Streams</Link>
          <Link href="/traffic" className={navClass}>Traffic</Link>
          <Link href="/activity" className={navClass}>Activity</Link>
          <Link href="/settings" className={navClass}>Settings</Link>
        </div>
        <span className="who">{user.email}</span>
        <button className="quiet" onClick={() => api('/logout', 'POST').finally(() => setUser(null))}>Sign out</button>
      </nav>
      <Switch>
        <Route path="/" component={Streams} />
        <Route path="/streams/:id">{({ id }) => <StreamPage key={id} id={id} />}</Route>
        <Route path="/traffic" component={Traffic} />
        <Route path="/activity" component={Activity} />
        <Route path="/settings"><Settings version={user.version} /></Route>
        <Route><Redirect to="/" /></Route>
      </Switch>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

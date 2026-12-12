import { useQueries, useQuery } from '@tanstack/react-query'
import { Link, Navigate, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { apiRequest, beginSessionGeneration, clearCsrfToken, getBackendHealth, getCurrentUser, publishSessionChange, type SessionUser } from './lib/api'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import './App.css'
import { AgreementDetailPage, AgreementsPage, ListingOffersPage, OfferForm, OffersPage, OrderDetailPage, OrdersPage } from './TradingPages'
import { ShipmentPage, TransportationPage } from './TransportPages'
import { useTranslation } from 'react-i18next'
import { LanguageSwitcher } from './lib/LanguageSwitcher'
import { ProduceImage } from './lib/ProduceImage'

const benefits = [
  { number: '01', title: 'landing.benefit1Title', detail: 'landing.benefit1Text' },
  { number: '02', title: 'landing.benefit2Title', detail: 'landing.benefit2Text' },
  { number: '03', title: 'landing.benefit3Title', detail: 'landing.benefit3Text' },
]

function BackendStatus() {
  const { t } = useTranslation()
  const health = useQuery({
    queryKey: ['backend-health'],
    queryFn: getBackendHealth,
    refetchInterval: 30_000,
    retry: 1,
  })
  const connected = health.data?.status === 'UP'
  const label = health.isPending
    ? t('landing.backendChecking')
    : connected
      ? t('landing.backendConnected')
      : t('landing.backendUnavailable')

  return (
    <div className="connection" role="status" aria-live="polite">
      <span className={`connection-dot ${connected ? 'is-up' : ''}`} aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link className={`brand ${light ? 'brand-light' : ''}`} to="/" aria-label="AgriConnentor home">
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" fill="none">
          <path d="M7 23.8C7 13.6 13.1 7.8 25 6.5c-.8 11.7-6.7 18-17 17.3Z" />
          <path d="M8 25c3.8-5.5 8.5-9.7 14.3-12.8" />
        </svg>
      </span>
      <span>agri<span className="brand-accent">connector</span></span>
    </Link>
  )
}

function FieldIllustration() {
  return (
    <div className="field-art" role="img" aria-label="Illustration of a thriving green field">
      <div className="sun-halo" />
      <div className="art-note note-top"><span className="note-icon">✳</span><span><strong>Grown with care</strong><small>Rooted in the community</small></span></div>
      <div className="field-lines field-lines-back" />
      <div className="field-lines field-lines-front" />
      <div className="crop crop-one"><span /><i /><b /></div>
      <div className="crop crop-two"><span /><i /><b /></div>
      <div className="crop crop-three"><span /><i /><b /></div>
      <div className="art-note note-bottom"><span className="note-icon note-icon-warm">↗</span><span><strong>Better connections</strong><small>From soil to storefront</small></span></div>
      <span className="art-sparkle sparkle-one">✳</span>
      <span className="art-sparkle sparkle-two">✦</span>
    </div>
  )
}

function HomePage() {
  const { t } = useTranslation()
  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <Brand />
      <nav className="main-nav" aria-label={t('nav.main')}>
            <a href="#how-it-works">{t('landing.howItWorks')}</a>
            <a href="#our-approach">{t('landing.approach')}</a>
          </nav>
          <div className="header-auth"><LanguageSwitcher /><Link to="/login">{t('nav.login')}</Link><Link className="button button-primary" to="/register">{t('landing.join')}</Link></div>
          <a className="header-cta" href="#how-it-works">{t('landing.explore')} <span aria-hidden="true">↗</span></a>
        </div>
      </header>

      <main>
        <section className="hero-section">
          <div className="hero-copy">
            <div className="eyebrow"><span /> {t('landing.eyebrow')}</div>
            <h1>{t('landing.headline')}</h1>
            <p className="hero-description">{t('landing.description')}</p>
            <div className="hero-actions">
              <Link className="button button-primary" to="/marketplace">{t('landing.exploreMarketplace')}</Link>
              <a className="text-link" href="#our-approach">{t('landing.approach')} <span aria-hidden="true">↓</span></a>
            </div>
          <div className="hero-footnote"><span className="footnote-mark">✳</span><span>{t('landing.builtAround')}</span></div>
          </div>
          <FieldIllustration />
        </section>

        <section className="values-strip" id="our-approach" aria-label={t('landing.approach')}>
          <div><span className="value-icon">✳</span><span>{t('landing.rootedInTrust')}</span></div>
          <div><span className="value-icon">⌁</span><span>{t('landing.realConnections')}</span></div>
          <div><span className="value-icon">↗</span><span>{t('landing.opportunity')}</span></div>
        </section>

        <section className="how-section" id="how-it-works">
          <div className="section-heading">
            <div>
            <div className="eyebrow eyebrow-muted"><span /> {t('landing.eyebrow')}</div>
              <h2>{t('landing.sectionTitle')}</h2>
            </div>
            <p>{t('landing.description')}</p>
          </div>
          <div className="benefit-grid">
            {benefits.map((benefit) => (
              <article className="benefit-card" key={benefit.number}>
                <span className="benefit-number">{benefit.number}</span>
                <h3>{t(benefit.title)}</h3>
                <p>{t(benefit.detail)}</p>
                <span className="card-arrow" aria-hidden="true">↗</span>
              </article>
            ))}
          </div>
        </section>

        <section className="connection-banner">
          <div><span className="eyebrow eyebrow-light"><span /> {t('landing.foundation')}</span><h2>{t('landing.bannerTitle')}</h2><div className="hero-actions"><Link className="button button-primary" to="/register">{t('nav.createAccount')}</Link><Link className="text-link" to="/login">{t('nav.login')}</Link></div></div>
          <BackendStatus />
        </section>
      </main>

      <footer className="site-footer">
        <Brand light />
        <span>{t('landing.footer')}</span>
        <span className="footer-location">{t('landing.madeForIndia')} <span aria-hidden="true">✳</span></span>
      </footer>
    </>
  )
}

export default function App() {
  return <SessionIdentityCoordinator><Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/register" element={<AuthPage mode="register" />} />
    <Route path="/marketplace" element={<Protected><RoleGate roles={['SELLER', 'BUYER']}><MarketplacePage /></RoleGate></Protected>} />
    <Route path="/marketplace/:id" element={<Protected><RoleGate roles={['SELLER', 'BUYER']}><MarketplaceDetailPage /></RoleGate></Protected>} />
    <Route path="/prices" element={<Protected><PricesPage /></Protected>} />
    <Route path="/alerts" element={<Protected><RoleGate roles={['SELLER']}><AlertsPage /></RoleGate></Protected>} />
    <Route path="/notifications" element={<Protected><NotificationsPage /></Protected>} />
    <Route path="/payments" element={<Protected><PaymentsPage /></Protected>} />
    <Route path="/admin" element={<Protected><RoleGate roles={['ADMIN']}><AdminPage /></RoleGate></Protected>} />
    <Route path="/dashboard" element={<Protected><DashboardPage /></Protected>} />
    <Route path="/profile" element={<Protected><ProfilePage /></Protected>} />
    <Route path="/listings" element={<Protected><RoleGate roles={['SELLER']}><ListingsPage /></RoleGate></Protected>} />
    <Route path="/listings/new" element={<Protected><RoleGate roles={['SELLER']}><ListingForm /></RoleGate></Protected>} />
    <Route path="/listings/:id/edit" element={<Protected><RoleGate roles={['SELLER']}><ListingForm /></RoleGate></Protected>} />
    <Route path="/listings/:id/offers" element={<Protected><RoleGate roles={['SELLER']}><ListingOffersPage /></RoleGate></Protected>} />
    <Route path="/offers" element={<Protected><RoleGate roles={['BUYER']}><OffersPage /></RoleGate></Protected>} />
    <Route path="/agreements" element={<Protected><RoleGate roles={['SELLER', 'BUYER']}><AgreementsPage /></RoleGate></Protected>} />
    <Route path="/agreements/:id" element={<Protected><RoleGate roles={['SELLER', 'BUYER']}><AgreementDetailPage /></RoleGate></Protected>} />
    <Route path="/orders" element={<Protected><RoleGate roles={['SELLER', 'BUYER']}><OrdersPage /></RoleGate></Protected>} />
    <Route path="/orders/:id" element={<Protected><RoleGate roles={['SELLER', 'BUYER']}><OrderDetailPage /></RoleGate></Protected>} />
    <Route path="/transport" element={<Protected><TransportationPage /></Protected>} />
    <Route path="/shipments/:id" element={<Protected><RoleGate roles={['SELLER', 'BUYER', 'TRANSPORTER']}><ShipmentPage /></RoleGate></Protected>} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></SessionIdentityCoordinator>
}

type Workspace = 'seller' | 'buyer' | 'transporter' | 'admin'
const SessionSyncContext = createContext(false)
const AuthenticatedUserContext = createContext<SessionUser | null>(null)
const WorkspaceContext = createContext<{ workspace: Workspace; setWorkspace: (workspace: Workspace) => void }>({ workspace: 'seller', setWorkspace: () => undefined })

async function replaceAuthenticatedSession(client: ReturnType<typeof useQueryClient>, user: SessionUser | null): Promise<void> {
  beginSessionGeneration()
  await client.cancelQueries()
  client.clear()
  clearCsrfToken()
  client.setQueryData(['session'], user)
  publishSessionChange()
}

function SessionIdentityCoordinator({ children }: { children: React.ReactNode }) {
  const client = useQueryClient()
  const [checking, setChecking] = useState(false)
  const running = useRef(false)

  useEffect(() => {
    const revalidate = async () => {
      if (document.visibilityState === 'hidden' || running.current) return
      running.current = true
      setChecking(true)
      const previous = client.getQueryData<SessionUser | null>(['session'])
      beginSessionGeneration()
      clearCsrfToken()
      try {
        await client.cancelQueries()
        const current = await getCurrentUser()
        const identityChanged = previous !== undefined && (previous?.id !== current?.id ||
          previous?.email !== current?.email || previous?.fullName !== current?.fullName ||
          JSON.stringify(previous?.roles ?? []) !== JSON.stringify(current?.roles ?? []) ||
          JSON.stringify(previous?.permissions ?? []) !== JSON.stringify(current?.permissions ?? []))
        if (identityChanged) client.clear()
        client.setQueryData(['session'], current)
        if (!identityChanged) {
          await client.invalidateQueries({ refetchType: 'active', predicate: query => query.queryKey[0] !== 'session' })
        }
      } catch {
        await client.cancelQueries()
        client.clear()
        client.setQueryData(['session'], null)
      } finally {
        setChecking(false)
        running.current = false
      }
    }
    const onVisibility = () => { if (document.visibilityState === 'visible') void revalidate() }
    const onStorage = (event: StorageEvent) => { if (event.key === 'agriconnentor.auth-change') void revalidate() }
    window.addEventListener('focus', revalidate)
    window.addEventListener('agriconnentor:session-change', revalidate)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('focus', revalidate)
      window.removeEventListener('agriconnentor:session-change', revalidate)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [client])

  return <SessionSyncContext.Provider value={checking}>{children}</SessionSyncContext.Provider>
}

function RoleGate({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const user = useContext(AuthenticatedUserContext)
  const { t } = useTranslation()
  if (!user || !roles.some(role => user.roles.includes(role))) {
    return <main className="app-page"><section className="empty-state"><h1>{t('common.accessDeniedTitle')}</h1><p>{t('common.accessDenied')}</p><Link className="button button-primary" to="/dashboard">{t('nav.dashboard')}</Link></section></main>
  }
  return children
}

function NavigationLinks({ items, compact = false }: { items: { path: string; label: string; icon: string; end?: boolean }[]; compact?: boolean }) {
  return <nav className={compact ? 'app-navigation compact' : 'app-navigation'} aria-label="Main navigation">
    {items.map(item => <NavLink key={item.path} to={item.path} end={item.end} className={({ isActive }) => `app-nav-link${isActive ? ' active' : ''}`}>
      <span className="nav-icon" aria-hidden="true">{item.icon}</span><span>{item.label}</span>
    </NavLink>)}
  </nav>
}

function AppHeader({ user }: { user?: SessionUser | null }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const navigate = useNavigate()
  const { workspace, setWorkspace } = useContext(WorkspaceContext)
  const logout = useMutation({ mutationFn: () => apiRequest('/api/v1/auth/logout', { method: 'POST' }), onSuccess: async () => { await replaceAuthenticatedSession(client, null); navigate('/') } })

  if (!user) {
    return <header className="public-app-header"><Brand /><nav aria-label={t('nav.main')}><Link to="/login">{t('nav.login')}</Link><Link className="button button-primary" to="/register">{t('nav.createAccount')}</Link></nav><LanguageSwitcher /></header>
  }

  const dual = user.roles.includes('SELLER') && user.roles.includes('BUYER')
  const roleKey = workspace === 'transporter' ? 'transporter' : workspace
  const roleLabel = workspace === 'admin' ? t('nav.admin') : t('auth.' + roleKey)
  const sellerItems = [
    { path: '/dashboard', label: t('nav.dashboard'), icon: '⌂', end: true },
    { path: '/listings', label: t('nav.produce'), icon: '◉' },
    { path: '/prices', label: t('nav.prices'), icon: '↗' },
    { path: '/alerts', label: t('nav.alerts'), icon: '!' },
    { path: '/agreements', label: t('nav.agreements'), icon: '≋' },
    { path: '/orders', label: t('nav.salesOrders'), icon: '▤' },
    { path: '/transport', label: t('nav.transport'), icon: '➜' },
    { path: '/payments', label: t('nav.payments'), icon: '₹' },
    { path: '/notifications', label: t('nav.notifications'), icon: '●' },
    { path: '/profile', label: t('nav.profile'), icon: '○' },
  ]
  const buyerItems = [
    { path: '/dashboard', label: t('nav.dashboard'), icon: '⌂', end: true },
    { path: '/marketplace', label: t('nav.marketplace'), icon: '◉' },
    { path: '/prices', label: t('nav.prices'), icon: '↗' },
    { path: '/offers', label: t('nav.offers'), icon: '≋' },
    { path: '/agreements', label: t('nav.agreements'), icon: '≋' },
    { path: '/orders', label: t('nav.purchaseOrders'), icon: '▤' },
    { path: '/transport', label: t('nav.trackDelivery'), icon: '➜' },
    { path: '/payments', label: t('nav.payments'), icon: '₹' },
    { path: '/notifications', label: t('nav.notifications'), icon: '●' },
    { path: '/profile', label: t('nav.profile'), icon: '○' },
  ]
  const transporterItems = [
    { path: '/dashboard', label: t('nav.dashboard'), icon: '⌂', end: true },
    { path: '/transport#vehicles', label: t('nav.vehicles'), icon: '▣' },
    { path: '/transport#assignments', label: t('nav.transportRequests'), icon: '➜' },
    { path: '/transport#shipments', label: t('nav.activeDeliveries'), icon: '↗' },
    { path: '/payments', label: t('nav.freightPayments'), icon: '₹' },
    { path: '/notifications', label: t('nav.notifications'), icon: '●' },
    { path: '/profile', label: t('nav.profile'), icon: '○' },
  ]
  const items = workspace === 'admin' ? [{ path: '/admin', label: t('nav.admin'), icon: '⚙' }] : workspace === 'seller' ? sellerItems : workspace === 'buyer' ? buyerItems : transporterItems
  const initials = user.fullName.trim().split(/\s+/).slice(0, 2).map(name => name[0]?.toLocaleUpperCase()).join('')
  return <>
    <aside className="app-sidebar">
      <Brand />
      <div className="sidebar-account"><span className="role-chip">{roleLabel}</span><strong>{user.fullName}</strong><small>{user.email}</small></div>
      {dual && <div className="workspace-switch" aria-label={t('dashboard.workspaceSwitch')}>
        <button aria-pressed={workspace === 'buyer'} onClick={() => { setWorkspace('buyer'); navigate('/dashboard') }}>{t('nav.buying')}</button>
        <button aria-pressed={workspace === 'seller'} onClick={() => { setWorkspace('seller'); navigate('/dashboard') }}>{t('nav.selling')}</button>
      </div>}
      <NavigationLinks items={items} />
      {user.roles.includes('ADMIN') && <NavigationLinks items={[{ path: '/admin', label: t('nav.admin'), icon: '⚙' }]} />}
      <button className="button button-quiet sidebar-logout" disabled={logout.isPending} onClick={() => logout.mutate()}>{t('nav.logout')}</button>
    </aside>
    <header className="desktop-app-topbar">
      <div><span className="topbar-caption">{t('nav.dashboard')}</span><strong>{roleLabel}</strong></div>
      <div className="topbar-actions"><LanguageSwitcher /><Link className="notification-link" to="/notifications" aria-label={t('nav.notifications')}>{t('nav.notifications')}<UnreadNotificationBadge /></Link>
        <details className="account-menu"><summary aria-label={t('nav.profile')}>{initials || '•'}</summary><div className="profile-popover"><strong>{user.fullName}</strong><span>{user.email}</span><Link to="/profile">{t('nav.profile')}</Link><button className="button button-quiet" disabled={logout.isPending} onClick={() => logout.mutate()}>{t('nav.logout')}</button></div></details>
      </div>
    </header>
    <header className="mobile-app-header"><Brand /><span className="role-chip">{roleLabel}</span>
      {dual && <div className="workspace-switch mobile-workspace-switch" aria-label={t('dashboard.workspaceSwitch')}><button aria-pressed={workspace === 'buyer'} onClick={() => { setWorkspace('buyer'); navigate('/dashboard') }}>{t('nav.buying')}</button><button aria-pressed={workspace === 'seller'} onClick={() => { setWorkspace('seller'); navigate('/dashboard') }}>{t('nav.selling')}</button></div>}
      <details className="mobile-menu"><summary>{t('common.menu')}</summary><NavigationLinks items={items} compact /></details>
      <LanguageSwitcher /><details className="mobile-profile"><summary aria-label={t('nav.profile')}>{initials || '•'}</summary><div className="profile-popover"><strong>{user.fullName}</strong><span>{user.email}</span><Link to="/profile">{t('nav.profile')}</Link><button className="button button-quiet" disabled={logout.isPending} onClick={() => logout.mutate()}>{t('nav.logout')}</button></div></details>
    </header>
  </>
}

function Protected({ children }: { children: React.ReactNode }) {
  const checking = useContext(SessionSyncContext)
  const session = useQuery({ queryKey: ['session'], queryFn: getCurrentUser, retry: false })
  const { t } = useTranslation()
  if (checking) return <main className="app-page"><p>{t('common.checkingSession')}</p></main>
  if (session.isPending) return <main className="app-page"><p>{t('common.restoringSession')}</p></main>
  if (!session.data) return <Navigate to="/login" replace />
  return <AuthenticatedUserContext.Provider value={session.data}><UserSessionShell key={session.data.id} user={session.data}>{children}</UserSessionShell></AuthenticatedUserContext.Provider>
}

function UserSessionShell({ user, children }: { user: SessionUser; children: React.ReactNode }) {
  const defaultWorkspace: Workspace = user.roles.includes('SELLER') ? 'seller' : user.roles.includes('BUYER') ? 'buyer' : user.roles.includes('TRANSPORTER') ? 'transporter' : 'admin'
  const [selectedWorkspace, setSelectedWorkspace] = useState<Workspace>(defaultWorkspace)
  const authorized = (candidate: Workspace) => user.roles.includes(candidate === 'transporter' ? 'TRANSPORTER' : candidate.toUpperCase())
  const workspace = authorized(selectedWorkspace) ? selectedWorkspace : defaultWorkspace
  const setWorkspace = (candidate: Workspace) => { if (authorized(candidate)) setSelectedWorkspace(candidate) }
  return <WorkspaceContext.Provider value={{ workspace, setWorkspace }}><div className="app-shell"><AppHeader user={user} /><div className="app-main">{children}</div></div></WorkspaceContext.Provider>
}
function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const client = useQueryClient()
  const registration = mode === 'register'
  const mutation = useMutation({
    mutationFn: async (form: HTMLFormElement) => {
      const data = new FormData(form)
      const body = Object.fromEntries(data.entries())
      const result = await apiRequest<SessionUser>(`/api/v1/auth/${registration ? 'register' : 'login'}`, { method: 'POST', body: JSON.stringify(body) })
      return result
    },
    onSuccess: async (user) => {
      if (registration) navigate('/login')
      else { await replaceAuthenticatedSession(client, user); navigate('/dashboard') }
    },
  })
  return <><AppHeader user={null} /><main className="app-page narrow"><p className="eyebrow eyebrow-muted"><span /> {t('auth.account')}</p><h1>{registration ? t('auth.registerTitle') : t('auth.loginTitle')}</h1><p className="page-intro">{registration ? t('auth.registerIntro') : t('auth.loginIntro')}</p>
    <form className="form-card" onSubmit={(event) => { event.preventDefault(); mutation.mutate(event.currentTarget) }}>
      {registration && <><label>{t('auth.fullName')}<input name="fullName" required minLength={2} maxLength={120} autoComplete="name" /></label><label>{t('auth.phoneOptional')}<input name="phone" inputMode="tel" autoComplete="tel" /></label><label>{t('auth.accountType')}<select name="accountType" required defaultValue="SELLER"><option value="SELLER">{t('auth.seller')}</option><option value="BUYER">{t('auth.buyer')}</option><option value="SELLER_BUYER">{t('auth.buyerSeller')}</option><option value="TRANSPORTER">{t('auth.transporter')}</option></select></label></>}
      <label>{t('auth.email')}<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
      <label>{t('auth.password')}<input name="password" type="password" required minLength={registration ? 10 : 1} autoComplete={registration ? 'new-password' : 'current-password'} /></label>
      {mutation.error && <p className="form-error" role="alert">{mutation.error.message}</p>}
      <button className="button button-primary" disabled={mutation.isPending}>{mutation.isPending ? t('common.pleaseWait') : registration ? t('nav.createAccount') : t('nav.login')}</button>
    </form><p>{registration ? t('auth.alreadyRegistered') : t('auth.newHere')} <Link to={registration ? '/login' : '/register'}>{registration ? t('nav.login') : t('nav.createAccount')}</Link></p></main></>
}

function PageFrame({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return <main className="app-page"><p className="eyebrow eyebrow-muted"><span /> AgriConnentor</p><h1>{title}</h1><p className="page-intro">{intro}</p>{children}</main>
}

function useApiQuery<T>(key: string, path: string, enabled = true) { return useQuery({ queryKey: [key, path], queryFn: () => apiRequest<T>(path), enabled }) }

function DashboardPage() {
  const { t, i18n } = useTranslation()
  const user = useContext(AuthenticatedUserContext)
  const { workspace } = useContext(WorkspaceContext)
  const roles = user?.roles ?? []
  const seller = workspace === 'seller' && roles.includes('SELLER')
  const buyer = workspace === 'buyer' && roles.includes('BUYER')
  const transporter = workspace === 'transporter' && roles.includes('TRANSPORTER')
  const adminOnly = roles.includes('ADMIN') && !roles.some(role => ['SELLER', 'BUYER', 'TRANSPORTER'].includes(role))
  const listings = useApiQuery<Record<string, unknown>[]>('dashboard-listings', '/api/v1/listings/mine', seller)
  const listingOfferQueries = useQueries({ queries: (listings.data ?? []).filter(row => ['PUBLISHED', 'PARTIALLY_SOLD'].includes(String(row.status))).map(row => ({
    queryKey: ['dashboard-listing-offers', String(row.id)],
    queryFn: () => apiRequest<Record<string, unknown>[]>('/api/v1/listings/' + String(row.id) + '/offers'),
  })) })
  const offers = useApiQuery<Record<string, unknown>[]>('dashboard-buyer-offers', '/api/v1/offers/mine', buyer)
  const agreements = useApiQuery<Record<string, unknown>[]>('dashboard-agreements', '/api/v1/agreements/mine', seller || buyer)
  const orders = useApiQuery<Record<string, unknown>[]>('dashboard-orders', '/api/v1/orders', seller || buyer)
  const obligations = useApiQuery<Record<string, unknown>[]>('dashboard-obligations', '/api/v1/finance/obligations')
  const transporterProfile = useApiQuery<Record<string, unknown>>('dashboard-transporter-profile', '/api/v1/transporter/profile', transporter)
  const vehicles = useApiQuery<Record<string, unknown>[]>('dashboard-transporter-vehicles', '/api/v1/transporter/vehicles', transporter)
  const assignments = useApiQuery<Record<string, unknown>[]>('dashboard-transporter-assignments', '/api/v1/transporter/assignments', transporter)
  const marketplace = useApiQuery<Record<string, unknown>[]>('dashboard-marketplace', '/api/v1/marketplace?size=4', buyer)
  if (!user) return null
  const money = (value: unknown) => new Intl.NumberFormat(i18n.language, { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value ?? 0))
  const activeOrders = (orders.data ?? []).filter(row => ['CONFIRMED', 'TRANSPORT_PENDING', 'TRANSPORT_ASSIGNED', 'IN_TRANSIT'].includes(String(row.status)))
  const pendingAgreements = (agreements.data ?? []).filter(row => row.status === 'AWAITING_CONFIRMATION')
  const pendingFinance = (obligations.data ?? []).filter(row => row.status === 'PENDING')
  const availableListings = (listings.data ?? []).filter(row => ['PUBLISHED', 'PARTIALLY_SOLD'].includes(String(row.status)))
  const incomingOffers = listingOfferQueries.flatMap(query => query.data ?? []).filter(row => row.status === 'SUBMITTED')
  const countMetric = (label: string, value: number | null, detail: string, icon: string) => ({ label, value: value == null ? '—' : value.toLocaleString(i18n.language), detail, icon })
  const sellerMetrics = [
    countMetric('dashboard.activeListings', listings.isPending || listings.error ? null : availableListings.length, t('dashboard.activeListingsHint'), '◉'),
    countMetric('dashboard.pendingOffers', listings.isPending || listings.error || listingOfferQueries.some(query => query.isPending) ? null : incomingOffers.length, t('dashboard.pendingOffersHint'), '≋'),
    countMetric('dashboard.agreementsToConfirm', agreements.isPending || agreements.error ? null : pendingAgreements.length, t('dashboard.agreementsHint'), '✓'),
    countMetric('dashboard.salesOrders', orders.isPending || orders.error ? null : (orders.data ?? []).length, t('dashboard.ordersHint'), '▤'),
    countMetric('dashboard.paymentsDue', obligations.isPending || obligations.error ? null : pendingFinance.filter(row => Number(row.payerUserId) === user.id).length, t('dashboard.paymentHint'), '₹'),
  ]
  const buyerMetrics = [
    countMetric('dashboard.submittedOffers', offers.isPending || offers.error ? null : (offers.data ?? []).filter(row => row.status === 'SUBMITTED').length, t('dashboard.offersHint'), '≋'),
    countMetric('dashboard.activeReservations', offers.isPending || offers.error ? null : (offers.data ?? []).filter(row => ['RESERVED', 'ACCEPTED_FOR_AGREEMENT'].includes(String(row.status))).length, t('dashboard.reservationsHint'), '◉'),
    countMetric('dashboard.agreementsToConfirm', agreements.isPending || agreements.error ? null : pendingAgreements.length, t('dashboard.agreementsHint'), '✓'),
    countMetric('dashboard.purchases', orders.isPending || orders.error ? null : (orders.data ?? []).length, t('dashboard.ordersHint'), '▤'),
    countMetric('dashboard.activeDeliveries', orders.isPending || orders.error ? null : activeOrders.filter(row => ['TRANSPORT_ASSIGNED', 'IN_TRANSIT'].includes(String(row.status))).length, t('dashboard.deliveryHint'), '➜'),
    countMetric('dashboard.paymentsDue', obligations.isPending || obligations.error ? null : pendingFinance.filter(row => Number(row.payerUserId) === user.id).length, t('dashboard.paymentHint'), '₹'),
  ]
  const transporterMetrics = [
    countMetric('dashboard.vehicles', vehicles.isPending || vehicles.error ? null : (vehicles.data ?? []).length, t('dashboard.vehicleHint'), '▣'),
    countMetric('dashboard.vehiclesAvailable', vehicles.isPending || vehicles.error ? null : (vehicles.data ?? []).filter(row => row.active === true && row.availabilityStatus === 'AVAILABLE').length, t('dashboard.availableVehicleHint'), '✓'),
    countMetric('dashboard.assignmentsToReview', assignments.isPending || assignments.error ? null : (assignments.data ?? []).filter(row => row.status === 'PROPOSED').length, t('dashboard.assignmentHint'), '≋'),
    countMetric('dashboard.activeDeliveries', assignments.isPending || assignments.error ? null : (assignments.data ?? []).filter(row => ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].includes(String(row.shipmentStatus))).length, t('dashboard.deliveryHint'), '➜'),
    countMetric('dashboard.completedDeliveries', assignments.isPending || assignments.error ? null : (assignments.data ?? []).filter(row => row.shipmentStatus === 'DELIVERED').length, t('dashboard.completedHint'), '✓'),
    countMetric('dashboard.freightDue', obligations.isPending || obligations.error ? null : pendingFinance.filter(row => row.kind === 'TRANSPORT' && Number(row.payeeUserId) === user.id).length, t('dashboard.freightHint'), '₹'),
  ]
  const metrics = seller ? sellerMetrics : buyer ? buyerMetrics : transporter ? transporterMetrics : []
  const greeting = t('dashboard.welcome', { name: user.fullName })
  if (adminOnly) return <Navigate to="/admin" replace />
  return <PageFrame title={greeting} intro={t('dashboard.' + (seller ? 'sellerIntro' : buyer ? 'buyerIntro' : 'transporterIntro'))}>
    <section className="dashboard-identity"><span className="identity-avatar">{user.fullName.trim().split(/\s+/).slice(0, 2).map(name => name[0]).join('').toLocaleUpperCase()}</span><div><strong>{user.fullName}</strong><span>{user.email}</span></div><span className="role-chip">{user.roles.map(role => t('auth.' + role.toLowerCase())).join(' · ')}</span></section>
    <section className="metric-grid dashboard-metrics" aria-label={t('dashboard.businessSummary')}>
      {metrics.map(metric => <article className="dashboard-stat" key={metric.label}><span className="stat-icon" aria-hidden="true">{metric.icon}</span><span className="stat-label">{t(metric.label)}</span><strong>{metric.value}</strong><small>{metric.detail}</small></article>)}
    </section>
    <section className="dashboard-actions"><h2>{t('dashboard.nextAction')}</h2>
      <div className="action-card-grid">
        {seller && <Link className="dashboard-action-card primary-action" to="/listings/new"><span className="action-card-icon">＋</span><strong>{t('dashboard.sellProduce')}</strong><small>{t('dashboard.sellProduceHint')}</small></Link>}
        {seller && <Link className="dashboard-action-card" to="/listings"><span className="action-card-icon">≋</span><strong>{t('dashboard.reviewOffers')}</strong><small>{t('dashboard.reviewOffersHint')}</small></Link>}
        {buyer && <Link className="dashboard-action-card primary-action" to="/marketplace"><span className="action-card-icon">⌕</span><strong>{t('dashboard.browseProduce')}</strong><small>{t('dashboard.browseProduceHint')}</small></Link>}
        {buyer && <Link className="dashboard-action-card" to="/offers"><span className="action-card-icon">≋</span><strong>{t('dashboard.manageOffers')}</strong><small>{t('dashboard.manageOffersHint')}</small></Link>}
        {transporter && <Link className="dashboard-action-card primary-action" to="/transport#assignments"><span className="action-card-icon">➜</span><strong>{t('dashboard.transportRequests')}</strong><small>{t('dashboard.transportRequestsHint')}</small></Link>}
        {transporter && <Link className="dashboard-action-card" to="/transport#vehicles"><span className="action-card-icon">▣</span><strong>{t('dashboard.manageVehicles')}</strong><small>{t('dashboard.manageVehiclesHint')}</small></Link>}
        {(seller || buyer) && <Link className="dashboard-action-card" to="/orders"><span className="action-card-icon">▤</span><strong>{seller ? t('nav.salesOrders') : t('nav.purchaseOrders')}</strong><small>{t('dashboard.ordersHint')}</small></Link>}
      </div>
    </section>
    {seller && <section className="dashboard-section"><div className="section-title-row"><h2>{t('dashboard.recentProduce')}</h2><Link to="/listings">{t('common.view')}</Link></div>
      {listings.isPending ? <p>{t('common.loading')}</p> : listings.error ? <p className="form-error" role="alert">{listings.error.message}</p> : listings.data?.length ? <div className="recent-card-grid">{listings.data.slice(0, 3).map(row => <article className="recent-produce-card" key={String(row.id)}><ProduceImage crop={String(row.commodity)} /><div><span className="status-pill">{t('status.' + String(row.status), { defaultValue: String(row.status).toLowerCase().replaceAll('_', ' ') })}</span><h3>{String(row.title)}</h3><p>{String(row.availableQuantity)} {String(row.unit)} · {money(row.askingPrice)} / {String(row.unit)}</p><Link to={'/listings/' + String(row.id) + '/edit'}>{t('dashboard.editProduce')}</Link></div></article>)}</div> : <div className="empty-state"><h3>{t('dashboard.noProduce')}</h3><p>{t('dashboard.noProduceHint')}</p><Link className="button button-primary" to="/listings/new">{t('dashboard.sellProduce')}</Link></div>}
    </section>}
    {buyer && <section className="dashboard-section"><div className="section-title-row"><h2>{t('dashboard.recentOffers')}</h2><Link to="/offers">{t('common.view')}</Link></div>
      {offers.isPending ? <p>{t('common.loading')}</p> : offers.error ? <p className="form-error" role="alert">{offers.error.message}</p> : offers.data?.length ? <div className="recent-card-grid">{offers.data.slice(0, 3).map(row => <article className="recent-transaction-card" key={String(row.id)}><span className="status-pill">{t('status.' + String(row.status), { defaultValue: String(row.status).toLowerCase().replaceAll('_', ' ') })}</span><h3>{String(row.listingTitle)}</h3><p>{String(row.requestedQuantity)} · {money(row.offeredPrice)} / unit</p><Link to="/offers">{t('dashboard.manageOffers')}</Link></article>)}</div> : <div className="empty-state"><h3>{t('dashboard.noOffers')}</h3><p>{t('dashboard.noOffersHint')}</p><Link className="button button-primary" to="/marketplace">{t('dashboard.browseProduce')}</Link></div>}
      {marketplace.data?.length ? <div className="dashboard-produce-strip">{marketplace.data.slice(0, 3).map(row => <Link className="dashboard-produce-link" key={String(row.id)} to={'/marketplace/' + String(row.id)}><ProduceImage crop={String(row.commodity)} /><strong>{String(row.title)}</strong><span>{String(row.availableQuantity)} {String(row.unit)} · {money(row.askingPrice)}</span></Link>)}</div> : null}
    </section>}
    {transporter && <section id="assignments" className="dashboard-section"><div className="section-title-row"><h2>{t('dashboard.recentRequests')}</h2><Link to="/transport#assignments">{t('common.view')}</Link></div>
      {assignments.isPending ? <p>{t('common.loading')}</p> : assignments.error ? <p className="form-error" role="alert">{assignments.error.message}</p> : assignments.data?.length ? <div className="recent-card-grid">{assignments.data.slice(0, 3).map(row => <article className="recent-transaction-card" key={String(row.id)}><span className="status-pill">{t('status.' + String(row.status), { defaultValue: String(row.status).toLowerCase().replaceAll('_', ' ') })}</span><h3>{t('dashboard.orderReference', { number: String(row.orderNumber) })}</h3><p>{String(row.cargoQuantity)} {String(row.unit)} · {money(row.agreedCharge)}</p><Link to={'/shipments/' + String(row.shipmentId)}>{t('dashboard.openShipment')}</Link></article>)}</div> : <div className="empty-state"><h3>{t('dashboard.noRequests')}</h3><p>{t('dashboard.noRequestsHint')}</p></div>}
    </section>}
    {transporterProfile.data && <p className="dashboard-footnote">{t('dashboard.serviceAvailability')}: {t('status.' + String(transporterProfile.data.availabilityStatus), { defaultValue: String(transporterProfile.data.availabilityStatus) })}</p>}
  </PageFrame>
}
function MarketplacePage() {
  const { t, i18n } = useTranslation()
  const [filters,setFilters]=useState('')
  const [page,setPage]=useState(0)
  const commodities=useApiQuery<Record<string,unknown>[]>('marketplace-commodities','/api/v1/commodities')
  const query=new URLSearchParams(filters);query.set('page',String(page));query.set('size','20')
  const listings=useQuery({queryKey:['marketplace',query.toString()],queryFn:()=>apiRequest<Record<string,unknown>[]>(`/api/v1/marketplace?${query.toString()}`)})
  const money=(value:unknown)=>new Intl.NumberFormat(i18n.language,{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(value??0))
  const crop=(name:unknown)=>t(`crop.${String(name)}`,{defaultValue:String(name)})
  const status=(name:unknown)=>t(`status.${String(name)}`,{defaultValue:String(name).toLowerCase().replaceAll('_',' ')})
  function applyFilters(form:HTMLFormElement){const values=new FormData(form);const params=new URLSearchParams();for(const key of ['commodityId','state','district','grade','minPrice','maxPrice','minQuantity','sort']){const value=values.get(key)?.toString().trim();if(value)params.set(key,value)}setPage(0);setFilters(params.toString())}
  return <PageFrame title={t('market.title')} intro={t('market.intro')}>
    <form className="filter-bar" onSubmit={(event)=>{event.preventDefault();applyFilters(event.currentTarget)}}>
      <label>{t('market.commodity')}<select name="commodityId" defaultValue=""><option value="">{t('market.allCommodities')}</option>{commodities.data?.map((commodity)=><option key={String(commodity.id)} value={String(commodity.id)}>{crop(commodity.name)}</option>)}</select></label>
      <label>{t('market.state')}<input name="state" placeholder="Andhra Pradesh" /></label><label>{t('market.district')}<input name="district" placeholder="Eluru" /></label><label>{t('market.grade')}<input name="grade" placeholder="A" /></label>
      <label>{t('market.minimumPrice')}<input name="minPrice" type="number" min="0" step="0.01" /></label><label>{t('market.maximumPrice')}<input name="maxPrice" type="number" min="0" step="0.01" /></label><label>{t('market.minimumQuantity')}<input name="minQuantity" type="number" min="0" step="0.001" /></label>
      <label>{t('market.sortBy')}<select name="sort"><option value="newest">{t('market.newest')}</option><option value="priceAsc">{t('market.priceLowHigh')}</option><option value="priceDesc">{t('market.priceHighLow')}</option><option value="availability">{t('market.availableDate')}</option></select></label><button className="button button-primary">{t('market.search')}</button>
    </form>
    {listings.isPending?<p>{t('common.loading')}</p>:listings.error?<p role="alert">{listings.error.message}</p>:listings.data?.length?<><div className="data-grid">{listings.data.map((item)=><article className="data-card" key={String(item.id)}><ProduceImage crop={String(item.commodity)}/><span className="status-pill">{status(item.status)}</span><h2><Link to={`/marketplace/${String(item.id)}`}>{String(item.title)}</Link></h2><p>{crop(item.commodity)} · {String(item.variety)} · {t('market.grade')} {String(item.grade)}</p><strong>{money(item.askingPrice)} / {String(item.unit)}</strong><p>{Number(item.availableQuantity).toLocaleString(i18n.language)} {String(item.unit)} {t('market.availableQuantity').toLowerCase()}</p><PriceComparisonPreview listingId={String(item.id)}/><p>{String(item.pickupDistrict)}, {String(item.pickupState)}</p><p>{t('market.harvest')} {String(item.harvestDate)} · {t('market.availableFrom')} {String(item.availableFrom)}</p><p>{t('market.seller')}: {String(item.sellerName)}</p><Link to={`/marketplace/${String(item.id)}`}>{t('market.viewProduce')}</Link></article>)}</div>
      <div className="page-actions"><button className="button button-outline" disabled={page===0} onClick={()=>setPage(page-1)}>{t('market.previous')}</button><span>{t('market.page',{number:page+1})}</span><button className="button button-outline" disabled={listings.data.length<20} onClick={()=>setPage(page+1)}>{t('market.next')}</button></div></>:<div className="empty-state"><h2>{t('market.noAvailableListings')}</h2><p>{t('market.adjustFilters')}</p></div>}
  </PageFrame>
}

function MarketplaceDetailPage() {
  const {t,i18n}=useTranslation()
  const {id}=useParams();const detail=useApiQuery<Record<string,unknown>>('marketplace-detail-'+id,`/api/v1/marketplace/${id}`)
  const [showComparison,setShowComparison]=useState(false)
  const comparison=useQuery({queryKey:['price-comparison',id],queryFn:()=>apiRequest<Record<string,unknown>>(`/api/v1/market-prices/comparison?listingId=${id}`),enabled:showComparison})
  const item=detail.data
  const money=(value:unknown)=>new Intl.NumberFormat(i18n.language,{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(value??0))
  const crop=(value:unknown)=>t(`crop.${String(value)}`,{defaultValue:String(value)})
  return <PageFrame title={item?String(item.title):t('market.productDetails')} intro={t('market.productDetailsIntro')}>
    {detail.isPending?<p>{t('common.loading')}</p>:detail.error?<p role="alert">{detail.error.message}</p>:item&&<article className="data-card"><ProduceImage crop={String(item.commodity)}/><span className="status-pill">{t(`status.${String(item.status)}`,{defaultValue:String(item.status).toLowerCase().replaceAll('_',' ')})}</span><h2>{crop(item.commodity)} · {String(item.variety)} · {t('market.grade')} {String(item.grade)}</h2><p>{String(item.qualityNotes??t('market.noQualityNotes'))}</p><strong>{t('market.farmerPrice')}: {money(item.askingPrice)} / {String(item.unit)}</strong><p>{t('market.availableQuantity')}: {Number(item.availableQuantity).toLocaleString(i18n.language)} {String(item.unit)}</p><p>{t('market.harvest')}: {String(item.harvestDate)} · {t('market.availableFrom')}: {String(item.availableFrom)} · {t('market.saleBy')}: {String(item.saleByDate??'—')}</p><p>{t('market.pickupArea')}: {String(item.pickupDistrict)}, {String(item.pickupState)}. {t('market.privacyNote')}</p><button className="button button-outline" onClick={()=>setShowComparison(true)}>{t('market.compare')}</button>
      {showComparison&&(comparison.isPending?<p>{t('market.checking')}</p>:comparison.error?<p role="alert">{comparison.error.message}</p>:comparison.data?.comparable?<div className="comparison-panel"><h3>{t('market.referenceLabel')}</h3><p>{String(((comparison.data.reference as Record<string,unknown>)?.source as Record<string,unknown>)?.synthetic?t('market.synthetic'):((comparison.data.reference as Record<string,unknown>)?.source as Record<string,unknown>)?.displayName)}</p><p>{t('market.observed')}: {String((comparison.data.reference as Record<string,unknown>)?.observationDate)} · {String((comparison.data.reference as Record<string,unknown>)?.market??'')}</p><p>{Number(comparison.data.difference)>0?t('market.askAbove',{amount:money(comparison.data.difference)}):Number(comparison.data.difference)<0?t('market.askBelow',{amount:money(Math.abs(Number(comparison.data.difference)))}):t('market.askMatches')}</p>{Boolean(comparison.data.belowMarketWarning)&&<p className="market-warning">{t('market.belowMarketWarning')}</p>}</div>:<p className="empty-state">{String(comparison.data?.message??t('market.noReference'))}</p>)}
    </article>}
    {item&&<OfferForm listingId={String(item.id)} unit={String(item.unit)} minimum={Number(item.minPurchaseQuantity)} />}
  </PageFrame>
}

function PriceComparisonPreview({listingId}:{listingId:string}) {
  const {t,i18n}=useTranslation()
  const query=useQuery({queryKey:['listing-comparison',listingId],queryFn:()=>apiRequest<Record<string,unknown>>('/api/v1/market-prices/comparison?listingId='+listingId)})
  if(query.isPending)return <p className="market-reference-note">{t('market.checking')}</p>
  if(query.error)return <p className="market-reference-note">{t('market.referenceUnavailable')}</p>
  if(!query.data?.comparable)return <p className="market-reference-note">{t('market.noReference')}</p>
  const reference=query.data.reference as Record<string,unknown>
  const source=reference.source as Record<string,unknown>
  const money=(value:unknown)=>new Intl.NumberFormat(i18n.language,{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(value??0))
  const difference=Number(query.data.difference)
  const comparisonText=difference>0?t('market.askAbove',{amount:money(Math.abs(difference))}):difference<0?t('market.askBelow',{amount:money(Math.abs(difference))}):t('market.askMatches')
  const date=reference.observationDate?new Intl.DateTimeFormat(i18n.language,{dateStyle:'medium'}).format(new Date(String(reference.observationDate))):''
  return <div className="market-reference"><strong>{t('market.referenceLabel')}: {money(reference.modalPrice)} / {String(reference.unit)}</strong><p>{source.synthetic===true?t('market.synthetic')+' · ':''}{String(source.displayName??source.code)}</p><small>{t('market.observed')} {date} · {String(reference.market??'')}</small><p>{comparisonText}</p></div>
}

function ProfilePage() {
  const {t}=useTranslation()
  const user=useContext(AuthenticatedUserContext)
  const query=useApiQuery<Record<string,unknown>>('profile','/api/v1/profile');const client=useQueryClient()
  const mutation=useMutation({mutationFn:(form:HTMLFormElement)=>{const values:Record<string,unknown>=Object.fromEntries(new FormData(form).entries());for(const key of ['latitude','longitude'])values[key]=values[key]?Number(values[key]):null;return apiRequest('/api/v1/profile',{method:'PATCH',body:JSON.stringify(values)})},onSuccess:()=>client.invalidateQueries({queryKey:['profile']})})
  return <PageFrame title={t('profile.title')} intro={t('profile.intro')}>
    {user&&<section className="profile-summary"><span className="identity-avatar">{user.fullName.trim().split(/\s+/).slice(0,2).map(name=>name[0]).join('').toLocaleUpperCase()}</span><div><strong>{user.fullName}</strong><span>{user.email}</span><span className="role-chip">{user.roles.map(role=>t('auth.'+role.toLowerCase())).join(' · ')}</span></div></section>}
    {query.isPending?<p>{t('common.loading')}</p>:query.error?<p role="alert">{query.error.message}</p>:query.data&&<form className="form-card listing-form" onSubmit={(event)=>{event.preventDefault();mutation.mutate(event.currentTarget)}}>
    <label>{t('profile.fullName')}<input name="fullName" required minLength={2} maxLength={120} defaultValue={String(query.data.fullName??'')} /></label><label>{t('profile.phone')}<input name="phone" defaultValue={String(query.data.phone??'')} /></label><label>{t('profile.address')}<input name="addressLine" maxLength={300} defaultValue={String(query.data.addressLine??'')} /></label><label>{t('profile.district')}<input name="district" required minLength={2} maxLength={80} defaultValue={String(query.data.district??'')} /></label><label>{t('profile.state')}<input name="state" required minLength={2} maxLength={80} defaultValue={String(query.data.state??'')} /></label><label>{t('profile.pincode')}<input name="pincode" required pattern="[0-9]{6}" defaultValue={String(query.data.pincode??'')} /></label><label>{t('profile.latitude')}<input name="latitude" type="number" min="-90" max="90" step="0.000001" defaultValue={String(query.data.latitude??'')} /></label><label>{t('profile.longitude')}<input name="longitude" type="number" min="-180" max="180" step="0.000001" defaultValue={String(query.data.longitude??'')} /></label>
    <label>{t('profile.businessName')}<input name="businessName" maxLength={120} defaultValue={String(query.data.businessName??'')} /></label><label className="wide-field">{t('profile.businessDescription')}<textarea name="businessDescription" maxLength={600} rows={3} defaultValue={String(query.data.businessDescription??'')} /></label>
    {mutation.error&&<p className="form-error" role="alert">{mutation.error.message}</p>}<button className="button button-primary" disabled={mutation.isPending}>{mutation.isPending?t('common.pleaseWait'):t('profile.save')}</button>
  </form>}</PageFrame>
}

function ListingActions({id,status}:{id:string;status:string}) {
  const client=useQueryClient();const [error,setError]=useState('')
  const mutation=useMutation({mutationFn:(action:string)=>apiRequest(`/api/v1/listings/${id}/${action}`,{method:'POST'}),onSuccess:()=>{setError('');client.invalidateQueries({queryKey:['my-listings']})},onError:(reason)=>setError(reason.message)})
  return <div className="page-actions">{['DRAFT','PAUSED'].includes(status)&&<button className="button button-outline" onClick={()=>mutation.mutate('publish')}>Publish</button>}{['PUBLISHED','PARTIALLY_SOLD'].includes(status)&&<button className="button button-outline" onClick={()=>mutation.mutate('pause')}>Pause</button>}{!['CLOSED','EXPIRED','SOLD_OUT'].includes(status)&&<button className="button button-quiet" onClick={()=>mutation.mutate('close')}>Close</button>}{error&&<span className="form-error">{error}</span>}</div>
}

function PricesPage() {
  const { t } = useTranslation()
  const commodities = useApiQuery<Record<string, unknown>[]>('price-filter-commodities', '/api/v1/commodities')
  const [filters, setFilters] = useState('')
  const prices = useQuery({ queryKey: ['market-prices', filters], queryFn: () => apiRequest<Record<string, unknown>[]>(`/api/v1/market-prices${filters ? `?${filters}` : ''}`) })
  function applyFilters(form: HTMLFormElement) {
    const data = new FormData(form)
    const params = new URLSearchParams()
    for (const name of ['state', 'district', 'market', 'commodityId', 'observationDate']) {
      const value = data.get(name)?.toString().trim()
      if (value) params.set(name, value)
    }
    setFilters(params.toString())
  }
  return <PageFrame title={t('nav.prices')} intro={t('market.pricePageIntro')}>
    <form className="filter-bar" onSubmit={event => { event.preventDefault(); applyFilters(event.currentTarget) }}>
      <label>{t('market.state')}<select name="state" defaultValue=""><option value="">{t('market.defaultRegion')}</option><option>Andhra Pradesh</option><option>Telangana</option></select></label>
      <label>{t('market.district')}<input name="district" /></label>
      <label>{t('market.marketName')}<input name="market" /></label>
      <label>{t('market.commodity')}<select name="commodityId" defaultValue=""><option value="">{t('market.allCommodities')}</option>{commodities.data?.map(row => <option key={String(row.id)} value={String(row.id)}>{String(row.name)}</option>)}</select></label>
      <label>{t('market.observationDate')}<input name="observationDate" type="date" /></label>
      <button className="button button-primary">{t('market.applyFilters')}</button>
      <button type="button" className="button button-outline" onClick={() => setFilters('')}>{t('market.resetFilters')}</button>
    </form>
    <MarketHistoryChart />
    {prices.isPending ? <p>{t('common.loading')}</p> : prices.error ? <p role="alert">{prices.error.message}</p> : prices.data?.length ? <div className="table-wrap"><table><thead><tr><th>{t('market.commodity')}</th><th>{t('market.marketName')}</th><th>{t('market.minimumModalMaximum')}</th><th>{t('market.unit')}</th><th>{t('market.observationDate')}</th><th>{t('market.importedAt')}</th><th>{t('market.source')}</th></tr></thead><tbody>{prices.data.map(row => <tr key={String(row.id)}><td>{String(row.commodity)}<br />{String(row.variety)} · {String(row.grade)}</td><td>{String(row.market)}<br />{String(row.district)}, {String(row.state)}</td><td>₹{String(row.minPrice)} / ₹{String(row.modalPrice)} / ₹{String(row.maxPrice)}</td><td>{String(row.normalizedUnit)}</td><td>{String(row.observationDate)}{row.stale ? ` · ${t('market.staleData')}` : ''}</td><td>{String(row.importedAt)}</td><td>{row.synthetic ? t('market.demonstrationData') : String(row.sourceName)}</td></tr>)}</tbody></table></div> : <div className="empty-state"><h2>{t('market.noObservations')}</h2><p>{t('market.noObservationsHint')}</p></div>}
  </PageFrame>
}

function MarketHistoryChart() {
  const commodities=useApiQuery<Record<string,unknown>[]>('history-commodities','/api/v1/commodities')
  const [selection,setSelection]=useState('')
  const history=useQuery({queryKey:['market-history',selection],queryFn:()=>apiRequest<Record<string,unknown>[]>(`/api/v1/market-prices/history?${selection}`),enabled:Boolean(selection)})
  function load(form:HTMLFormElement){const data=new FormData(form);const params=new URLSearchParams();for(const name of ['commodityId','state','district']){const value=data.get(name)?.toString().trim();if(value)params.set(name,value)}setSelection(params.toString())}
  const points=(history.data??[]).map((row)=>({date:String(row.observationDate),price:Number(row.modalPrice)})).filter((point)=>Number.isFinite(point.price))
  const width=720,height=260,padding=42,minimum=points.length?Math.min(...points.map((p)=>p.price)):0,maximum=points.length?Math.max(...points.map((p)=>p.price)):1,range=maximum===minimum?1:maximum-minimum
  const coords=points.map((point,index)=>({x:padding+(points.length<2?0:index*(width-2*padding)/(points.length-1)),y:height-padding-((point.price-minimum)/range)*(height-2*padding),...point}))
  return <section className="history-panel"><h2>Market price history</h2><p>Modal prices normalized per kilogram. History is limited to the last 365 days.</p><form className="filter-bar history-filter" onSubmit={(event)=>{event.preventDefault();load(event.currentTarget)}}><label>Commodity<select name="commodityId" defaultValue="">{commodities.data?.map((commodity)=><option key={String(commodity.id)} value={String(commodity.id)}>{String(commodity.name)}</option>)}</select></label><label>State<input name="state" required defaultValue="Andhra Pradesh" /></label><label>District<input name="district" required placeholder="Eluru" /></label><button className="button button-outline">Show history</button></form>
    {history.isFetching?<p>Loading observations…</p>:history.error?<p role="alert">{history.error.message}</p>:selection&&!points.length?<p>No observations match this commodity and area.</p>:points.length>0&&<><svg className="history-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Market modal price history from ${coords[0]?.date} to ${coords.at(-1)?.date}`}><line x1={padding} y1={height-padding} x2={width-padding} y2={height-padding} stroke="#aab9a9"/><line x1={padding} y1={padding} x2={padding} y2={height-padding} stroke="#aab9a9"/><polyline points={coords.map((point)=>`${point.x},${point.y}`).join(' ')} fill="none" stroke="#317148" strokeWidth="3"/>{coords.map((point)=><circle key={`${point.date}-${point.x}`} cx={point.x} cy={point.y} r="4" fill="#317148"><title>{point.date}: ₹{point.price.toFixed(2)}/kg</title></circle>)}<text x={padding} y={height-10} fill="#58675b">{coords[0]?.date}</text><text x={width-padding} y={height-10} textAnchor="end" fill="#58675b">{coords.at(-1)?.date}</text><text x={padding} y={padding-12} fill="#58675b">₹{maximum.toFixed(2)}/kg</text><text x={padding} y={height-padding+18} fill="#58675b">₹{minimum.toFixed(2)}/kg</text></svg><p>{points.length} dated observations · source labels remain in the table below.</p></>}
  </section>
}

function AlertsPage() {
  const query=useApiQuery<Record<string,unknown>[]>('price-alerts','/api/v1/market-prices/alerts')
  return <PageFrame title="Seller price alerts" intro="Market references can move up or down. Suggestions never change your asking price unless you choose to apply one.">{query.isPending?<p>Loading alerts…</p>:query.error?<p role="alert">{query.error.message}</p>:query.data?.length?<div className="data-grid">{query.data.map((alert)=><PriceAlertCard key={String(alert.id)} alert={alert} />)}</div>:<div className="empty-state"><h2>No price alerts</h2><p>When a comparable reference changes, an alert will appear here.</p></div>}</PageFrame>
}

function PriceAlertCard({alert}:{alert:Record<string,unknown>}) {
  const client=useQueryClient();const [error,setError]=useState('')
  const apply=useMutation({mutationFn:()=>apiRequest<Record<string,unknown>>(`/api/v1/market-prices/alerts/${String(alert.id)}/apply-suggestion`,{method:'POST'}),onSuccess:async()=>{setError('');await client.invalidateQueries({queryKey:['price-alerts']});await client.invalidateQueries({queryKey:['my-listings']})},onError:(reason)=>setError(reason.message)})
  const acknowledge=useMutation({mutationFn:()=>apiRequest(`/api/v1/market-prices/alerts/${String(alert.id)}/acknowledge`,{method:'POST'}),onSuccess:()=>client.invalidateQueries({queryKey:['price-alerts']})})
  return <article className="data-card"><span className="status-pill">{alert.acknowledgedAt?'Reviewed':'New reference'}</span><h2>{String(alert.title)}</h2><p>Reference changed from ₹{String(alert.previousModalPrice)} to ₹{String(alert.newModalPrice)} per listing unit.</p><p>Suggested asking price: ₹{String(alert.suggestedAskingPrice)}. This is optional guidance.</p><p>{String(alert.createdAt)}</p>{error&&<p className="form-error" role="alert">{error}</p>}<div className="page-actions"><button className="button button-primary" disabled={apply.isPending} onClick={()=>apply.mutate()}>{apply.isPending?'Applying…':'Apply suggestion'}</button><button className="button button-outline" onClick={()=>acknowledge.mutate()}>Mark reviewed</button><Link to={`/listings/${String(alert.listingId)}/edit`}>Edit listing manually</Link></div></article>
}

function UnreadNotificationBadge() {
  const {t}=useTranslation()
  const query=useApiQuery<Record<string,unknown>>('notification-unread-count','/api/v1/notifications/unread-count')
  const count=Number(query.data?.unreadCount??0)
  return count>0?<span className="unread-badge" aria-label={t('notifications.unreadLabel',{count})}>{count}</span>:null
}

function NotificationsPage() {
  const {t,i18n}=useTranslation();const client=useQueryClient()
  const query=useApiQuery<Record<string,unknown>[]>('notifications','/api/v1/notifications')
  const unread=useApiQuery<Record<string,unknown>>('notification-unread-count','/api/v1/notifications/unread-count')
  const read=useMutation({mutationFn:(id:string)=>apiRequest('/api/v1/notifications/'+id+'/read',{method:'POST'}),onSuccess:()=>{client.invalidateQueries({queryKey:['notifications']});client.invalidateQueries({queryKey:['notification-unread-count']})}})
  const readAll=useMutation({mutationFn:()=>apiRequest('/api/v1/notifications/read-all',{method:'POST'}),onSuccess:()=>{client.invalidateQueries({queryKey:['notifications']});client.invalidateQueries({queryKey:['notification-unread-count']})}})
  return <PageFrame title={t('notifications.title')} intro={t('notifications.intro')}>
    <div className="page-actions"><span>{t('notifications.unread')}: {Number(unread.data?.unreadCount??0)}</span>{Number(unread.data?.unreadCount??0)>0&&<button className="button button-outline" disabled={readAll.isPending} onClick={()=>readAll.mutate()}>{t('notifications.markAllRead')}</button>}</div>
    {query.isPending?<p>{t('common.loading')}</p>:query.error?<p role="alert">{query.error.message}</p>:query.data?.length?<div className="data-grid">{query.data.map(item=><article className="data-card" key={String(item.id)}><span className="status-pill">{item.readAt?t('notifications.read'):t('notifications.unread')}</span><h2>{String(item.title)}</h2><p>{String(item.message)}</p><p>{item.createdAt?new Intl.DateTimeFormat(i18n.language,{dateStyle:'medium',timeStyle:'short'}).format(new Date(String(item.createdAt))):''}</p><div className="page-actions">{!item.readAt&&<button className="button button-outline" disabled={read.isPending} onClick={()=>read.mutate(String(item.id))}>{t('notifications.markRead')}</button>}{typeof item.href==='string'&&<Link className="button button-primary" to={item.href}>{t('notifications.open')}</Link>}</div></article>)}</div>:<div className="empty-state"><h2>{t('notifications.empty')}</h2></div>}
  </PageFrame>
}

function PaymentsPage() {
  const { t }=useTranslation()
  const query=useApiQuery<Record<string,unknown>[]>('payment-obligations','/api/v1/finance/obligations')
  const orderIds=[...new Set((query.data??[]).map(row=>String(row.orderId)).filter(id=>id!=='undefined'))]
  return <PageFrame title={t('finance.title')} intro={t('finance.intro')}>
    <p className="status-pill status-simulated">{t('finance.label')}</p>
    {query.isPending?<p>{t('common.loading')}</p>:query.error?<p role="alert">{query.error.message}</p>:query.data?.length?<>
      <div className="data-grid">{orderIds.map(id=><OrderFinancialSummary key={id} orderId={id}/>)}</div>
      <div className="data-grid">{query.data.map(row=><PaymentObligationCard key={String(row.id)} row={row}/>)}</div>
    </>:<div className="empty-state"><h2>{t('finance.empty')}</h2><p>{t('finance.emptyIntro')}</p></div>}
  </PageFrame>
}

function AdminPage() {
  const { t, i18n } = useTranslation()
  const client = useQueryClient()
  const [csvFile, setCsvFile] = useState<File | null>(null)
  const session = useQuery({ queryKey: ['session'], queryFn: getCurrentUser, retry: false })
  const health = useApiQuery<Record<string, unknown>>('admin-health', '/api/v1/admin/health-summary')
  const imports = useApiQuery<Record<string, unknown>[]>('admin-imports', '/api/v1/admin/market-data/imports?page=0&size=10')
  const audit = useApiQuery<Record<string, unknown>[]>('admin-audit', '/api/v1/admin/audit-events?page=0&size=20')
  const users = useApiQuery<Record<string, unknown>[]>('admin-users', '/api/v1/admin/users?page=0&size=25')
  const importCsv = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData()
      body.append('file', file)
      return apiRequest<Record<string, unknown>>('/api/v1/admin/market-data/imports/csv', { method: 'POST', body })
    },
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['admin-imports'] }) },
  })
  if (session.data && !session.data.roles.includes('ADMIN')) return <Navigate to="/dashboard" replace />
  const date = (value: unknown) => value ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(String(value))) : '—'
  return <PageFrame title={t('admin.title')} intro={t('admin.intro')}>
    {health.isPending ? <p>{t('common.loading')}</p> : health.error ? <p role="alert">{health.error.message}</p> : <section className="metric-grid admin-metrics">
      <div className="metric-card"><span>{t('admin.health')}</span><strong>{String(health.data?.status ?? '—')}</strong></div>
      <div className="metric-card"><span>{t('admin.database')}</span><strong>{String(health.data?.database ?? '—')}</strong></div>
      <div className="metric-card"><span>{t('admin.activeUsers')}</span><strong>{String(health.data?.activeUsers ?? '—')}</strong></div>
      <div className="metric-card"><span>{t('admin.pendingImports')}</span><strong>{String(health.data?.pendingImports ?? '—')}</strong></div>
      <div className="metric-card"><span>{t('admin.pendingPayments')}</span><strong>{String(health.data?.pendingPaymentObligations ?? '—')}</strong></div>
    </section>}
    <section className="admin-section"><h2>{t('admin.csvImportTitle')}</h2><p>{t('admin.csvImportHelp')}</p><form className="form-card" onSubmit={event => { event.preventDefault(); if (csvFile) importCsv.mutate(csvFile) }}><label>{t('admin.csvFile')}<input type="file" accept=".csv,text/csv" required onChange={event => setCsvFile(event.currentTarget.files?.[0] ?? null)} /></label><button className="button button-primary" disabled={!csvFile || importCsv.isPending}>{importCsv.isPending ? t('common.pleaseWait') : t('admin.uploadCsv')}</button></form>{importCsv.error && <p role="alert" className="form-error">{importCsv.error.message}</p>}{importCsv.data && <p role="status">{t('admin.csvImportResult', { imported: importCsv.data.rowsImported, skipped: importCsv.data.rowsSkipped, invalid: importCsv.data.rowsInvalid, duplicates: importCsv.data.rowsDuplicate })}</p>}</section>
    <section className="admin-section"><h2>{t('admin.imports')}</h2>{imports.isPending ? <p>{t('common.loading')}</p> : imports.error ? <p role="alert">{imports.error.message}</p> : imports.data?.length ? <div className="table-wrap"><table><thead><tr><th>{t('admin.source')}</th><th>{t('admin.status')}</th><th>{t('admin.acceptedRows')}</th><th>{t('admin.startedAt')}</th></tr></thead><tbody>{imports.data.map((row)=><tr key={String(row.id)}><td>{String(row.sourceName)}{row.synthetic===true&&<small> · {t('market.synthetic')}</small>}</td><td>{String(row.status)}</td><td>{String(row.rowsAccepted ?? 0)} / {String(row.rowsFetched ?? 0)}</td><td>{date(row.startedAt)}</td></tr>)}</tbody></table></div> : <p>{t('admin.noImports')}</p>}</section>
    <section className="admin-section"><h2>{t('admin.audit')}</h2>{audit.isPending ? <p>{t('common.loading')}</p> : audit.error ? <p role="alert">{audit.error.message}</p> : audit.data?.length ? <div className="table-wrap"><table><thead><tr><th>{t('admin.auditAction')}</th><th>{t('admin.auditEntity')}</th><th>{t('admin.startedAt')}</th></tr></thead><tbody>{audit.data.map((row)=><tr key={String(row.id)}><td>{String(row.action)}</td><td>{String(row.entityType)} · {String(row.entityId)}</td><td>{date(row.occurredAt)}</td></tr>)}</tbody></table></div> : <p>{t('admin.noAudit')}</p>}</section>
    <section className="admin-section"><h2>{t('admin.users')}</h2>{users.isPending ? <p>{t('common.loading')}</p> : users.error ? <p role="alert">{users.error.message}</p> : users.data?.length ? <div className="table-wrap"><table><thead><tr><th>{t('admin.email')}</th><th>{t('dashboard.account')}</th><th>{t('admin.accountStatus')}</th></tr></thead><tbody>{users.data.map((row)=><tr key={String(row.id)}><td>{String(row.email)}</td><td>{String(row.roles ?? '')}</td><td>{String(row.accountStatus)}</td></tr>)}</tbody></table></div> : null}</section>
  </PageFrame>
}

function OrderFinancialSummary({orderId}:{orderId:string}) {
  const {t,i18n}=useTranslation()
  const query=useQuery({queryKey:['financial-summary',orderId],queryFn:()=>apiRequest<Record<string,unknown>>('/api/v1/orders/'+orderId+'/financial-summary')})
  const money=(value:unknown)=>new Intl.NumberFormat(i18n.language,{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(value??0))
  const status=(value:unknown)=>value==='NOT_CREATED'?t('finance.notCreated'):value==='PENDING'?t('finance.pending'):value==='SIMULATED_PAID'?t('finance.simulatedPaid'):String(value??'')
  if(query.isPending)return <article className="data-card"><p>{t('common.loading')}</p></article>
  if(query.error||!query.data)return <article className="data-card" role="alert"><p>{query.error?.message??'Financial summary unavailable'}</p></article>
  const row=query.data
  return <article className="data-card"><span className="status-pill">Order {orderId}</span><h2>{t('finance.title')}</h2><p>{String(row.quantity)} {String(row.unit)} ? {money(row.unitPrice)} / unit</p><p>{t('finance.produce')}: {money(row.produceAmount)} ? {status(row.producePaymentStatus)}</p><p>{t('finance.freight')}: {row.freightCharge==null?t('finance.notCreated'):money(row.freightCharge)} ? {t('finance.freightPayer')}: {String(row.freightPayer)}</p><p>{t('finance.buyerTotal')}: {money(row.buyerExpenditure)}</p><p>{t('finance.sellerTotal')}: {money(row.sellerProceeds)}</p><Link to={'/orders/'+orderId}>View order</Link></article>
}

function PaymentObligationCard({row}:{row:Record<string,unknown>}) {
  const {t,i18n}=useTranslation();const client=useQueryClient();const [acknowledged,setAcknowledged]=useState(false)
  const idempotencyKey=useRef(crypto.randomUUID())
  const mutation=useMutation({mutationFn:()=>apiRequest<Record<string,unknown>>('/api/v1/payment-obligations/'+String(row.id)+'/simulate-payment',{method:'POST',headers:{'Idempotency-Key':idempotencyKey.current},body:JSON.stringify({acknowledgeSimulation:true})}),onSuccess:()=>client.invalidateQueries({queryKey:['payment-obligations']})})
  const money=new Intl.NumberFormat(i18n.language,{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(row.amount??0))
  const paid=row.status==='SIMULATED_PAID'
  return <article className="data-card"><span className={'status-pill '+(paid?'status-simulated':'')}>{paid?t('finance.simulatedPaid'):t('finance.pending')}</span><h2>{row.kind==='TRANSPORT'?t('finance.freight'):t('finance.produce')}</h2><strong>{money}</strong><p>{t('finance.payer')}: {String(row.payerName)} ? {t('finance.payee')}: {String(row.payeeName)}</p><p>Order <Link to={'/orders/'+String(row.orderId)}>{String(row.orderId)}</Link></p>{typeof row.transportAssignmentId==='number'&&<p>Transport assignment {String(row.transportAssignmentId)}</p>}{paid&&<p>{t('finance.reference')}: {String(row.reference??'Recorded')}</p>}
    {row.canSimulate===true&&row.status==='PENDING'&&<form onSubmit={event=>{event.preventDefault();if(acknowledged)mutation.mutate()}}><label className="checkbox-label"><input type="checkbox" checked={acknowledged} onChange={event=>setAcknowledged(event.currentTarget.checked)}/>{t('finance.acknowledge')}</label><button className="button button-primary" disabled={!acknowledged||mutation.isPending}>{mutation.isPending?t('common.pleaseWait'):t('finance.pay')}</button></form>}
    {mutation.error&&<p className="form-error" role="alert">{mutation.error.message||t('finance.paymentError')}</p>}
  </article>
}

function ListingsPage() {
  const query = useApiQuery<Record<string, unknown>[]>('my-listings', '/api/v1/listings/mine')
  return <PageFrame title="My produce" intro="Manage your drafts and active produce listings."><div className="page-actions"><Link className="button button-primary" to="/listings/new">Create listing</Link></div>{query.isPending ? <p>Loading your listings…</p> : query.error ? <p role="alert">{query.error.message}</p> : query.data?.length ? <div className="data-grid">{query.data.map((row) => <article className="data-card" key={String(row.id)}><ProduceImage crop={String(row.commodity)}/><span className="status-pill">{String(row.status)}</span><h2>{String(row.title)}</h2><p>{String(row.commodity)} · {String(row.availableQuantity)} {String(row.unit)} available</p><strong>₹{String(row.askingPrice)} / {String(row.unit)}</strong><p>{String(row.pickupDistrict)}, {String(row.pickupState)}</p><div className="page-actions"><Link className="button button-outline" to={`/listings/${String(row.id)}/edit`}>Edit</Link>{['PUBLISHED','PARTIALLY_SOLD'].includes(String(row.status))&&<Link className="button button-outline" to={'/listings/'+String(row.id)+'/offers'}>Review offers</Link>}<ListingActions id={String(row.id)} status={String(row.status)} /></div></article>)}</div> : <div className="empty-state"><h2>No produce added</h2><p>Create a draft and publish it when its harvest, availability and pickup details are ready.</p></div>}</PageFrame>
}

function ListingForm() {
  const {id}=useParams();const navigate=useNavigate();const client=useQueryClient();const commodities=useApiQuery<Record<string,unknown>[]>('commodities','/api/v1/commodities')
  const existing=useQuery({queryKey:['listing-edit',id],queryFn:()=>apiRequest<Record<string,unknown>>(`/api/v1/listings/${id}`),enabled:Boolean(id)})
  const mutation=useMutation({mutationFn:async(form:HTMLFormElement)=>{const f=new FormData(form);const obj:Record<string,unknown>=Object.fromEntries(f.entries());obj.commodityId=Number(obj.commodityId);for(const k of ['totalQuantity','minPurchaseQuantity','askingPrice','pickupLatitude','pickupLongitude'])if(obj[k]==='')delete obj[k];else if(obj[k])obj[k]=Number(obj[k]);if(!obj.saleByDate)delete obj.saleByDate;return apiRequest<Record<string,unknown>>(id?`/api/v1/listings/${id}`:'/api/v1/listings',{method:id?'PUT':'POST',body:JSON.stringify(obj)})},onSuccess:async()=>{await client.invalidateQueries({queryKey:['my-listings']});navigate('/listings')}})
  const listing=existing.data
  return <PageFrame title={id?'Edit produce listing':'New produce listing'} intro="Save a draft with your actual harvest, price and pickup details. Publish is available after all required details are complete.">{id&&existing.isPending?<p>Loading listing…</p>:existing.error?<p role="alert">{existing.error.message}</p>:<form className="form-card listing-form" onSubmit={(event)=>{event.preventDefault();mutation.mutate(event.currentTarget)}}>
    <label>Commodity<select name="commodityId" required defaultValue={String(listing?.commodityId??'')}>{commodities.data?.map((c)=><option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>)}</select></label><label>Listing title<input name="title" required minLength={5} maxLength={160} defaultValue={String(listing?.title??'')} /></label><label>Variety<input name="variety" required maxLength={80} defaultValue={String(listing?.variety??'')} /></label><label>Quality grade<input name="grade" required maxLength={80} defaultValue={String(listing?.grade??'')} /></label><label>Quality notes<textarea name="qualityNotes" maxLength={2000} defaultValue={String(listing?.qualityNotes??'')} /></label>
    <label>Total quantity<input name="totalQuantity" type="number" min="0.001" step="0.001" required defaultValue={String(listing?.totalQuantity??'')} /></label><label>Minimum purchase quantity<input name="minPurchaseQuantity" type="number" min="0.001" step="0.001" required defaultValue={String(listing?.minPurchaseQuantity??'')} /></label><label>Unit<select name="unit" defaultValue={String(listing?.unit??'KG')}><option>KG</option><option>QUINTAL</option><option>TONNE</option><option>DOZEN</option><option>PIECE</option></select></label><label>Asking price (₹ per unit)<input name="askingPrice" type="number" min="0.01" step="0.01" required defaultValue={String(listing?.askingPrice??'')} /></label>
    <label>Harvest date<input name="harvestDate" type="date" required defaultValue={String(listing?.harvestDate??'')} /></label><label>Available from<input name="availableFrom" type="date" required defaultValue={String(listing?.availableFrom??'')} /></label><label>Sale by (optional)<input name="saleByDate" type="date" defaultValue={String(listing?.saleByDate??'')} /></label><label>Pickup address<input name="pickupAddress" maxLength={300} required defaultValue={String(listing?.pickupAddress??'')} /></label><label>Pickup state<input name="pickupState" defaultValue={String(listing?.pickupState??'Andhra Pradesh')} required /></label><label>Pickup district<input name="pickupDistrict" required defaultValue={String(listing?.pickupDistrict??'')} /></label><label>Pickup latitude<input name="pickupLatitude" type="number" min="-90" max="90" step="0.000001" required defaultValue={String(listing?.pickupLatitude??'')} /></label><label>Pickup longitude<input name="pickupLongitude" type="number" min="-180" max="180" step="0.000001" required defaultValue={String(listing?.pickupLongitude??'')} /></label>
    {mutation.error&&<p className="form-error" role="alert">{mutation.error.message}</p>}<button className="button button-primary" disabled={mutation.isPending||commodities.isPending}>{mutation.isPending?'Saving…':id?'Save changes':'Save draft'}</button>
  </form>}</PageFrame>
}

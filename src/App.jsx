import { lazy, Suspense, useEffect, useReducer } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import Navbar from './components/Navbar.jsx'
import Toaster from './components/Toaster.jsx'
import Home from './pages/Home.jsx'
import Catalog from './pages/Catalog.jsx'
import Product from './pages/Product.jsx'
import { api } from './api.js'
import { brands, syncInventory, toast } from './store.js'

const AdminApp = lazy(() => import('./admin/AdminApp.jsx'))
// Secondary pages load on demand
const LOAD = {
  verify: () => import('./pages/Verify.jsx'),
  wishlist: () => import('./pages/Wishlist.jsx'),
  cart: () => import('./pages/Cart.jsx'),
  checkout: () => import('./pages/Checkout.jsx'),
}
const Verify = lazy(LOAD.verify)
const Wishlist = lazy(LOAD.wishlist)
const Cart = lazy(LOAD.cart)
const Checkout = lazy(LOAD.checkout)
const OrderSuccess = lazy(() => import('./pages/OrderSuccess.jsx'))
const Login = lazy(() => import('./pages/Login.jsx'))
const Account = lazy(() => import('./pages/Account.jsx'))
const Pay = lazy(() => import('./pages/Pay.jsx'))

const footLinks = () => [
  ['Shop', [['All products', '/collection'], ['Sneakers', '/collection?category=Sneakers'], ['Apparel', '/collection?category=Apparel'], ['In 3D', '/collection?3d=1']]],
  ['Brands', brands.map((b) => [b, `/collection?brand=${encodeURIComponent(b)}`])],
  ['ORI', [['Verify a product', '/verify'], ['3D brand shelf', '/#brands']]],
  ['Your order', [['Account', '/account'], ['Bag', '/cart'], ['Wishlist', '/wishlist'], ['Latest order', '/order']]],
]

const TITLES = { '/pay': 'Payment', '/login': 'Sign in', '/account': 'Account', '/admin': 'Admin', '/collection': 'Collection', '/verify': 'Verify', '/wishlist': 'Wishlist', '/cart': 'Cart', '/checkout': 'Checkout', '/order': 'Order confirmed' }

function NotFound() {
  return (
    <div className="page empty">
      <div className="glyph" data-glyph="404" aria-hidden="true" />
      <h1>Page not found</h1>
      <p>This page doesn't exist or has moved.</p>
      <div className="row"><Link className="btn primary" to="/">Back to store</Link><Link className="btn" to="/collection">Browse collection</Link></div>
    </div>
  )
}

export default function App() {
  const { pathname, hash } = useLocation()
  const [, refresh] = useReducer((n) => n + 1, 0)

  // Live stock and prices, when a database is connected
  useEffect(() => {
    window.addEventListener('ori-inventory', refresh)
    syncInventory()
    return () => window.removeEventListener('ori-inventory', refresh)
  }, [])

  const subscribe = async (e) => {
    e.preventDefault()
    const form = e.target
    const { email, website } = Object.fromEntries(new FormData(form))
    const r = await api('newsletter', { body: { email, website } })
    if (r.ok || r.offline) {
      form.reset()
      toast(r.data?.new === false ? "You're already on the list" : 'Thanks for subscribing')
    } else {
      toast('Please enter a valid email address')
    }
  }

  // Prefetch likely next pages when idle
  useEffect(() => {
    const warm = () => Object.values(LOAD).forEach((load) => load())
    const id = 'requestIdleCallback' in window ? requestIdleCallback(warm, { timeout: 4000 }) : setTimeout(warm, 2500)
    return () => ('cancelIdleCallback' in window ? cancelIdleCallback(id) : clearTimeout(id))
  }, [])

  // New page starts at the top unless a #section is requested
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' })
    else window.scrollTo(0, 0)
  }, [pathname, hash])

  useEffect(() => {
    const base = '/' + (pathname.split('/')[1] ?? '')
    document.title = TITLES[base] ? `${TITLES[base]} · ORI` : 'ORI · Originals, up close'
  }, [pathname])

  // The admin dashboard is its own full-screen app (no store navbar/footer)
  if (pathname.startsWith('/admin')) {
    return (
      <Suspense fallback={null}>
        <Routes><Route path="/admin/*" element={<AdminApp />} /></Routes>
        <Toaster />
      </Suspense>
    )
  }

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <Navbar />
      <main id="main">
        <div className="route" key={pathname}>
          <Suspense fallback={<div className="page route-wait" role="status"><span className="sr-only">Loading page</span></div>}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/collection" element={<Catalog />} />
              <Route path="/product/:id" element={<Product />} />
              <Route path="/verify" element={<Verify />} />
              <Route path="/verify/:code" element={<Verify />} />
              <Route path="/wishlist" element={<Wishlist />} />
              <Route path="/cart" element={<Cart />} />
              <Route path="/checkout" element={<Checkout />} />
              <Route path="/order" element={<OrderSuccess />} />
              <Route path="/login" element={<Login />} />
              <Route path="/account" element={<Account />} />
              <Route path="/pay/:number" element={<Pay />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </div>
      </main>
      <footer className="footer">
        <div className="foot-main">
          <div className="foot-cols">
            {footLinks().map(([title, links]) => (
              <div key={title}>
                <strong>{title}</strong>
                <ul>{links.map(([label, to]) => <li key={label}><Link to={to}>{label}</Link></li>)}</ul>
              </div>
            ))}
          </div>
          <form className="newsletter" onSubmit={subscribe}>
            <label htmlFor="news-email"><strong>Newsletter</strong></label>
            <p>Be first to see new drops and 3D showcases.</p>
            <div className="news-row">
              <input id="news-email" name="email" className="news-input" type="email" required placeholder="E-MAIL" autoComplete="email" />
              <button type="submit" className="btn primary">Subscribe</button>
            </div>
            <input className="hp" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
          </form>
        </div>
        <div className="foot-base">
          <span>© 2026 ORI. Built for a university project; product details and prices are illustrative.</span>
          <span>Prices in IDR</span>
        </div>
      </footer>
      <Toaster />
    </>
  )
}

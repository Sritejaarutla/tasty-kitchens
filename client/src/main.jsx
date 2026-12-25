import '@fontsource-variable/gabarito';
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { CartBar, ClashDialog, Header } from './components/Shell.jsx';
import { Checkout } from './pages/Checkout.jsx';
import { Home } from './pages/Home.jsx';
import { Kitchen } from './pages/Kitchen.jsx';
import { DemoPay, Order, Orders } from './pages/Orders.jsx';
import { Restaurant } from './pages/Restaurant.jsx';
import { SignIn } from './pages/SignIn.jsx';
import { useMeQuery } from './store/api.js';
import { store } from './store/index.js';
import './styles.css';

function Members({ children }) {
  const { data: user, isLoading } = useMeQuery();
  const { pathname } = useLocation();
  if (isLoading) return null;
  return user ? children : <Navigate to="/sign-in" state={{ from: pathname }} replace />;
}

function App() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <>
      <Header />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/r/:slug" element={<Restaurant />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/orders" element={<Members><Orders /></Members>} />
          <Route path="/orders/:id" element={<Members><Order /></Members>} />
          <Route path="/pay/:id" element={<Members><DemoPay /></Members>} />
          <Route path="/kitchen" element={<Members><Kitchen /></Members>} />
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="*" element={<div className="note"><p>That page does not exist.</p><Link className="btn" to="/">Go home</Link></div>} />
        </Routes>
      </main>
      <CartBar />
      <ClashDialog />
    </>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode><Provider store={store}><BrowserRouter><App /></BrowserRouter></Provider></StrictMode>,
);

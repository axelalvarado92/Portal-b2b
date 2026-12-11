import { lazy, Suspense } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
} from "react-router-dom";

import AppLayout from "./layouts/AppLayout";
import AdminLayout from "./layouts/AdminLayout";
import ProtectedRoute from "./routes/ProtectedRoute";
import AdminRoute from "./routes/AdminRoute";

import { AuthProvider } from "./context/AuthContext";
import { CompanyProvider } from "./context/CompanyContext";
import { CartProvider } from "./context/CartContext";

const Login = lazy(() => import("./pages/Login"));
const Companies = lazy(() => import("./pages/customer/Companies"));
const Products = lazy(() => import("./pages/customer/Products"));
const ProductsAdmin = lazy(() => import("./pages/admin/Products"));
const Orders = lazy(() => import("./pages/customer/Orders"));
const Landing = lazy(() => import("./pages/Landing"));
const AdminOrders = lazy(() => import("./pages/admin/Orders"));
const DashboardAdmin = lazy(() => import("./pages/admin/DashboardAdmin"));
const Profile = lazy(() => import("./pages/customer/Profile"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const Register = lazy(() => import("./pages/Register"));
const AccountRequests = lazy(() => import("./pages/admin/AccountRequests"));
const ProductDetail = lazy(() => import("./pages/customer/ProductDetail"));
const HomePage = lazy(() => import("./pages/customer/HomePage"));
const CompanyDetail = lazy(() => import("./pages/admin/CompanyDetail"));
const AdminProductDetail = lazy(() => import("./pages/admin/ProductDetail"));
const Users = lazy(() => import("./pages/admin/Users"));
const AdminCompanies = lazy(() => import("./pages/admin/Companies"));
const Invoices = lazy(() => import("./pages/Invoices"));
const Cart = lazy(() => import("./pages/customer/Cart"));

function App() {
  return (
    <AuthProvider>
      <CompanyProvider>
        <CartProvider>
          <BrowserRouter>
            <Suspense fallback={<div style={{ padding: "24px" }}>Cargando...</div>}>
              <Routes>
              {/* Rutas Públicas */}
              <Route path="/" element={<Landing />} />
              <Route path="/login" element={<Login />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/register" element={<Register />} />

              {/* Layout para Clientes (CustomerLayout) */}
              <Route
                element={
                  <ProtectedRoute>
                    <AppLayout /> 
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<HomePage />} />
                <Route path="/companies" element={<Companies />} />
                <Route path="/company/:id" element={<Products />} />
                <Route path="/products" element={<Products />} />
                <Route path="/product/:id" element={<ProductDetail />} />
                <Route path="/cart" element={<Cart />} />
                <Route path="/orders" element={<Orders />} />
                <Route path="/profile" element={<Profile />} />
                <Route path="/invoices" element={<Invoices />} />
              </Route>

              {/* Layout para Admin (AdminLayout) */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute>
                    <AdminRoute>
                      <AdminLayout />
                    </AdminRoute>
                  </ProtectedRoute>
                }
              >
                <Route path="dashboard" element={<DashboardAdmin />} />
                <Route path="users" element={<Users />} />
                <Route path="products" element={<ProductsAdmin />} />
                <Route path="products/new" element={<AdminProductDetail mode="create" />} />
                <Route path="products/:id" element={<AdminProductDetail mode="edit" />} />
                <Route path="orders" element={<AdminOrders />} />
                <Route path="companies" element={<AdminCompanies />} />
                <Route path="companies/new" element={<CompanyDetail mode="create" />} />
                <Route path="companies/:id" element={<CompanyDetail mode="edit" />} />
                <Route path="account-requests" element={<AccountRequests />} />
              </Route>
             </Routes>
           </Suspense>
         </BrowserRouter>
        </CartProvider>
      </CompanyProvider>
    </AuthProvider>
  );
}


export default App;
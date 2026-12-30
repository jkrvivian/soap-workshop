import "./style.css";

import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Layout from "./components/Layout";
import Materials from "./pages/Materials";
import Products from "./pages/Products";
import StockMovements from "./pages/StockMovements";
import Settings from "./pages/Settings";
import Recipes from "./pages/Recipes";
import Batches from "./pages/Batches";
import Orders from "./pages/Orders";
import Customers from "./pages/Customers";
import Suppliers from "./pages/Suppliers";
import Shopping from "./pages/Shopping";
import Reports from "./pages/Reports";
import Labels from "./pages/Labels";
import Dashboard from "./pages/Dashboard";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="materials" element={<Materials />} />
          <Route path="products" element={<Products />} />
          <Route path="movements" element={<StockMovements />} />
          <Route path="recipes" element={<Recipes />} />
          <Route path="batches" element={<Batches />} />
          <Route path="orders" element={<Orders />} />
          <Route path="customers" element={<Customers />} />
          <Route path="suppliers" element={<Suppliers />} />
          <Route path="shopping" element={<Shopping />} />
          <Route path="reports" element={<Reports />} />
          <Route path="batches/:id/labels" element={<Labels />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

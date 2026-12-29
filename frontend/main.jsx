import './style.css';

import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './src/components/Layout.tsx';
import Materials from './src/pages/Materials.tsx';
import Products from './src/pages/Products.tsx';
import StockMovements from './src/pages/StockMovements.tsx';
import Settings from './src/pages/Settings.tsx';
import Recipes from './src/pages/Recipes.tsx';
import Batches from './src/pages/Batches.tsx';
import Orders from './src/pages/Orders.tsx';
import Customers from './src/pages/Customers.tsx';
import Suppliers from './src/pages/Suppliers.tsx';
import Shopping from './src/pages/Shopping.tsx';
import Reports from './src/pages/Reports.tsx';
import Labels from './src/pages/Labels.tsx';
import Dashboard from './src/pages/Dashboard.tsx';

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

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
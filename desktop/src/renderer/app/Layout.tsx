import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';

import Sidebar from './sidebar/Sidebar';
import './Layout.css';

export default function Layout() {
  return (
    <div className="flex">
      <Sidebar />
      <main className="content">
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}

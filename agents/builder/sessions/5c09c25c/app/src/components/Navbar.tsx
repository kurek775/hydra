"use client";

import Link from "next/link";
import { useState } from "react";
import { logout } from "@/actions/auth";

/* Top navigation bar with responsive hamburger menu */

export default function Navbar({ email }: { email: string }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <nav className="bg-white border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          {/* Logo and desktop links */}
          <div className="flex items-center">
            <Link href="/dashboard" className="text-xl font-bold text-indigo-600">
              TeamManager
            </Link>
            <div className="hidden sm:ml-8 sm:flex sm:space-x-4">
              <Link
                href="/dashboard"
                className="text-slate-600 hover:text-slate-900 px-3 py-2 text-sm font-medium rounded-lg hover:bg-slate-100 transition-colors"
              >
                Dashboard
              </Link>
              <Link
                href="/teams/new"
                className="text-slate-600 hover:text-slate-900 px-3 py-2 text-sm font-medium rounded-lg hover:bg-slate-100 transition-colors"
              >
                New Team
              </Link>
            </div>
          </div>

          {/* Desktop user section */}
          <div className="hidden sm:flex sm:items-center sm:gap-4">
            <span className="text-sm text-slate-500">{email}</span>
            <form action={logout}>
              <button
                type="submit"
                className="text-sm text-slate-600 hover:text-slate-900 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors"
              >
                Logout
              </button>
            </form>
          </div>

          {/* Mobile hamburger button */}
          <div className="flex items-center sm:hidden">
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              aria-label="Toggle menu"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6">
                {menuOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
                )}
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      {menuOpen && (
        <div className="sm:hidden border-t border-slate-200">
          <div className="px-4 py-3 space-y-1">
            <Link
              href="/dashboard"
              className="block px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              onClick={() => setMenuOpen(false)}
            >
              Dashboard
            </Link>
            <Link
              href="/teams/new"
              className="block px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              onClick={() => setMenuOpen(false)}
            >
              New Team
            </Link>
            <div className="border-t border-slate-200 pt-2 mt-2">
              <p className="px-3 py-1 text-sm text-slate-500">{email}</p>
              <form action={logout}>
                <button
                  type="submit"
                  className="block w-full text-left px-3 py-2 text-sm text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                >
                  Logout
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}

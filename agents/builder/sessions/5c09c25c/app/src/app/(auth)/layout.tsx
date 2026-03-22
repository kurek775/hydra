/* Auth layout — centers content in a card layout for login/register pages */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-slate-50">
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}

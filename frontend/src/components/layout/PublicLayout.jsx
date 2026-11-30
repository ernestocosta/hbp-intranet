import { Outlet, Link, useLocation } from "react-router-dom";
import { Mail, MapPin, Menu, Phone, X, ArrowLeftRight } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { getSwitchUrl, getSwitchLabel } from "@/lib/env";

const navLinks = [
  { to: "/", label: "Home", exact: true },
  { to: "/quem-somos", label: "Quem Somos" },
  { to: "/missao", label: "Missão & Visão" },
  { to: "/diretoria", label: "Diretoria" },
  { to: "/documentos", label: "Documentos" },
];

function Header() {
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  const switchUrl   = getSwitchUrl();
  const switchLabel = getSwitchLabel();

  return (
    <header className="sticky top-0 z-40 border-b border-gray-200 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4">

        {/* LOGO */}
        <Link to="/" className="flex items-center gap-3">
          <img
            src="/BP LOGO 1.png"
            alt="Beneficente Portuguesa do Pará"
            className="h-10 object-contain"
          />
        </Link>

        {/* MENU DESKTOP */}
        <nav className="hidden items-center gap-1 md:flex">
          {navLinks.map((l) => {
            const active = l.exact ? pathname === l.to : pathname.startsWith(l.to);
            return (
              <Link
                key={l.to}
                to={l.to}
                className={`rounded-md px-3 py-2 text-sm font-medium ${
                  active
                    ? "bg-brand-50 text-brand-700"
                    : "text-gray-500 hover:text-gray-900"
                }`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>

        {/* AÇÕES DESKTOP */}
        <div className="hidden items-center gap-2 md:flex">
          {/* Botão alternância Intranet → Portal */}
          {switchUrl && switchUrl !== "#" ? (
            <a
              href={switchUrl}
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-teal-600/40 px-3 py-1.5 text-sm font-medium text-teal-700 transition hover:border-teal-600 hover:bg-teal-50 hover:text-teal-800"
            >
              <ArrowLeftRight className="h-4 w-4" />
              {switchLabel}
            </a>
          ) : (
            <span
              title="URL do Portal não configurada"
              className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-md border border-teal-600/20 px-3 py-1.5 text-sm font-medium text-teal-700/40"
            >
              <ArrowLeftRight className="h-4 w-4" />
              {switchLabel}
            </span>
          )}

          <Link
            to={isAuthenticated ? "/portal" : "/login"}
            className="btn-primary"
          >
            {isAuthenticated ? "Acessar Portal" : "Entrar"}
          </Link>
        </div>

        {/* MOBILE toggle */}
        <button onClick={() => setOpen(!open)} className="md:hidden">
          {open ? <X /> : <Menu />}
        </button>
      </div>

      {open && (
        <div className="border-t bg-white md:hidden">
          <div className="space-y-1 px-4 py-3">
            {navLinks.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setOpen(false)}
                className="block px-3 py-2 text-sm"
              >
                {l.label}
              </Link>
            ))}

            {/* Botão alternância (mobile) */}
            {switchUrl && switchUrl !== "#" && (
              <a
                href={switchUrl}
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-teal-700"
              >
                <ArrowLeftRight className="h-4 w-4" />
                {switchLabel}
              </a>
            )}

            <Link
              to={isAuthenticated ? "/portal" : "/login"}
              className="btn-primary mt-2 w-full"
              onClick={() => setOpen(false)}
            >
              {isAuthenticated ? "Acessar Portal" : "Entrar"}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

function Footer() {
  return (
    <footer className="border-t border-gray-200 bg-white">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <img
            src="/BP LOGO 1.png"
            alt="Beneficente Portuguesa do Pará"
            className="h-12 object-contain"
          />
          <p className="mt-4 max-w-md text-sm leading-6 text-gray-600">
            Beneficente Portuguesa do Pará, promovendo assistência em saúde com
            qualidade, acolhimento e responsabilidade social.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-900">
            Navegação
          </h2>
          <div className="mt-4 grid gap-2 text-sm">
            {navLinks.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="text-gray-600 transition hover:text-brand-700"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>

        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-900">
            Contato
          </h2>
          <div className="mt-4 space-y-3 text-sm text-gray-600">
            <div className="flex gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
              <span>Departamento de informática</span>
            </div>
            <div className="flex gap-2">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
              <span>Ramal 4314</span>
            </div>
            <div className="flex gap-2">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
              <span>informatica@exemplo.org.br</span>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-gray-100 px-4 py-4">
        <div className="mx-auto flex max-w-7xl items-center gap-3 text-xs text-gray-500">
          <span>Desenvolvido por</span>
          <img
            src="/control-desk-logo.png"
            alt="Control Desk — Tecnologia e Inovação"
            className="h-10 w-auto object-contain"
          />
        </div>
      </div>
    </footer>
  );
}

export default function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      <Header />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

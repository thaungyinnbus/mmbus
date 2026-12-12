'use client';

import Link from 'next/link';
import { Bus, Phone, HelpCircle, Menu, X, Globe } from 'lucide-react';
import { useState } from 'react';
import { useLanguage } from '@/hooks/use-language';

const SUPPORT_PHONE_DISPLAY = '09 4040 40008';
const SUPPORT_PHONE_LINK = 'tel:+959404040008';

export function Header() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { language, setLanguage, t } = useLanguage();

  return (
    <header className="sticky top-0 z-50 w-full border-b border-slate-800/50 bg-slate-950/80 backdrop-blur-xl">
      <div className="container mx-auto px-4">
        <div className="flex h-16 items-center justify-between">
          {/* Logo */}
          <Link href="/" className="group flex items-center gap-3">
            <div className="relative">
              <div className="absolute inset-0 bg-orange-500/20 blur-lg rounded-full" />
              <div className="relative rounded-lg bg-gradient-to-br from-orange-500 to-orange-600 p-2">
                <Bus className="h-6 w-6 text-white" />
              </div>
            </div>
            <div className="flex flex-col">
              <span className="text-xl font-bold text-white transition-colors group-hover:text-orange-400">
                MM - BusTicket
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-teal-400">
                Pro
              </span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-8 md:flex" aria-label="Primary navigation">
            <Link href="/" className="font-medium text-slate-300 transition-colors hover:text-orange-400">
              {t('home')}
            </Link>
            <Link href="/find-booking" className="font-medium text-slate-300 transition-colors hover:text-orange-400">
              {t('findBooking')}
            </Link>
            <Link href="/help" className="font-medium text-slate-300 transition-colors hover:text-orange-400">
              {t('helpCenter')}
            </Link>
          </nav>

          {/* Contact, Language & Actions */}
          <div className="hidden items-center gap-4 md:flex">
            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'my' : 'en')}
              className="flex items-center gap-2 rounded-lg border border-slate-700/50 bg-slate-800/50 px-3 py-2 transition-colors hover:bg-slate-800"
              aria-label="Change language"
            >
              <Globe className="h-4 w-4 text-teal-400" />
              <span className="text-sm font-medium text-slate-200">
                {language === 'en' ? 'မြန်မာ' : 'English'}
              </span>
            </button>

            <a
              href={SUPPORT_PHONE_LINK}
              className="flex items-center gap-2 text-sm text-teal-400 transition-colors hover:text-teal-300"
            >
              <Phone className="h-4 w-4" />
              <span>{SUPPORT_PHONE_DISPLAY}</span>
            </a>
            <Link href="/help" className="btn-primary rounded-lg px-4 py-2 text-sm">
              <HelpCircle className="mr-2 inline h-4 w-4" />
              {t('support247')}
            </Link>
          </div>

          {/* Mobile Menu Button */}
          <button
            type="button"
            className="p-2 text-slate-300 hover:text-white md:hidden"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            aria-expanded={isMenuOpen}
            aria-controls="mobile-navigation"
            aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
          >
            {isMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {/* Mobile Menu */}
        {isMenuOpen && (
          <div id="mobile-navigation" className="animate-slide-up space-y-4 py-4 md:hidden">
            <Link href="/" className="block py-2 text-slate-300 hover:text-orange-400" onClick={() => setIsMenuOpen(false)}>
              {t('home')}
            </Link>
            <Link href="/find-booking" className="block py-2 text-slate-300 hover:text-orange-400" onClick={() => setIsMenuOpen(false)}>
              {t('findBooking')}
            </Link>
            <Link href="/help" className="block py-2 text-slate-300 hover:text-orange-400" onClick={() => setIsMenuOpen(false)}>
              {t('helpCenter')}
            </Link>

            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'my' : 'en')}
              className="flex items-center gap-2 py-2 text-slate-300"
              aria-label="Change language"
            >
              <Globe className="h-4 w-4" />
              <span>{language === 'en' ? 'မြန်မာဘာသာ' : 'English'}</span>
            </button>

            <a
              href={SUPPORT_PHONE_LINK}
              className="flex items-center gap-2 py-2 text-teal-400"
              onClick={() => setIsMenuOpen(false)}
            >
              <Phone className="h-4 w-4" />
              <span>{SUPPORT_PHONE_DISPLAY}</span>
            </a>
          </div>
        )}
      </div>
    </header>
  );
}

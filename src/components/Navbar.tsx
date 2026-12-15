import React, { useState } from 'react';
import { 
  ShoppingBag, 
  Search, 
  Globe, 
  Menu, 
  X, 
  Sparkles, 
  PhoneCall, 
  ShieldCheck,
  Zap,
  Heart,
  Flame,
  Truck,
  RotateCcw,
  Mail,
  MapPin,
  MessageCircle,
  ExternalLink
} from 'lucide-react';
import { Language, ProductCategory } from '../types';
import { translations } from '../data/translations';
interface NavbarProps {
  lang: Language;
  onLanguageChange: (lang: Language) => void;
  cartCount: number;
  cartTotal: number;
  onOpenCart: () => void;
  wishlistCount: number;
  onOpenWishlist: () => void;
  activeCategory: ProductCategory;
  onSelectCategory: (cat: ProductCategory) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onScrollToConfigurator: () => void;
  onScrollToDtf?: () => void;
  onScrollToClubOffers: () => void;
  onScrollToAbout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  lang,
  onLanguageChange,
  cartCount,
  cartTotal,
  onOpenCart,
  wishlistCount,
  onOpenWishlist,
  activeCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  onScrollToConfigurator,
  onScrollToDtf,
  onScrollToClubOffers,
  onScrollToAbout
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const t = translations[lang];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs">
      {/* Sportdeal24 Inspired Top Trust & Hotline Strip */}
      <div className="bg-slate-900 text-slate-300 text-[11px] py-1.5 px-4 border-b border-slate-800">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 overflow-x-auto whitespace-nowrap scrollbar-none">
            <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>4.89 / 5.0 ⭐ Trusted Shops</span>
            </div>
            <span className="text-slate-700 hidden md:inline">•</span>
            <div className="hidden sm:flex items-center gap-1.5 text-slate-300 font-medium">
              <Truck className="w-3.5 h-3.5 text-teal-400" />
              <span>Gratis DHL-Versand ab 50 €</span>
            </div>
            <span className="text-slate-700 hidden lg:inline">•</span>
            <div className="hidden lg:flex items-center gap-1.5 text-slate-300 font-medium">
              <MapPin className="w-3.5 h-3.5 text-red-400" />
              <span>Happinger Str. 77, 83026 Rosenheim</span>
            </div>
            <span className="text-slate-700 hidden xl:inline">•</span>
            <div className="hidden xl:flex items-center gap-1.5 text-emerald-300 font-semibold">
              <span>💶 Kauf auf Rechnung für Vereine</span>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            {/* Direct WhatsApp Action Link */}
            <a
              href="https://wa.me/4917657940581?text=Hallo%20TH%20Sportwelt!%20Ich%20interessiere%20mich%20f%C3%BCr%20Ihre%20Fu%C3%9Fball-%20und%20Vereinsangebote."
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#25D366] hover:bg-[#20bd5a] text-white font-bold transition shadow-xs"
              title="Direkt per WhatsApp anfragen (+49 176 57940581)"
            >
              <MessageCircle className="w-3.5 h-3.5 fill-white text-transparent" />
              <span className="text-[11px]">WhatsApp: +49 176 57940581</span>
            </a>

            <a
              href="tel:+4917657940581"
              className="hidden md:flex items-center gap-1.5 text-slate-300 hover:text-emerald-400 font-bold transition"
              title="Telefon-Hotline"
            >
              <PhoneCall className="w-3.5 h-3.5 text-emerald-400" />
              <span>+49 176 57940581</span>
            </a>

            <a
              href="mailto:th-sportwelt@outlook.de"
              className="hidden xl:flex items-center gap-1.5 text-slate-300 hover:text-emerald-400 font-medium transition text-[11px]"
              title="E-Mail Kundenservice"
            >
              <Mail className="w-3.5 h-3.5 text-emerald-400" />
              <span>th-sportwelt@outlook.de</span>
            </a>

            

            {/* Top Bar Quick Theme Toggle */}
            
              </button>
            )}

            <div className="flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-slate-400" />
              

            {/* Small Theme Toggle Icon Button */}
            
              </button>
            )}

            {/* Eigener Vereinsshop Button */}
            

            <div className="pt-2 flex items-center justify-between gap-2 text-xs border-t border-slate-100">
              <a
                href="tel:+4917657940581"
                className="flex-1 py-2 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold flex items-center justify-center gap-1.5 hover:bg-slate-100"
              >
                <PhoneCall className="w-3.5 h-3.5 text-emerald-600" />
                <span>Anrufen / WhatsApp</span>
              </a>
              <a
                href="mailto:th-sportwelt@outlook.de"
                className="flex-1 py-2 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold flex items-center justify-center gap-1.5 hover:bg-slate-100"
              >
                <Mail className="w-3.5 h-3.5 text-emerald-600" />
                <span>E-Mail</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

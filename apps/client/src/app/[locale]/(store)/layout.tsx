import { PublicHeader } from '@/components/layout/public-header';
import { CartProvider } from '@/lib/context/cart-context';

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <CartProvider>
      <div className="bg-background flex min-h-svh flex-col">
        <PublicHeader />
        <main className="flex-1">{children}</main>
        <footer className="bg-muted/30 border-t py-8">
          <div className="text-muted-foreground mx-auto max-w-7xl px-4 text-center text-xs sm:px-6">
            © {new Date().getFullYear()} Darnozom Academy. All rights reserved.
          </div>
        </footer>
      </div>
    </CartProvider>
  );
}

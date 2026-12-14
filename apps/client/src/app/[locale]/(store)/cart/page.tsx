'use client';

import { useTranslations } from 'next-intl';
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ShieldCheck,
  Truck,
  FileText,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { useCart } from '@/lib/context/cart-context';
import { ROUTE_BOOKS, ROUTE_CHECKOUT } from '@/lib/data/constants/routes.constants';

export default function CartPage() {
  const t = useTranslations('cart');
  const {
    items,
    itemCount,
    subtotal,
    total,
    currency,
    hasPaperItems,
    hasDigitalItems,
    updateQuantity,
    removeItem,
    clearCart,
    isMutating,
  } = useCart();

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center sm:px-6">
        <div className="bg-muted/60 mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full">
          <ShoppingBag className="text-muted-foreground/60 h-8 w-8" />
        </div>
        <h2 className="mb-2 text-2xl font-bold">{t('emptyTitle')}</h2>
        <p className="text-muted-foreground mx-auto mb-6 max-w-md text-sm">{t('emptyMessage')}</p>
        <Button asChild size="lg">
          <Link href={ROUTE_BOOKS}>{t('exploreBooks')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-foreground text-2xl font-extrabold tracking-tight sm:text-3xl">
            {t('title')}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {itemCount} {t('itemsCount')}
          </p>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => clearCart()}
          disabled={isMutating}
          className="text-muted-foreground hover:text-destructive text-xs">
          {t('clearCart')}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Cart Items List */}
        <div className="space-y-4 lg:col-span-2">
          {items.map((item) => (
            <Card key={item.lineItemId} className="overflow-hidden">
              <CardContent className="flex items-center gap-4 p-4 sm:p-5">
                {/* Thumbnail */}
                <div className="bg-muted relative flex aspect-[3/4] w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border">
                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <BookOpen className="text-muted-foreground/40 h-6 w-6" />
                  )}
                </div>

                {/* Info & Title */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.format ? (
                      <Badge
                        variant={item.format === 'digital' ? 'info' : 'secondary'}
                        className="px-1.5 py-0 text-[10px]">
                        {item.format === 'digital' ? t('digitalPdf') : t('paper')}
                      </Badge>
                    ) : null}
                  </div>

                  <Link
                    href={item.productId ? `/books/${item.productId}` : ROUTE_BOOKS}
                    className="hover:text-primary block truncate text-sm font-semibold transition-colors sm:text-base"
                    title={item.title}>
                    {item.title}
                  </Link>

                  <div className="text-muted-foreground text-xs">
                    {item.unitPrice} {currency} {t('perUnit')}
                  </div>
                </div>

                {/* Quantity Controls & Total */}
                <div className="flex flex-col items-end gap-3 sm:flex-row sm:items-center">
                  {/* Quantity stepper */}
                  <div className="bg-background flex items-center rounded-lg border">
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.lineItemId, item.quantity - 1)}
                      disabled={isMutating}
                      className="text-muted-foreground hover:text-foreground p-1.5 transition-colors disabled:opacity-40"
                      aria-label="Decrease quantity">
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-8 text-center text-xs font-semibold">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.lineItemId, item.quantity + 1)}
                      disabled={isMutating}
                      className="text-muted-foreground hover:text-foreground p-1.5 transition-colors disabled:opacity-40"
                      aria-label="Increase quantity">
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>

                  {/* Line Total */}
                  <div className="text-foreground min-w-[5rem] text-end text-sm font-bold sm:text-base">
                    {item.total} {currency}
                  </div>

                  {/* Remove Button */}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => removeItem(item.lineItemId)}
                    disabled={isMutating}
                    className="text-muted-foreground hover:text-destructive h-8 w-8"
                    aria-label="Remove item">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}

          {/* Continue shopping link */}
          <div className="pt-2">
            <Button asChild variant="outline" size="sm" className="gap-2">
              <Link href={ROUTE_BOOKS}>
                <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
                <span>{t('continueShopping')}</span>
              </Link>
            </Button>
          </div>
        </div>

        {/* Order Summary Sidebar */}
        <div>
          <Card className="sticky top-24">
            <CardContent className="space-y-5 p-6">
              <h2 className="text-foreground border-b pb-3 text-lg font-bold">
                {t('orderSummary')}
              </h2>

              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t('subtotal')}</span>
                  <span className="text-foreground font-semibold">
                    {subtotal} {currency}
                  </span>
                </div>

                <div className="text-muted-foreground flex justify-between text-xs">
                  <span>{t('shipping')}</span>
                  <span>
                    {hasPaperItems ? t('shippingCalculatedAtCheckout') : t('freeDigital')}
                  </span>
                </div>

                <div className="flex items-baseline justify-between border-t pt-3">
                  <span className="text-foreground text-base font-bold">{t('total')}</span>
                  <span className="text-primary text-2xl font-extrabold">
                    {total} {currency}
                  </span>
                </div>
              </div>

              {/* Checkout Button */}
              <Button asChild size="lg" className="w-full gap-2 font-bold">
                <Link href={ROUTE_CHECKOUT}>
                  <span>{t('proceedToCheckout')}</span>
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                </Link>
              </Button>

              {/* Guarantee badges */}
              <div className="text-muted-foreground space-y-2 border-t pt-3 text-xs">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="text-primary h-4 w-4 shrink-0" />
                  <span>{t('secureCheckout')}</span>
                </div>
                {hasDigitalItems ? (
                  <div className="flex items-center gap-2">
                    <FileText className="text-primary h-4 w-4 shrink-0" />
                    <span>{t('instantDigitalAccess')}</span>
                  </div>
                ) : null}
                {hasPaperItems ? (
                  <div className="flex items-center gap-2">
                    <Truck className="text-primary h-4 w-4 shrink-0" />
                    <span>{t('fastShippingEgypt')}</span>
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useState, useMemo } from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  BookOpen,
  ShoppingBag,
  Check,
  ArrowLeft,
  FileText,
  Truck,
  ShieldCheck,
  AlertCircle,
  Plus,
  Minus,
} from 'lucide-react';
import { Link, useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getMedusaClient, type StoreProduct, type StoreProductVariant } from '@/lib/medusa-client';
import { useCart } from '@/lib/context/cart-context';
import { ROUTE_BOOKS, ROUTE_CHECKOUT } from '@/lib/data/constants/routes.constants';

export default function BookDetailPage() {
  const t = useTranslations('store');
  const params = useParams();
  const router = useRouter();
  const productId = params.id as string;
  const { addItem, isMutating } = useCart();

  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState<number>(1);
  const [isAdded, setIsAdded] = useState<boolean>(false);

  // Fetch single product from Medusa
  const {
    data: product,
    isLoading,
    isError,
  } = useQuery<StoreProduct | null>({
    queryKey: ['medusa-product', productId],
    queryFn: async () => {
      const sdk = getMedusaClient();
      const response = await sdk.store.product.retrieve(productId, {
        fields: '*variants,*variants.calculated_price,*variants.metadata,*categories,*images',
      });
      return response.product || null;
    },
    enabled: Boolean(productId),
  });

  // Selected variant fallback
  const currentVariant: StoreProductVariant | undefined = useMemo(() => {
    if (!product?.variants || product.variants.length === 0) return;
    if (selectedVariantId) {
      const found = product.variants.find((v) => v.id === selectedVariantId);
      if (found) return found;
    }
    return product.variants[0];
  }, [product, selectedVariantId]);

  const author = (product?.metadata as Record<string, unknown> | undefined)?.author as
    string | undefined;
  const category = (product?.metadata as Record<string, unknown> | undefined)?.category as
    string | undefined;
  const isbn = (product?.metadata as Record<string, unknown> | undefined)?.isbn as
    string | undefined;

  const currentPrice =
    currentVariant?.calculated_price?.calculated_amount ??
    (currentVariant as unknown as { prices?: { amount: number }[] })?.prices?.[0]?.amount ??
    0;

  const currencyCode = (currentVariant?.calculated_price?.currency_code || 'EGP').toUpperCase();

  const isDigital =
    (currentVariant?.metadata as Record<string, unknown> | undefined)?.kind === 'digital' ||
    currentVariant?.title?.toLowerCase().includes('digital') ||
    currentVariant?.title?.toLowerCase().includes('رقمي');

  const handleAddToCart = async () => {
    if (!currentVariant?.id) return;
    try {
      await addItem(currentVariant.id, quantity);
      setIsAdded(true);
      setTimeout(() => setIsAdded(false), 2500);
    } catch (err) {
      // eslint-disable-next-line no-console -- client-side failure log; there is no other error reporter on this page
      console.error('Failed to add to cart:', err);
    }
  };

  const handleBuyNow = async () => {
    if (!currentVariant?.id) return;
    try {
      await addItem(currentVariant.id, quantity);
      router.push(ROUTE_CHECKOUT);
    } catch (err) {
      // eslint-disable-next-line no-console -- client-side failure log; there is no other error reporter on this page
      console.error('Failed to buy now:', err);
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl animate-pulse px-4 py-12 sm:px-6">
        <div className="bg-muted mb-8 h-6 w-32 rounded" />
        <div className="grid grid-cols-1 gap-10 md:grid-cols-2">
          <div className="bg-muted aspect-[3/4] rounded-2xl" />
          <div className="space-y-4">
            <div className="bg-muted h-8 w-3/4 rounded" />
            <div className="bg-muted h-4 w-1/3 rounded" />
            <div className="bg-muted h-10 w-1/4 rounded" />
            <div className="bg-muted h-24 rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <AlertCircle className="text-destructive mx-auto mb-4 h-12 w-12" />
        <h2 className="mb-2 text-2xl font-bold">{t('bookNotFoundTitle')}</h2>
        <p className="text-muted-foreground mb-6">{t('bookNotFoundMessage')}</p>
        <Button asChild>
          <Link href={ROUTE_BOOKS}>{t('backToBooks')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      {/* Breadcrumb / Back */}
      <div className="mb-6">
        <Link
          href={ROUTE_BOOKS}
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm font-medium transition-colors">
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          <span>{t('backToBooks')}</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:gap-14">
        {/* Cover / Media */}
        <div className="flex flex-col items-center">
          <div className="bg-muted relative flex aspect-[3/4] w-full max-w-md items-center justify-center overflow-hidden rounded-2xl border shadow-sm">
            {product.thumbnail ? (
              <img
                src={product.thumbnail}
                alt={product.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="text-muted-foreground flex flex-col items-center gap-3 p-8 text-center">
                <BookOpen className="h-20 w-20 stroke-[1.5]" />
                <span className="text-sm font-medium">{product.title}</span>
              </div>
            )}
          </div>
        </div>

        {/* Product Details & Actions */}
        <div className="flex flex-col justify-between">
          <div className="space-y-6">
            {/* Category & Title */}
            <div>
              {category ? (
                <Badge variant="outline" className="mb-2 text-xs uppercase">
                  {category}
                </Badge>
              ) : null}
              <h1 className="text-foreground text-2xl font-extrabold tracking-tight sm:text-3xl">
                {product.title}
              </h1>
              {author ? (
                <p className="text-muted-foreground mt-1.5 text-base">
                  {t('authorPrefix')}: <span className="text-foreground font-medium">{author}</span>
                </p>
              ) : null}
            </div>

            {/* Price */}
            <div className="flex items-baseline gap-3">
              <span className="text-primary text-3xl font-extrabold">
                {currentPrice} {currencyCode}
              </span>
              {isDigital ? (
                <Badge variant="info" className="text-xs">
                  {t('digitalEdition')}
                </Badge>
              ) : null}
            </div>

            {/* Format / Variant Selector */}
            {product.variants && product.variants.length > 1 ? (
              <div className="space-y-2">
                <label className="text-foreground text-sm font-semibold">{t('selectFormat')}</label>
                <div className="grid grid-cols-2 gap-3">
                  {product.variants.map((variant) => {
                    const isSelected = currentVariant?.id === variant.id;
                    const vPrice =
                      variant.calculated_price?.calculated_amount ??
                      (variant as unknown as { prices?: { amount: number }[] })?.prices?.[0]
                        ?.amount ??
                      0;
                    const vKind = (variant.metadata as Record<string, unknown> | undefined)?.kind;
                    const isVDigital =
                      vKind === 'digital' ||
                      variant.title?.toLowerCase().includes('digital') ||
                      variant.title?.toLowerCase().includes('رقمي');

                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => setSelectedVariantId(variant.id)}
                        className={`flex flex-col items-start rounded-xl border p-3 text-start transition-all ${
                          isSelected
                            ? 'border-primary bg-primary/5 ring-primary/20 shadow-xs ring-2'
                            : 'border-border hover:border-muted-foreground/30 bg-card'
                        }`}>
                        <div className="mb-1 flex w-full items-center justify-between">
                          <span className="text-sm font-semibold">
                            {variant.title || (isVDigital ? t('digitalPdf') : t('paper'))}
                          </span>
                          {isSelected ? <Check className="text-primary h-4 w-4" /> : null}
                        </div>
                        <span className="text-muted-foreground text-xs">
                          {vPrice} {currencyCode}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Quantity Selector */}
            <div className="flex items-center gap-4">
              <label className="text-foreground text-sm font-semibold">{t('quantity')}</label>
              <div className="bg-background flex items-center rounded-lg border">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  className="text-muted-foreground hover:text-foreground p-2 transition-colors disabled:opacity-40"
                  aria-label="Decrease quantity">
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-10 text-center text-sm font-semibold">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  className="text-muted-foreground hover:text-foreground p-2 transition-colors"
                  aria-label="Increase quantity">
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col items-stretch gap-3 pt-2 sm:flex-row">
              <Button
                size="lg"
                variant={isAdded ? 'outline' : 'default'}
                disabled={isMutating || !currentVariant}
                onClick={handleAddToCart}
                className="flex-1 gap-2 font-semibold">
                {isAdded ? (
                  <>
                    <Check className="h-5 w-5 text-emerald-600" />
                    <span>{t('addedToCart')}</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="h-5 w-5" />
                    <span>{t('addToCart')}</span>
                  </>
                )}
              </Button>

              <Button
                size="lg"
                variant="secondary"
                disabled={isMutating || !currentVariant}
                onClick={handleBuyNow}
                className="flex-1 font-semibold">
                {t('buyNow')}
              </Button>
            </div>

            {/* Features Info Box */}
            <div className="bg-muted/20 text-muted-foreground space-y-3 rounded-xl border p-4 text-xs">
              {isDigital ? (
                <div className="text-foreground flex items-center gap-2">
                  <FileText className="text-primary h-4 w-4 shrink-0" />
                  <span>{t('digitalDeliveryNotice')}</span>
                </div>
              ) : (
                <div className="text-foreground flex items-center gap-2">
                  <Truck className="text-primary h-4 w-4 shrink-0" />
                  <span>{t('physicalDeliveryNotice')}</span>
                </div>
              )}
              <div className="flex items-center gap-2">
                <ShieldCheck className="text-primary h-4 w-4 shrink-0" />
                <span>{t('secureCheckoutNotice')}</span>
              </div>
            </div>

            {/* Description */}
            {product.description ? (
              <div className="space-y-2 border-t pt-4">
                <h3 className="text-foreground text-base font-semibold">{t('descriptionTitle')}</h3>
                <div className="text-muted-foreground text-sm leading-relaxed whitespace-pre-line">
                  {product.description}
                </div>
              </div>
            ) : null}

            {/* Metadata (ISBN, Language, etc.) */}
            {isbn ? (
              <div className="text-muted-foreground pt-2 text-xs">
                <span className="text-foreground font-medium">ISBN:</span> {isbn}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

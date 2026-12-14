'use client';

import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Search, BookOpen, ShoppingBag, Check, AlertCircle, Sparkles } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { getMedusaClient, type StoreProduct } from '@/lib/medusa-client';
import { useCart } from '@/lib/context/cart-context';

export default function BooksPage() {
  const t = useTranslations('store');
  const { addItem, isMutating } = useCart();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedFormat, setSelectedFormat] = useState<'all' | 'paper' | 'digital'>('all');
  const [addedVariantId, setAddedVariantId] = useState<string | null>(null);

  // Fetch products from Medusa
  const {
    data: products = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<StoreProduct[]>({
    queryKey: ['medusa-products'],
    queryFn: async () => {
      const sdk = getMedusaClient();
      const response = await sdk.store.product.list({
        limit: 100,
        fields: '*variants,*variants.calculated_price,*variants.metadata,*categories,*tags',
      });
      return response.products || [];
    },
  });

  // Extract unique categories from products metadata/categories
  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      const metaCat = (p.metadata as Record<string, unknown> | undefined)?.category;
      if (typeof metaCat === 'string' && metaCat) {
        set.add(metaCat);
      }
      if (p.categories) {
        p.categories.forEach((c) => {
          if (c.name) set.add(c.name);
        });
      }
    });
    return [...set];
  }, [products]);

  // Filtered products list
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      // Search filter
      const q = search.trim().toLowerCase();
      if (q) {
        const title = (p.title || '').toLowerCase();
        const desc = (p.description || '').toLowerCase();
        const subtitle = (p.subtitle || '').toLowerCase();
        const author = String(
          (p.metadata as Record<string, unknown> | undefined)?.author || ''
        ).toLowerCase();

        if (
          !title.includes(q) &&
          !desc.includes(q) &&
          !subtitle.includes(q) &&
          !author.includes(q)
        ) {
          return false;
        }
      }

      // Category filter
      if (selectedCategory !== 'all') {
        const metaCat = (p.metadata as Record<string, unknown> | undefined)?.category;
        const matchesCat =
          metaCat === selectedCategory || p.categories?.some((c) => c.name === selectedCategory);
        if (!matchesCat) return false;
      }

      // Format filter
      if (selectedFormat !== 'all') {
        const hasFormat = p.variants?.some((v) => {
          const kind = (v.metadata as Record<string, unknown> | undefined)?.kind;
          const vTitle = (v.title || '').toLowerCase();
          if (selectedFormat === 'digital') {
            return kind === 'digital' || vTitle.includes('digital') || vTitle.includes('رقمي');
          }
          if (selectedFormat === 'paper') {
            return kind === 'paper' || vTitle.includes('paper') || vTitle.includes('ورقي');
          }
          return false;
        });
        if (!hasFormat) return false;
      }

      return true;
    });
  }, [products, search, selectedCategory, selectedFormat]);

  const handleQuickAdd = async (e: React.MouseEvent, product: StoreProduct) => {
    e.preventDefault();
    e.stopPropagation();
    const variant = product.variants?.[0];
    if (!variant?.id) return;

    try {
      await addItem(variant.id, 1);
      setAddedVariantId(variant.id);
      setTimeout(() => setAddedVariantId(null), 2000);
    } catch (err) {
      // eslint-disable-next-line no-console -- client-side failure log; there is no other error reporter on this page
      console.error('Quick add failed:', err);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Header Banner */}
      <div className="from-primary/10 via-primary/5 to-muted mb-8 rounded-2xl bg-gradient-to-r p-6 sm:p-10">
        <div className="flex max-w-2xl flex-col gap-3">
          <div className="text-primary flex items-center gap-2 text-xs font-semibold tracking-wide uppercase">
            <Sparkles className="h-4 w-4" />
            <span>{t('bannerEyebrow')}</span>
          </div>
          <h1 className="text-foreground text-3xl font-extrabold tracking-tight sm:text-4xl">
            {t('title')}
          </h1>
          <p className="text-muted-foreground text-sm leading-relaxed sm:text-base">
            {t('subtitle')}
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="text-muted-foreground absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="h-10 ps-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Format selector */}
          <div className="bg-muted/20 flex items-center rounded-lg border p-1 text-xs">
            <button
              type="button"
              onClick={() => setSelectedFormat('all')}
              className={`rounded px-3 py-1.5 font-medium transition-colors ${
                selectedFormat === 'all'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}>
              {t('formats.all')}
            </button>
            <button
              type="button"
              onClick={() => setSelectedFormat('paper')}
              className={`rounded px-3 py-1.5 font-medium transition-colors ${
                selectedFormat === 'paper'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}>
              {t('formats.paper')}
            </button>
            <button
              type="button"
              onClick={() => setSelectedFormat('digital')}
              className={`rounded px-3 py-1.5 font-medium transition-colors ${
                selectedFormat === 'digital'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}>
              {t('formats.digital')}
            </button>
          </div>

          {/* Category filter if categories exist */}
          {categories.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto py-1">
              <Button
                variant={selectedCategory === 'all' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setSelectedCategory('all')}
                className="h-8 text-xs">
                {t('allCategories')}
              </Button>
              {categories.map((cat) => (
                <Button
                  key={cat}
                  variant={selectedCategory === cat ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setSelectedCategory(cat)}
                  className="h-8 text-xs capitalize">
                  {cat}
                </Button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Loading State */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Card key={i} className="animate-pulse overflow-hidden">
              <div className="bg-muted aspect-[3/4]" />
              <CardContent className="space-y-3 p-4">
                <div className="bg-muted h-4 w-3/4 rounded" />
                <div className="bg-muted h-3 w-1/2 rounded" />
                <div className="bg-muted h-4 w-1/3 rounded" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      {/* Error State */}
      {isError ? (
        <div className="border-destructive/20 bg-destructive/5 rounded-xl border p-8 text-center">
          <AlertCircle className="text-destructive mx-auto mb-3 h-8 w-8" />
          <h3 className="mb-1 text-lg font-semibold">{t('errorTitle')}</h3>
          <p className="text-muted-foreground mb-4 text-sm">{t('errorMessage')}</p>
          <Button variant="outline" onClick={() => refetch()}>
            {t('retry')}
          </Button>
        </div>
      ) : null}

      {/* Empty State */}
      {!isLoading && !isError && filteredProducts.length === 0 && (
        <div className="rounded-xl border border-dashed p-12 text-center">
          <BookOpen className="text-muted-foreground/50 mx-auto mb-3 h-12 w-12" />
          <h3 className="mb-1 text-lg font-semibold">{t('emptyTitle')}</h3>
          <p className="text-muted-foreground mb-4 text-sm">{t('emptyMessage')}</p>
          {search || selectedCategory !== 'all' || selectedFormat !== 'all' ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch('');
                setSelectedCategory('all');
                setSelectedFormat('all');
              }}>
              {t('clearFilters')}
            </Button>
          ) : null}
        </div>
      )}

      {/* Product Grid */}
      {!isLoading && !isError && filteredProducts.length > 0 && (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {filteredProducts.map((product) => {
            const author = (product.metadata as Record<string, unknown> | undefined)?.author as
              string | undefined;
            const category = (product.metadata as Record<string, unknown> | undefined)?.category as
              string | undefined;

            // Determine formats available
            const hasPaper = product.variants?.some(
              (v) =>
                (v.metadata as Record<string, unknown> | undefined)?.kind === 'paper' ||
                v.title?.toLowerCase().includes('paper') ||
                v.title?.toLowerCase().includes('ورقي')
            );
            const hasDigital = product.variants?.some(
              (v) =>
                (v.metadata as Record<string, unknown> | undefined)?.kind === 'digital' ||
                v.title?.toLowerCase().includes('digital') ||
                v.title?.toLowerCase().includes('رقمي')
            );

            // Compute display price
            const firstVariant = product.variants?.[0];
            const priceAmount =
              firstVariant?.calculated_price?.calculated_amount ??
              (firstVariant as unknown as { prices?: { amount: number }[] })?.prices?.[0]?.amount ??
              0;
            const currencyCode = (
              firstVariant?.calculated_price?.currency_code || 'EGP'
            ).toUpperCase();

            const isItemAdded = firstVariant && addedVariantId === firstVariant.id;

            return (
              <Card
                key={product.id}
                className="group hover:border-primary/40 flex flex-col overflow-hidden transition-all duration-200 hover:shadow-md">
                {/* Book Thumbnail */}
                <Link
                  href={`/books/${product.id}`}
                  className="bg-muted relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden">
                  {product.thumbnail ? (
                    <img
                      src={product.thumbnail}
                      alt={product.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="text-muted-foreground flex flex-col items-center gap-2 p-6 text-center">
                      <BookOpen className="h-12 w-12 stroke-[1.5]" />
                      <span className="line-clamp-2 text-xs font-medium">{product.title}</span>
                    </div>
                  )}

                  {/* Format Badges */}
                  <div className="absolute start-2 top-2 flex flex-col gap-1">
                    {hasDigital ? (
                      <Badge variant="info" className="px-1.5 py-0 text-[10px] shadow-xs">
                        {t('digitalPdf')}
                      </Badge>
                    ) : null}
                    {hasPaper ? (
                      <Badge variant="secondary" className="px-1.5 py-0 text-[10px] shadow-xs">
                        {t('paper')}
                      </Badge>
                    ) : null}
                  </div>
                </Link>

                {/* Book Info */}
                <CardContent className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="space-y-1.5">
                    {category ? (
                      <span className="text-primary text-[11px] font-semibold tracking-wider uppercase">
                        {category}
                      </span>
                    ) : null}
                    <Link
                      href={`/books/${product.id}`}
                      className="hover:text-primary line-clamp-2 block text-sm font-semibold transition-colors"
                      title={product.title}>
                      {product.title}
                    </Link>
                    {author ? (
                      <p className="text-muted-foreground line-clamp-1 text-xs">{author}</p>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t pt-2">
                    <div>
                      <span className="text-muted-foreground me-1 text-xs">{t('from')}</span>
                      <span className="text-foreground text-base font-bold">
                        {priceAmount} {currencyCode}
                      </span>
                    </div>

                    <Button
                      size="sm"
                      variant={isItemAdded ? 'outline' : 'default'}
                      disabled={isMutating || !firstVariant}
                      onClick={(e) => handleQuickAdd(e, product)}
                      className="h-8 gap-1.5 px-2.5 text-xs">
                      {isItemAdded ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span>{t('added')}</span>
                        </>
                      ) : (
                        <>
                          <ShoppingBag className="h-3.5 w-3.5" />
                          <span>{t('addToCart')}</span>
                        </>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

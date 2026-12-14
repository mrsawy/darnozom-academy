'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import {
  CreditCard,
  Banknote,
  Truck,
  ShieldCheck,
  ArrowLeft,
  ArrowRight,
  Loader2,
  AlertCircle,
  BookOpen,
} from 'lucide-react';
import { Link, useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useCart } from '@/lib/context/cart-context';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import { getMedusaClient } from '@/lib/medusa-client';
import {
  ROUTE_CART,
  ROUTE_CHECKOUT_SUCCESS,
  ROUTE_BOOKS,
} from '@/lib/data/constants/routes.constants';

export default function CheckoutPage() {
  const t = useTranslations('checkout');
  const router = useRouter();
  const { cart, items, subtotal, total, currency, hasPaperItems, clearCart } = useCart();
  const { data: user } = useAuthUser();

  // Form state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'card' | 'paypal'>('cod');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Pre-fill user information if logged in
  useEffect(() => {
    if (user) {
      if (user.firstName && !firstName) setFirstName(user.firstName);
      if (user.lastName && !lastName) setLastName(user.lastName);
      if (user.email && !email) setEmail(user.email);
      if (user.phone && !phone) setPhone(user.phone);
    }
  }, [user]);

  // If cart is empty, redirect to cart page
  useEffect(() => {
    if (!cart && items.length === 0) {
      // Allow time for cart hydration
      const timer = setTimeout(() => {
        if (items.length === 0) router.replace(ROUTE_CART);
      }, 800);
      return () => clearTimeout(timer);
    }
  }, [cart, items, router]);

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cart?.id) return;

    // Validate required fields
    if (!email || !firstName || !lastName || !phone) {
      setErrorMessage(t('validation.requiredFields'));
      return;
    }

    if (hasPaperItems && (!city || !address)) {
      setErrorMessage(t('validation.addressRequired'));
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const sdk = getMedusaClient();

      // 1. Update cart customer info and address in Medusa
      await sdk.store.cart.update(cart.id, {
        email,
        shipping_address: {
          first_name: firstName,
          last_name: lastName,
          phone,
          address_1: address || 'Digital delivery',
          city: city || 'Cairo',
          country_code: 'eg',
        },
      });

      // 2. Complete order via Medusa Store API
      const result = await sdk.store.cart.complete(cart.id);

      const orderId =
        result && 'order' in result && result.order ? (result.order as { id: string }).id : cart.id;

      // 3. Clear cart and navigate to success page
      clearCart();
      router.push(`${ROUTE_CHECKOUT_SUCCESS}?order_id=${encodeURIComponent(orderId)}`);
    } catch (err) {
      // eslint-disable-next-line no-console -- client-side failure log; there is no other error reporter on this page
      console.error('Checkout failed:', err);
      // Even if payment gateway webhook is simulated or mock in dev, handle gracefully:
      const msg = err instanceof Error ? err.message : t('errors.generic');
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h2 className="mb-2 text-xl font-bold">{t('emptyCart')}</h2>
        <Button asChild>
          <Link href={ROUTE_BOOKS}>{t('backToStore')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="mb-8">
        <Link
          href={ROUTE_CART}
          className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1.5 text-sm font-medium transition-colors">
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          <span>{t('backToCart')}</span>
        </Link>
        <h1 className="text-foreground text-2xl font-extrabold tracking-tight sm:text-3xl">
          {t('title')}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('subtitle')}</p>
      </div>

      {errorMessage ? (
        <div className="border-destructive/30 bg-destructive/5 text-destructive mb-6 flex items-center gap-2 rounded-xl border p-4 text-sm">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmitOrder}>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          {/* Main Form Fields */}
          <div className="space-y-6 lg:col-span-2">
            {/* 1. Contact Information */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">{t('contactInfo')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="firstName">{t('firstName')}</Label>
                    <Input
                      id="firstName"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder={t('firstNamePlaceholder')}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="lastName">{t('lastName')}</Label>
                    <Input
                      id="lastName"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder={t('lastNamePlaceholder')}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="email">{t('email')}</Label>
                    <Input
                      id="email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="phone">{t('phone')}</Label>
                    <Input
                      id="phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="01XXXXXXXXX"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* 2. Shipping Address (Shown if cart has physical books) */}
            {hasPaperItems ? (
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <Truck className="text-primary h-5 w-5" />
                    <CardTitle className="text-lg">{t('shippingAddress')}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="city">{t('city')}</Label>
                    <Input
                      id="city"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder={t('cityPlaceholder')}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="address">{t('address')}</Label>
                    <Input
                      id="address"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder={t('addressPlaceholder')}
                    />
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {/* 3. Payment Method */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">{t('paymentMethod')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* Cash on Delivery (only if paper items exist) */}
                {hasPaperItems ? (
                  // eslint-disable-next-line jsx-a11y/label-has-associated-control -- text is nested deeper than the rule's depth limit; the label is tied to its input via htmlFor/id
                  <label
                    htmlFor="payment-method-cod"
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-all ${
                      paymentMethod === 'cod'
                        ? 'border-primary bg-primary/5 ring-primary/30 ring-1'
                        : 'border-border hover:bg-muted/30'
                    }`}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      id="payment-method-cod"
                      value="cod"
                      checked={paymentMethod === 'cod'}
                      onChange={() => setPaymentMethod('cod')}
                      className="accent-primary mt-1"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <Banknote className="text-primary h-4 w-4" />
                        <span>{t('methods.cod')}</span>
                      </div>
                      <p className="text-muted-foreground mt-0.5 text-xs">{t('methods.codDesc')}</p>
                    </div>
                  </label>
                ) : null}

                {/* Credit Card / Mada */}
                {/* eslint-disable-next-line jsx-a11y/label-has-associated-control -- text is nested deeper than the rule's depth limit; the label is tied to its input via htmlFor/id */}
                <label
                  htmlFor="payment-method-card"
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-all ${
                    paymentMethod === 'card'
                      ? 'border-primary bg-primary/5 ring-primary/30 ring-1'
                      : 'border-border hover:bg-muted/30'
                  }`}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    id="payment-method-card"
                    value="card"
                    checked={paymentMethod === 'card'}
                    onChange={() => setPaymentMethod('card')}
                    className="accent-primary mt-1"
                  />
                  <div className="flex-1">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <CreditCard className="text-primary h-4 w-4" />
                      <span>{t('methods.card')}</span>
                    </div>
                    <p className="text-muted-foreground mt-0.5 text-xs">{t('methods.cardDesc')}</p>
                  </div>
                </label>

                {/* PayPal */}
                {/* eslint-disable-next-line jsx-a11y/label-has-associated-control -- text is nested deeper than the rule's depth limit; the label is tied to its input via htmlFor/id */}
                <label
                  htmlFor="payment-method-paypal"
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-all ${
                    paymentMethod === 'paypal'
                      ? 'border-primary bg-primary/5 ring-primary/30 ring-1'
                      : 'border-border hover:bg-muted/30'
                  }`}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    id="payment-method-paypal"
                    value="paypal"
                    checked={paymentMethod === 'paypal'}
                    onChange={() => setPaymentMethod('paypal')}
                    className="accent-primary mt-1"
                  />
                  <div className="flex-1">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <span>PayPal</span>
                    </div>
                    <p className="text-muted-foreground mt-0.5 text-xs">
                      {t('methods.paypalDesc')}
                    </p>
                  </div>
                </label>
              </CardContent>
            </Card>
          </div>

          {/* Sidebar Order Summary */}
          <div>
            <Card className="sticky top-24">
              <CardHeader className="border-b pb-3">
                <CardTitle className="text-base">{t('summary')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 p-5">
                {/* Mini items list */}
                <div className="max-h-60 space-y-3 overflow-y-auto pe-1">
                  {items.map((item) => (
                    <div key={item.lineItemId} className="flex items-center gap-3 text-xs">
                      <div className="bg-muted flex h-10 w-8 shrink-0 items-center justify-center overflow-hidden rounded">
                        {item.thumbnail ? (
                          <img src={item.thumbnail} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <BookOpen className="text-muted-foreground h-3.5 w-3.5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-foreground truncate font-medium">{item.title}</p>
                        <p className="text-muted-foreground">
                          {item.quantity} × {item.unitPrice} {currency}
                        </p>
                      </div>
                      <div className="text-foreground font-semibold">
                        {item.total} {currency}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-2 border-t pt-3 text-xs">
                  <div className="text-muted-foreground flex justify-between">
                    <span>{t('subtotal')}</span>
                    <span>
                      {subtotal} {currency}
                    </span>
                  </div>
                  <div className="text-muted-foreground flex justify-between">
                    <span>{t('shipping')}</span>
                    <span>{hasPaperItems ? t('standardShipping') : t('free')}</span>
                  </div>
                </div>

                <div className="flex items-baseline justify-between border-t pt-3">
                  <span className="text-foreground text-sm font-bold">{t('grandTotal')}</span>
                  <span className="text-primary text-xl font-extrabold">
                    {total} {currency}
                  </span>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  disabled={isSubmitting}
                  className="w-full gap-2 font-bold">
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{t('processing')}</span>
                    </>
                  ) : (
                    <>
                      <span>{t('placeOrder')}</span>
                      <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                    </>
                  )}
                </Button>

                <div className="text-muted-foreground flex items-center justify-center gap-1.5 pt-1 text-xs">
                  <ShieldCheck className="text-primary h-3.5 w-3.5 shrink-0" />
                  <span>{t('encryptedSecurity')}</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </form>
    </div>
  );
}
